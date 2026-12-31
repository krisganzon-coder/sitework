-- Sitework Phase 3: cloud sync foundation.
-- Apply only after linking a dedicated Supabase project and reviewing the migration.
-- Local IndexedDB remains the source of truth until the user explicitly enables sync.

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  owner_id uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'editor', 'viewer')),
  member_email text,
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  local_id text not null,
  name text not null check (length(trim(name)) between 1 and 160),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (workspace_id, local_id),
  unique (id, workspace_id)
);

create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  local_id text not null,
  name text not null check (length(trim(name)) between 1 and 160),
  payload jsonb not null default '{}'::jsonb,
  version bigint not null default 1 check (version > 0),
  created_by uuid not null references auth.users(id) on delete restrict,
  updated_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (project_id, local_id),
  unique (id, workspace_id),
  constraint jobs_project_workspace_fk
    foreign key (project_id, workspace_id)
    references public.projects(id, workspace_id)
    on delete cascade
);

create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  storage_path text not null unique,
  file_name text not null,
  content_type text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  checksum_sha256 text,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint attachments_job_workspace_fk
    foreign key (job_id, workspace_id)
    references public.jobs(id, workspace_id)
    on delete cascade
);

create index if not exists workspace_members_user_idx on public.workspace_members(user_id);
create index if not exists projects_workspace_updated_idx on public.projects(workspace_id, updated_at desc);
create index if not exists jobs_workspace_updated_idx on public.jobs(workspace_id, updated_at desc);
create index if not exists jobs_project_updated_idx on public.jobs(project_id, updated_at desc);
create index if not exists attachments_job_idx on public.attachments(job_id);
create index if not exists workspaces_owner_idx on public.workspaces(owner_id);
create index if not exists projects_created_by_idx on public.projects(created_by);
create index if not exists jobs_created_by_idx on public.jobs(created_by);
create index if not exists jobs_updated_by_idx on public.jobs(updated_by);
create index if not exists jobs_project_workspace_idx on public.jobs(project_id, workspace_id);
create index if not exists attachments_workspace_idx on public.attachments(workspace_id);
create index if not exists attachments_project_idx on public.attachments(project_id);
create index if not exists attachments_created_by_idx on public.attachments(created_by);
create index if not exists attachments_job_workspace_idx on public.attachments(job_id, workspace_id);

alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.projects enable row level security;
alter table public.jobs enable row level security;
alter table public.attachments enable row level security;

-- Keep workspace membership checks outside the exposed API schema. This helper
-- is SECURITY DEFINER so the workspace SELECT policy does not recursively
-- invoke workspace_members RLS while the owner initializes their membership.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create or replace function private.is_workspace_member(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $is_workspace_member$
  select exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = p_workspace_id
      and wm.user_id = (select auth.uid())
  );
$is_workspace_member$;

revoke all on function private.is_workspace_member(uuid) from public;
grant execute on function private.is_workspace_member(uuid) to authenticated;

-- Profiles are private to their owner.
create policy "Profiles are readable by their owner"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Profiles are insertable by their owner"
  on public.profiles for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Profiles are updatable by their owner"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Workspace owners can always see their workspace; members can see shared workspaces.
create policy "Workspace members can read workspaces"
  on public.workspaces for select to authenticated
  using (
    owner_id = (select auth.uid())
    or (select private.is_workspace_member(id))
  );
create policy "Users can create their own workspaces"
  on public.workspaces for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "Workspace owners can update workspaces"
  on public.workspaces for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy "Workspace owners can delete workspaces"
  on public.workspaces for delete to authenticated
  using (owner_id = (select auth.uid()));

-- A signed-in owner may add only their own initial owner membership.
-- Invitations and role changes are intentionally reserved for a later server-validated flow.
create policy "Members can read their own membership"
  on public.workspace_members for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Workspace owners can initialize their membership"
  on public.workspace_members for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and role = 'owner'
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_id and w.owner_id = (select auth.uid())
    )
  );

-- Project reads are available to workspace members; writes are owner/admin/editor only.
create policy "Workspace members can read projects"
  on public.projects for select to authenticated
  using (exists (
    select 1 from public.workspace_members wm
    where wm.workspace_id = workspace_id and wm.user_id = (select auth.uid())
  ));
create policy "Editors can create projects"
  on public.projects for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id = workspace_id
        and wm.user_id = (select auth.uid())
        and wm.role in ('owner', 'admin', 'editor')
    )
  );
