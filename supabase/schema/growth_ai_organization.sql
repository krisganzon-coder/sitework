-- Canonical SQL snapshot for hosted migration sitework_ai_growth_organization.
-- Applied to Supabase project kwnlfxhqymppepihulhk.
create schema if not exists growth;
revoke all on schema growth from public, anon, authenticated;
grant usage on schema growth to service_role;

create table growth.leads (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces(id) on delete cascade,
 source text not null default 'manual', source_campaign text, company_name text, contact_name text, email text, website text,
 country_code text, industry text, company_size text, problem_summary text,
 qualification_score smallint check (qualification_score between 0 and 100),
 lifecycle_stage text not null default 'new' check (lifecycle_stage in ('new','contacted','qualified','disqualified','converted')),
 consent_status text not null default 'unknown' check (consent_status in ('unknown','opted_in','opted_out','legitimate_interest_review')),
 owner_user_id uuid references auth.users(id) on delete set null, metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table growth.campaigns (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces(id) on delete cascade,
 name text not null, channel text not null check (channel in ('google_ads','meta_ads','linkedin_ads','organic_social','seo','email','partner','other')),
 objective text not null, target_market text not null default 'global',
 status text not null default 'draft' check (status in ('draft','pending_approval','approved','active','paused','completed','rejected')),
 budget_amount numeric(12,2), budget_currency char(3), start_at timestamptz, end_at timestamptz,
 brief jsonb not null default '{}'::jsonb, created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table growth.content_assets (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces(id) on delete cascade,
 campaign_id uuid references growth.campaigns(id) on delete set null,
 content_type text not null check (content_type in ('ad_copy','landing_page','social_post','email','image_brief','video_brief','case_study','blog')),
 title text not null, body text not null default '', channel text, locale text not null default 'en',
 status text not null default 'draft' check (status in ('draft','pending_approval','approved','published','rejected','archived')),
 claims_review jsonb not null default '{}'::jsonb, created_by uuid references auth.users(id) on delete set null,
 approved_by uuid references auth.users(id) on delete set null, published_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table growth.opportunities (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces(id) on delete cascade,
 lead_id uuid references growth.leads(id) on delete set null, name text not null,
 stage text not null default 'discovery' check (stage in ('discovery','qualified','demo_scheduled','demo_completed','proposal','negotiation','won','lost')),
 estimated_value numeric(12,2), currency char(3), expected_close_at date, next_action text,
 owner_user_id uuid references auth.users(id) on delete set null, loss_reason text, metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table growth.customers (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces(id) on delete cascade,
 opportunity_id uuid references growth.opportunities(id) on delete set null, company_name text not null,
 primary_contact text, contact_email text, country_code text, plan_code text,
 subscription_status text not null default 'pending' check (subscription_status in ('pending','trialing','active','past_due','cancelled','suspended')),
 activated_at timestamptz, metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table growth.onboarding_projects (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces(id) on delete cascade,
 customer_id uuid not null references growth.customers(id) on delete cascade,
 status text not null default 'not_started' check (status in ('not_started','in_progress','blocked','ready_for_deployment','completed')),
 target_go_live_at date, assigned_user_id uuid references auth.users(id) on delete set null,
 checklist jsonb not null default '[]'::jsonb, blockers jsonb not null default '[]'::jsonb, notes text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table growth.deployment_checklists (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces(id) on delete cascade,
 onboarding_project_id uuid not null references growth.onboarding_projects(id) on delete cascade,
 environment text not null default 'production' check (environment in ('development','staging','production')),
 checks jsonb not null default '[]'::jsonb, verification_evidence jsonb not null default '{}'::jsonb,
 status text not null default 'not_ready' check (status in ('not_ready','in_progress','blocked','verified','live','rolled_back')),
 verified_by uuid references auth.users(id) on delete set null, verified_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table growth.agent_runs (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces(id) on delete cascade,
 agent_key text not null, trigger_type text not null default 'manual',
 status text not null default 'queued' check (status in ('queued','running','succeeded','failed','cancelled','awaiting_approval')),
 input_summary text, output jsonb not null default '{}'::jsonb, model text, tokens_input integer, tokens_output integer,
 error_code text, started_at timestamptz, finished_at timestamptz,
 created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);
create table growth.approval_requests (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces(id) on delete cascade,
 agent_run_id uuid references growth.agent_runs(id) on delete set null,
 action_type text not null check (action_type in ('ad_spend','publish_content','send_campaign','change_pricing','issue_discount','contract_commitment','subscription_change','customer_data_export','deployment_go_live','other_external_action')),
 summary text not null, proposed_payload jsonb not null default '{}'::jsonb,
 status text not null default 'pending' check (status in ('pending','approved','rejected','expired','executed','execution_failed')),
 requested_by uuid references auth.users(id) on delete set null, reviewed_by uuid references auth.users(id) on delete set null,
 reviewed_at timestamptz, expires_at timestamptz, execution_result jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create table growth.audit_events (
 id bigint generated always as identity primary key, workspace_id uuid not null references public.workspaces(id) on delete cascade,
 actor_type text not null check (actor_type in ('user','agent','system','integration')), actor_id text,
 event_type text not null, entity_type text, entity_id text, details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);

create index growth_leads_workspace_stage_idx on growth.leads(workspace_id, lifecycle_stage, created_at desc);
create index growth_leads_email_idx on growth.leads(workspace_id, lower(email)) where email is not null;
create index growth_campaigns_workspace_status_idx on growth.campaigns(workspace_id, status, created_at desc);
create index growth_content_assets_workspace_status_idx on growth.content_assets(workspace_id, status, created_at desc);
create index growth_opportunities_workspace_stage_idx on growth.opportunities(workspace_id, stage, created_at desc);
create index growth_customers_workspace_status_idx on growth.customers(workspace_id, subscription_status, created_at desc);
create index growth_onboarding_workspace_status_idx on growth.onboarding_projects(workspace_id, status, created_at desc);
create index growth_deployments_workspace_status_idx on growth.deployment_checklists(workspace_id, status, created_at desc);
create index growth_agent_runs_workspace_created_idx on growth.agent_runs(workspace_id, created_at desc);
create index growth_approvals_workspace_status_idx on growth.approval_requests(workspace_id, status, created_at desc);
create index growth_audit_workspace_created_idx on growth.audit_events(workspace_id, created_at desc);

alter table growth.leads enable row level security;
alter table growth.campaigns enable row level security;
alter table growth.content_assets enable row level security;
alter table growth.opportunities enable row level security;
alter table growth.customers enable row level security;
alter table growth.onboarding_projects enable row level security;
alter table growth.deployment_checklists enable row level security;
alter table growth.agent_runs enable row level security;
alter table growth.approval_requests enable row level security;
alter table growth.audit_events enable row level security;

revoke all on all tables in schema growth from public, anon, authenticated;
grant select, insert, update, delete on all tables in schema growth to service_role;
grant usage, select on all sequences in schema growth to service_role;
alter default privileges in schema growth revoke all on tables from public, anon, authenticated;
alter default privileges in schema growth grant select, insert, update, delete on tables to service_role;
alter default privileges in schema growth grant usage, select on sequences to service_role;
revoke update, delete on growth.audit_events from service_role;
grant select, insert on growth.audit_events to service_role;
