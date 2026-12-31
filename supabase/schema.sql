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