create policy "Editors can update projects"
  on public.projects for update to authenticated
  using (exists (
    select 1 from public.workspace_members wm
    where wm.workspace_id = workspace_id
      and wm.user_id = (select auth.uid())
      and wm.role in ('owner', 'admin', 'editor')
  ))
  with check (exists (
    select 1 from public.workspace_members wm
    where wm.workspace_id = workspace_id
      and wm.user_id = (select auth.uid())
      and wm.role in ('owner', 'admin', 'editor')
  ));
create policy "Editors can delete projects"
  on public.projects for delete to authenticated
  using (exists (
    select 1 from public.workspace_members wm
    where wm.workspace_id = workspace_id
      and wm.user_id = (select auth.uid())
      and wm.role in ('owner', 'admin', 'editor')
  ));

-- Job rows carry a workspace id so every operation can enforce membership directly.
create policy "Workspace members can read jobs"
  on public.jobs for select to authenticated
  using (exists (
    select 1 from public.workspace_members wm
    where wm.workspace_id = workspace_id and wm.user_id = (select auth.uid())
  ));
create policy "Editors can create jobs"
  on public.jobs for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and updated_by = (select auth.uid())
    and exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id = workspace_id
        and wm.user_id = (select auth.uid())
        and wm.role in ('owner', 'admin', 'editor')
    )
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.workspace_id = workspace_id
    )
  );
create policy "Editors can update jobs"
  on public.jobs for update to authenticated
  using (exists (
    select 1 from public.workspace_members wm
    where wm.workspace_id = workspace_id
      and wm.user_id = (select auth.uid())
      and wm.role in ('owner', 'admin', 'editor')
  ))
  with check (
    updated_by = (select auth.uid())
    and exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id = workspace_id
        and wm.user_id = (select auth.uid())
        and wm.role in ('owner', 'admin', 'editor')
    )
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.workspace_id = workspace_id
    )
  );
create policy "Editors can delete jobs"
  on public.jobs for delete to authenticated
  using (exists (
    select 1 from public.workspace_members wm
    where wm.workspace_id = workspace_id
      and wm.user_id = (select auth.uid())
      and wm.role in ('owner', 'admin', 'editor')
  ));

create policy "Workspace members can read attachments"
  on public.attachments for select to authenticated
  using (exists (
    select 1 from public.workspace_members wm
    where wm.workspace_id = workspace_id and wm.user_id = (select auth.uid())
  ));
create policy "Editors can create attachments"
  on public.attachments for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id = workspace_id
        and wm.user_id = (select auth.uid())
        and wm.role in ('owner', 'admin', 'editor')
    )
    and exists (
      select 1 from public.jobs j
      where j.id = job_id and j.project_id = project_id and j.workspace_id = workspace_id
    )
  );
create policy "Editors can update attachments"
  on public.attachments for update to authenticated
  using (exists (
    select 1 from public.workspace_members wm
    where wm.workspace_id = workspace_id
      and wm.user_id = (select auth.uid())
      and wm.role in ('owner', 'admin', 'editor')
  ))
  with check (
    exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id = workspace_id
        and wm.user_id = (select auth.uid())
        and wm.role in ('owner', 'admin', 'editor')
    )
    and exists (
      select 1 from public.jobs j
      where j.id = job_id and j.project_id = project_id and j.workspace_id = workspace_id
    )
  );
create policy "Editors can delete attachments"
  on public.attachments for delete to authenticated
  using (exists (
    select 1 from public.workspace_members wm
    where wm.workspace_id = workspace_id
      and wm.user_id = (select auth.uid())
      and wm.role in ('owner', 'admin', 'editor')
  ));

-- Private object bucket. Paths are <workspace-id>/<project-id>/<job-id>/<file-name>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'sitework-attachments',
  'sitework-attachments',
  false,
  26214400,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do nothing;

create policy "Workspace members can read attachment objects"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'sitework-attachments'
    and exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id::text = (storage.foldername(name))[1]
        and wm.user_id = (select auth.uid())
    )
  );
create policy "Editors can upload attachment objects"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'sitework-attachments'
    and exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id::text = (storage.foldername(name))[1]
        and wm.user_id = (select auth.uid())
        and wm.role in ('owner', 'admin', 'editor')
    )
  );
