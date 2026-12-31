-- Restricted Data API views for the private growth schema.
create or replace view public.growth_leads with (security_invoker = true) as select * from growth.leads;
create or replace view public.growth_campaigns with (security_invoker = true) as select * from growth.campaigns;
create or replace view public.growth_content_assets with (security_invoker = true) as select * from growth.content_assets;
create or replace view public.growth_opportunities with (security_invoker = true) as select * from growth.opportunities;
create or replace view public.growth_customers with (security_invoker = true) as select * from growth.customers;
create or replace view public.growth_onboarding_projects with (security_invoker = true) as select * from growth.onboarding_projects;
create or replace view public.growth_deployment_checklists with (security_invoker = true) as select * from growth.deployment_checklists;
create or replace view public.growth_agent_runs with (security_invoker = true) as select * from growth.agent_runs;
create or replace view public.growth_approval_requests with (security_invoker = true) as select * from growth.approval_requests;
create or replace view public.growth_audit_events with (security_invoker = true) as select * from growth.audit_events;
revoke all on public.growth_leads, public.growth_campaigns, public.growth_content_assets, public.growth_opportunities, public.growth_customers, public.growth_onboarding_projects, public.growth_deployment_checklists, public.growth_agent_runs, public.growth_approval_requests, public.growth_audit_events from public, anon, authenticated;
grant select, insert, update, delete on public.growth_leads, public.growth_campaigns, public.growth_content_assets, public.growth_opportunities, public.growth_customers, public.growth_onboarding_projects, public.growth_deployment_checklists, public.growth_agent_runs, public.growth_approval_requests to service_role;
grant select, insert on public.growth_audit_events to service_role;

revoke update, delete, truncate on public.growth_audit_events from service_role;
