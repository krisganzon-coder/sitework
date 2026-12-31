# Growth organization verification plan

## Database security
- Confirm all ten tables exist in the private growth schema.
- Confirm RLS is enabled on every table.
- Confirm anon and authenticated have no table/view privileges.
- Confirm service_role has only required view privileges; audit view is insert/select only.
- Confirm all ten public service views use security_invoker = true.
- Confirm foreign-key indexes exist for growth-owned references.

## Edge Function
- Valid owner/admin session + valid agent key returns a structured report.
- Approval review accepts only pending records in the caller's workspace and records approved/rejected decisions.
- Approval review rejects non-admins, wrong-workspace IDs, invalid decisions, and already-reviewed records.
- Approval review never executes the external action.
- Invalid/expired JWT returns 401.
- Workspace member without owner/admin role returns 403.
- Unknown agent key returns 400.
- Oversized body returns 413.
- Missing server secrets returns 503.
- Rate limit returns 429 after 30 requests/minute/user.
- Model errors or invalid JSON mark the run failed and return a safe error response.
- Proposed external actions create pending approval records only; no external action is executed.
- Every completed run writes an audit event.

## Integration acceptance
- Website form creates a lead with source and consent evidence.
- Deduplication does not merge different people solely on company name.
- Lead source and campaign attribution survive CRM handoffs.
- A verified billing event is required before an opportunity becomes customer.
- Go-live requires completed checklist evidence and human approval.
- Opt-outs and suppression records block outbound marketing.

## Release gates
Do not consider the Edge Function production-ready until secrets are configured, Deno typecheck passes, the function is deployed with JWT verification enabled, and positive/negative tests run against a non-production workspace.