create policy "Editors can update attachment objects"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'sitework-attachments'
    and exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id::text = (storage.foldername(name))[1]
        and wm.user_id = (select auth.uid())
        and wm.role in ('owner', 'admin', 'editor')
    )
  )
  with check (
    bucket_id = 'sitework-attachments'
    and exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id::text = (storage.foldername(name))[1]
        and wm.user_id = (select auth.uid())
        and wm.role in ('owner', 'admin', 'editor')
    )
  );
create policy "Editors can delete attachment objects"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'sitework-attachments'
    and exists (
      select 1 from public.workspace_members wm
      where wm.workspace_id::text = (storage.foldername(name))[1]
        and wm.user_id = (select auth.uid())
        and wm.role in ('owner', 'admin', 'editor')
    )
  );

-- Explicit Data API privileges. RLS above remains the row-level authorization boundary.
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.workspaces to authenticated;
grant select, insert on public.workspace_members to authenticated;
grant select, insert, update, delete on public.projects to authenticated;
grant select, insert, update, delete on public.jobs to authenticated;
grant select, insert, update, delete on public.attachments to authenticated;

-- Compare-and-swap update: stale clients receive zero rows and must preserve
-- both versions locally rather than silently overwriting the remote record.
create or replace function public.update_job_if_version(
  p_job_id uuid,
  p_expected_version bigint,
  p_name text,
  p_payload jsonb,
  p_deleted_at timestamptz default null
)
returns setof public.jobs
language sql
security invoker
set search_path = pg_catalog, public
as $$
  update public.jobs
  set name = p_name,
      payload = p_payload,
      version = version + 1,
      updated_by = auth.uid(),
      updated_at = now(),
      deleted_at = p_deleted_at
  where id = p_job_id
    and version = p_expected_version
  returning *;
$$;

revoke all on function public.update_job_if_version(uuid, bigint, text, jsonb, timestamptz) from public;
grant execute on function public.update_job_if_version(uuid, bigint, text, jsonb, timestamptz) to authenticated;



