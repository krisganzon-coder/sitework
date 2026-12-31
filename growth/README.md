# Sitework AI Growth Organization

This directory defines the global AI-led marketing, sales, onboarding, deployment, and customer-success operating model.

## Operating model

- One Growth Director coordinates 13 specialized agents (12 functional agents plus the director).
- Agents research, classify, draft, score, and report.
- External, financial, customer-impacting, and production actions require human approval.
- Every run and approval is stored in the private Supabase `growth` schema.
- The CRM is workspace-scoped and isolated from Sitework's field-job data.

## Current implementation

- Agent registry: `agents.json`
- Verified HubSpot CRM mapping and integration gates: `integrations/hubspot-mapping.md`
- Workflow and event contracts: `workflows.md`
- Hosted database schema: Supabase migrations `sitework_ai_growth_organization`, `sitework_growth_service_views`, and `sitework_growth_foreign_key_indexes`, and `sitework_growth_audit_view_read_insert_only`
- Backend function scaffolds: `../supabase/functions/growth-orchestrator/index.ts` and `../supabase/functions/growth-approval-review/index.ts` (not deployed; secrets are not configured)
- SQL source snapshots: `../supabase/schema/growth_ai_organization.sql`, `../supabase/schema/growth_service_views.sql`, and `../supabase/schema/growth_foreign_key_indexes.sql`

## Integrations

| Integration | Purpose | State |
|---|---|---|
| Supabase Auth + Postgres | Identity, workspace authorization, CRM and audit data | Existing project; growth schema applied |
| OpenAI Responses API | Agent reasoning and structured outputs | Function scaffold; API key/model configuration required |
| Sitework website | Lead capture and demo requests | Integration contract defined; form wiring pending |
| Resend | Transactional and lifecycle email | Selected for Auth SMTP previously; sending domain/SMTP still unconfigured |
| HubSpot (optional) | External CRM sync | Not connected; internal CRM schema is the initial system of record |
| Google/Meta/LinkedIn Ads | Paid acquisition | Not connected; campaign drafts only until OAuth/account approvals |
| Canva / video tooling | Creative production | Creative briefs first; account/API automation not connected |
| Stripe / billing events | Verified subscription lifecycle | Existing billing integration not evidenced; must be connected before auto customer conversion |

No external advertising, email campaign, or billing actions are executed by the current scaffold.

## Required secrets for the Edge Function

Set these as Supabase Edge Function secrets (never in Vite/client variables):

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY` (or the project's publishable key)
- `SUPABASE_SERVICE_ROLE_KEY`
- `OPENAI_API_KEY`
- `OPENAI_MODEL` (optional; default is `gpt-6.3-astra`)

## API contract

POST `/functions/v1/growth-orchestrator`

```json
{
  "workspace_id": "uuid",
  "agent_key": "market_intelligence",
  "task": "Prepare a market brief for field-service software buyers in Australia.",
  "context": {}
}
```

The caller must have a valid Supabase user session and be an owner/admin of the specified workspace. The response is a structured agent report and a list of pending approval IDs, if the agent proposed actions. The function does not execute external side effects.

POST `/functions/v1/growth-approval-review` with `workspace_id`, `approval_id`, and `decision` (`approved` or `rejected`) to record a human decision. This endpoint only records the decision; it does not execute the proposed action.

## Data protection

- CRM records live in `growth`, not in public Sitework job tables.
- The `growth` schema is not exposed through the Data API.
- Restricted `public.growth_*` views use `security_invoker = true` and grant access only to `service_role`, allowing the Edge Function to use the standard Data API without exposing CRM data to browser roles.
- Only trusted server-side code may use the service-role credential.
- User JWT is validated before the server uses service-role access.
- Workspace owner/admin membership is checked server-side.
- Approval actions are stored pending; there is no agent endpoint to execute an approval.
- Audit log is append-only for the service role; the public service view is insert/select only.
- Do not place service-role credentials in web, mobile, or desktop builds.

## Deployment and verification still required

1. Configure Edge Function secrets.
2. Deploy `growth-orchestrator` to Supabase.
3. Test an owner/admin request and reject a non-member/member-only request.
4. Test malformed inputs, unknown agent keys, model errors, and rate limiting.
5. Add the approvals UI and admin reporting surface.
6. Wire the website lead form and CRM events.
7. Connect approved email, ads, calendar, and billing providers individually.
8. Generate CLI-created timestamped migration files for reproducible local resets; the hosted migrations are already applied.