-- Phase 3 team management extensions.
alter table public.workspace_members add column if not exists member_email text;
create or replace function private.is_workspace_manager(p_workspace_id uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public
as $is_workspace_manager$
select exists(select 1 from public.workspace_members wm where wm.workspace_id=p_workspace_id and wm.user_id=(select auth.uid()) and wm.role in ('owner','admin'));
$is_workspace_manager$;
revoke all on function private.is_workspace_manager(uuid) from public;
grant execute on function private.is_workspace_manager(uuid) to authenticated;
drop policy if exists "Members can read their own membership" on public.workspace_members;
drop policy if exists "Workspace managers can read workspace memberships" on public.workspace_members;
create policy "Members and workspace managers can read memberships" on public.workspace_members for select to authenticated
using (user_id = (select auth.uid()) or (select private.is_workspace_manager(workspace_id)));

create or replace function private.add_workspace_member_by_email(p_workspace_id uuid,p_email text,p_role text)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,auth
as $add_workspace_member$
declare v_actor uuid:=auth.uid(); v_owner uuid; v_member uuid; v_email text:=lower(trim(p_email));
begin
if v_actor is null then raise exception 'Authentication required'; end if;
if p_role not in ('admin','editor','viewer') then raise exception 'Invalid member role'; end if;
if not private.is_workspace_manager(p_workspace_id) then raise exception 'Only workspace owners and admins can manage members'; end if;
select owner_id into v_owner from public.workspaces where id=p_workspace_id;
if v_owner is null then raise exception 'Workspace not found'; end if;
if p_role='admin' and v_actor<>v_owner then raise exception 'Only the workspace owner can assign admin'; end if;
select id into v_member from auth.users where lower(email)=v_email and deleted_at is null limit 1;
if v_member is null then raise exception 'No existing Sitework account uses that email. Ask them to sign in first.'; end if;
if v_member=v_owner then raise exception 'The workspace owner already has owner access'; end if;
insert into\n public.workspace_members(workspace_id,user_id,role,member_email) values(p_workspace_id,v_member,p_role,v_email)
on conflict(workspace_id,user_id) do update set role=excluded.role,member_email=excluded.member_email;
return v_member;
end;
$add_workspace_member$;
revoke all on function private.add_workspace_member_by_email(uuid,text,text) from public;
grant execute on function private.add_workspace_member_by_email(uuid,text,text) to authenticated;

create or replace function private.update_workspace_member_role(p_workspace_id uuid,p_user_id uuid,p_role text)
returns boolean language plpgsql security definer set search_path=pg_catalog,public
as $update_workspace_member_role$
declare v_actor uuid:=auth.uid(); v_owner uuid; v_target_role text;
begin
if v_actor is null then raise exception 'Authentication required'; end if;
if p_role not in ('admin','editor','viewer') then raise exception 'Invalid member role'; end if;
if not private.is_workspace_manager(p_workspace_id) then raise exception 'Not authorized'; end if;
select owner_id into v_owner from public.workspaces where id=p_workspace_id;
select role into v_target_role from public.workspace_members where workspace_id=p_workspace_id and user_id=p_user_id;
if v_target_role is null then raise exception 'Workspace member not found'; end if;
if p_user_id=v_owner then raise exception 'The owner role cannot be changed'; end if;
if p_role='admin' and v_actor<>v_owner then raise exception 'Only the owner can assign admin'; end if;
if v_actor<>v_owner and v_target_role='admin' then raise exception 'Only the owner can change an admin'; end if;
update public.workspace_members set role=p_role where workspace_id=p_workspace_id and user_id=p_user_id;
return true;
end;
$update_workspace_member_role$;
revoke all on function private.update_workspace_member_role(uuid,uuid,text) from public;
grant execute on function private.update_workspace_member_role(uuid,uuid,text) to authenticated;

create or replace function private.remove_workspace_member(p_workspace_id uuid,p_user_id uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog,public
as $remove_workspace_member$
declare v_actor uuid:=auth.uid(); v_owner uuid; v_target_role text;
begin
if v_actor is null then raise exception 'Authentication required'; end if;
if not private.is_workspace_manager(p_workspace_id) then raise exception 'Not authorized'; end if;
select owner_id into v_owner from public.workspaces where id=p_workspace_id;
select role into v_target_role from public.workspace_members where workspace_id=p_workspace_id and user_id=p_user_id;
if v_target_role is null then return false; end if;
if p_user_id=v_owner then raise exception 'The workspace owner cannot be removed'; end if;
if v_actor<>v_owner and v_target_role='admin' then raise exception 'Only the owner can remove an admin'; end if;
delete from public.workspace_members where workspace_id=p_workspace_id and user_id=p_user_id;
return true;
end;
$remove_workspace_member$;
revoke all on function private.remove_workspace_member(uuid,uuid) from public;
grant execute on function private.remove_workspace_member(uuid,uuid) to authenticated;

create or replace function public.add_workspace_member_by_email(p_workspace_id uuid,p_email text,p_role text)
returns uuid language sql security invoker set search_path=pg_catalog,public
as $add_workspace_member_wrapper$ select private.add_workspace_member_by_email(p_workspace_id,p_email,p_role); $add_workspace_member_wrapper$;
revoke all on function public.add_workspace_member_by_email(uuid,text,text) from public;
grant execute on function public.add_workspace_member_by_email(uuid,text,text) to authenticated;
create or replace function public.update_workspace_member_role(p_workspace_id uuid,p_user_id uuid,p_role text)
returns boolean language sql security invoker set search_path=pg_catalog,public
as $update_workspace_member_wrapper$ select private.update_workspace_member_role(p_workspace_id,p_user_id,p_role); $update_workspace_member_wrapper$;
revoke all on function public.update_workspace_member_role(uuid,uuid,text) from public;
grant execute on function public.update_workspace_member_role(uuid,uuid,text) to authenticated;
create or replace function public.remove_workspace_member(p_workspace_id uuid,p_user_id uuid)
returns boolean language sql security invoker set search_path=pg_catalog,public
as $remove_workspace_member_wrapper$ select private.remove_workspace_member(p_workspace_id,p_user_id); $remove_workspace_member_wrapper$;
revoke all on function public.remove_workspace_member(uuid,uuid) from public;
grant execute on function public.remove_workspace_member(uuid,uuid) to authenticated;



-- Opt-in, versioned synchronization for non-secret user preferences.
create table if not exists public.workspace_settings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  setting_key text not null check (setting_key in ('fst-role','fst-big','fst-crs','fst-brand')),
  value jsonb not null,
  version bigint not null default 1 check (version > 0),
  created_by uuid not null references auth.users(id) on delete restrict,
  updated_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(workspace_id,setting_key)
);
create index if not exists workspace_settings_workspace_idx on public.workspace_settings(workspace_id);
alter table public.workspace_settings enable row level security;
create policy "Workspace members can read settings" on public.workspace_settings
for select to authenticated using ((select private.is_workspace_member(workspace_id)));
create policy "Editors can create settings" on public.workspace_settings
for insert to authenticated with check (
  created_by=(select auth.uid()) and updated_by=(select auth.uid())
  and exists(select 1 from public.workspace_members wm where wm.workspace_id=workspace_id and wm.user_id=(select auth.uid()) and wm.role in ('owner','admin','editor'))
);
create policy "Editors can update settings" on public.workspace_settings
for update to authenticated using (
  exists(select 1 from public.workspace_members wm where wm.workspace_id=workspace_id and wm.user_id=(select auth.uid()) and wm.role in ('owner','admin','editor'))
) with check (
  updated_by=(select auth.uid())
  and exists(select 1 from public.workspace_members wm where wm.workspace_id=workspace_id and wm.user_id=(select auth.uid()) and wm.role in ('owner','admin','editor'))
);
grant select,insert,update on public.workspace_settings to authenticated;
create or replace function public.update_workspace_setting_if_version(
  p_workspace_id uuid,p_setting_key text,p_expected_version bigint,p_value jsonb
)
returns setof public.workspace_settings language sql security invoker
set search_path=pg_catalog,public
as $update_workspace_setting$
update public.workspace_settings set value=p_value,version=version+1,updated_by=auth.uid(),updated_at=now()
where workspace_id=p_workspace_id and setting_key=p_setting_key and version=p_expected_version
returning *;
$update_workspace_setting$;
revoke all on function public.update_workspace_setting_if_version(uuid,text,bigint,jsonb) from public;
grant execute on function public.update_workspace_setting_if_version(uuid,text,bigint,jsonb) to authenticated;


-- Email invitations: managers create a pending invitation; the invited user
-- accepts after signing in with the invited email. No service-role key is used
-- in the browser, and invitation rows are never directly exposed via the API.
create table if not exists public.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null check (email = lower(trim(email))),
  role text not null check (role in ('admin','editor','viewer')),
  invited_by uuid not null references auth.users(id) on delete cascade,
  accepted_by uuid references auth.users(id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (workspace_id,email)
);
create index if not exists workspace_invitations_email_idx on public.workspace_invitations(email);
alter table public.workspace_invitations enable row level security;
revoke all on public.workspace_invitations from anon, authenticated;

create or replace function private.create_workspace_invitation(p_workspace_id uuid,p_email text,p_role text)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,auth
as $create_workspace_invitation$
declare v_actor uuid:=auth.uid(); v_owner uuid; v_email text:=lower(trim(p_email)); v_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  if v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\\.[^[:space:]@]+$' then raise exception 'Enter a valid email address'; end if;
  if p_role not in ('admin','editor','viewer') then raise exception 'Invalid member role'; end if;
  if not private.is_workspace_manager(p_workspace_id) then raise exception 'Only workspace owners and admins can invite members'; end if;
  select owner_id into v_owner from public.workspaces where id=p_workspace_id;
  if v_owner is null then raise exception 'Workspace not found'; end if;
  if p_role='admin' and v_actor<>v_owner then raise exception 'Only the workspace owner can invite an admin'; end if;
  if exists(select 1 from public.workspace_members where workspace_id=p_workspace_id and member_email=v_email) then
    raise exception 'This email already belongs to a workspace member';
  end if;
  insert into public.workspace_invitations(workspace_id,email,role,invited_by,accepted_by,accepted_at)
  values(p_workspace_id,v_email,p_role,v_actor,null,null)
  on conflict(workspace_id,email) do update
    set role=excluded.role,invited_by=excluded.invited_by,accepted_by=null,accepted_at=null,created_at=now()
  returning id into v_id;
  return v_id;
end;
$create_workspace_invitation$;
revoke all on function private.create_workspace_invitation(uuid,text,text) from public;
grant execute on function private.create_workspace_invitation(uuid,text,text) to authenticated;

create or replace function private.accept_workspace_invitations()
returns integer language plpgsql security definer set search_path=pg_catalog,public,auth
as $accept_workspace_invitations$
declare v_user uuid:=auth.uid(); v_email text; v_count integer:=0; v_inv record; v_owner uuid;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  select lower(email) into v_email from auth.users where id=v_user and deleted_at is null;
  if v_email is null then raise exception 'Verified account email required'; end if;
  for v_inv in
    select id,workspace_id,role from public.workspace_invitations
    where email=v_email and accepted_at is null
    order by created_at
    for update
  loop
    select owner_id into v_owner from public.workspaces where id=v_inv.workspace_id;
    if v_owner is not null and v_user<>v_owner then
      insert into public.workspace_members(workspace_id,user_id,role,member_email)
      values(v_inv.workspace_id,v_user,v_inv.role,v_email)
      on conflict(workspace_id,user_id) do update set role=excluded.role,member_email=excluded.member_email;
      update public.workspace_invitations set accepted_by=v_user,accepted_at=now() where id=v_inv.id;
      v_count:=v_count+1;
    end if;
  end loop;
  return v_count;
end;
$accept_workspace_invitations$;
revoke all on function private.accept_workspace_invitations() from public;
grant execute on function private.accept_workspace_invitations() to authenticated;

create or replace function public.create_workspace_invitation(p_workspace_id uuid,p_email text,p_role text)
returns uuid language sql security invoker set search_path=pg_catalog,public
as $create_workspace_invitation_wrapper$
  select private.create_workspace_invitation(p_workspace_id,p_email,p_role);
$create_workspace_invitation_wrapper$;
revoke all on function public.create_workspace_invitation(uuid,text,text) from public;
grant execute on function public.create_workspace_invitation(uuid,text,text) to authenticated;

create or replace function public.accept_workspace_invitations()
returns integer language sql security invoker set search_path=pg_catalog,public
as $accept_workspace_invitations_wrapper$ select private.accept_workspace_invitations(); $accept_workspace_invitations_wrapper$;
revoke all on function public.accept_workspace_invitations() from public;
grant execute on function public.accept_workspace_invitations() to authenticated;


-- Invitation hardening: reject null addresses, prevent inviting existing
-- members, and never change the role of a membership that already exists.
create or replace function private.create_workspace_invitation(p_workspace_id uuid,p_email text,p_role text)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,auth
as $create_workspace_invitation$
declare v_actor uuid:=auth.uid(); v_owner uuid; v_email text:=lower(trim(p_email)); v_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  if v_email is null or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\\.[^[:space:]@]+$' then raise exception 'Enter a valid email address'; end if;
  if p_role not in ('admin','editor','viewer') then raise exception 'Invalid member role'; end if;
  if not private.is_workspace_manager(p_workspace_id) then raise exception 'Only workspace owners and admins can invite members'; end if;
  select owner_id into v_owner from public.workspaces where id=p_workspace_id;
  if v_owner is null then raise exception 'Workspace not found'; end if;
  if p_role='admin' and v_actor<>v_owner then raise exception 'Only the workspace owner can invite an admin'; end if;
  if exists(select 1 from public.workspace_members wm left join auth.users u on u.id=wm.user_id
    where wm.workspace_id=p_workspace_id and (lower(coalesce(wm.member_email,u.email))=v_email or lower(u.email)=v_email)) then
    raise exception 'This email already belongs to a workspace member';
  end if;
  insert into public.workspace_invitations(workspace_id,email,role,invited_by,accepted_by,accepted_at)
  values(p_workspace_id,v_email,p_role,v_actor,null,null)
  on conflict(workspace_id,email) do update
    set role=excluded.role,invited_by=excluded.invited_by,accepted_by=null,accepted_at=null,created_at=now()
  returning id into v_id;
  return v_id;
end;
$create_workspace_invitation$;
create or replace function private.accept_workspace_invitations()
returns integer language plpgsql security definer set search_path=pg_catalog,public,auth
as $accept_workspace_invitations$
declare v_user uuid:=auth.uid(); v_email text; v_count integer:=0; v_inv record; v_owner uuid;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  select lower(email) into v_email from auth.users where id=v_user and deleted_at is null;
  if v_email is null then raise exception 'Verified account email required'; end if;
  for v_inv in select id,workspace_id,role from public.workspace_invitations
    where email=v_email and accepted_at is null order by created_at for update
  loop
    select owner_id into v_owner from public.workspaces where id=v_inv.workspace_id;
    if v_owner is not null and v_user<>v_owner then
      insert into public.workspace_members(workspace_id,user_id,role,member_email)
      values(v_inv.workspace_id,v_user,v_inv.role,v_email)
      on conflict(workspace_id,user_id) do nothing;
      update public.workspace_invitations set accepted_by=v_user,accepted_at=now() where id=v_inv.id;
      v_count:=v_count+1;
    end if;
  end loop;
  return v_count;
end;
$accept_workspace_invitations$;

-- Explicit deny policy keeps invitation records RPC-only while making the
-- intended RLS boundary visible to schema advisors.
create policy "No direct access to workspace invitations"
on public.workspace_invitations for all to authenticated using (false) with check (false);
