# HubSpot integration mapping

**Connection state:** Connected and schema-discovery verified.  
**Write state:** No CRM records have been created or changed during discovery.

## Account capabilities verified

- Standard CRM object types: `CONTACT`, `COMPANY`, `DEAL`, and `TICKET`.
- Read and write access reported as `AVAILABLE` for all four types.
- Account currency: USD.
- Account timezone: US/Eastern.
- The default deal pipeline is `Sales Pipeline`.

## Contact mapping

| Sitework lead field | HubSpot contact property | Rule |
|---|---|---|
| email | `email` | Required for contact sync; normalize for matching |
| contact_name (given name) | `firstname` | Optional |
| contact_name (family name) | `lastname` | Optional |
| phone | `phone` | Optional; normalize to international format where possible |
| job_title | `jobtitle` | Optional |
| lifecycle_stage | `lifecyclestage` | Map only after lifecycle values are reviewed |
| lead_status | `hs_lead_status` | Map only after valid enumeration options are fetched |
| country | `country` | Optional; use explicit form input, never inferred location |

Never overwrite a populated HubSpot property with an empty Sitework value. On conflicts, preserve the HubSpot value and log the conflict for review. Contact sync must be idempotent using normalized email and must not merge records based only on company name.

## Company mapping

| Sitework lead field | HubSpot company property |
|---|---|
| company_name | `name` |
| website | `website` / `domain` |
| industry | `industry` |
| company_size | `numberofemployees` (only after a validated numeric conversion) |
| country | `country` |

Associate a contact with a company only when a verified domain or an explicit user selection establishes the relationship.

## Deal pipeline discovered

HubSpot returned one default pipeline, `Sales Pipeline`, with these stages:

| HubSpot stage ID | Label | Probability |
|---|---|---:|
| `appointmentscheduled` | Appointment Scheduled | 20% |
| `qualifiedtobuy` | Qualified To Buy | 40% |
| `presentationscheduled` | Presentation Scheduled | 60% |
| `decisionmakerboughtin` | Decision Maker Bought-In | 80% |
| `contractsent` | Contract Sent | 90% |
| `closedwon` | Closed Won | 100% |
| `closedlost` | Closed Lost | 0% |

Sitework's internal opportunity stages do not map one-to-one to this pipeline. In particular, `demo_completed`, `proposal`, and `negotiation` have no exact equivalents. Do not create or move deals automatically until a human approves a stage mapping. Never mark a deal closed-won based only on an AI recommendation; require a verified subscription/payment event.

## Sync rules

1. Sitework's private Supabase `growth` schema remains the internal growth source of truth.
2. HubSpot is the external CRM workspace for human sales operations.
3. Only sync records with a valid workspace and an explicit integration-enabled setting.
4. Preserve source, campaign, locale, country, and consent evidence in Sitework. Do not infer consent from a HubSpot lifecycle stage.
5. Respect opt-outs and suppression state before any outbound marketing. Syncing a CRM record does not authorize email.
6. Use an outbox/retry pattern with stable idempotency keys for production synchronization.
7. Record every create/update attempt, provider object ID, result, and conflict in the Sitework audit trail.
8. Do not bulk import, email, publish, or modify existing CRM records without explicit approval.
9. Store HubSpot credentials only in server-side secrets. Never place private credentials in browser, mobile, or desktop bundles.

## Next implementation gates

- [ ] Fetch and validate HubSpot property enumeration options for lifecycle stage and lead status.
- [ ] Confirm contact/company association rules and conflict policy.
- [ ] Approve exact Sitework-to-HubSpot deal-stage mapping.
- [ ] Add server-side HubSpot credentials and workspace integration settings.
- [ ] Implement a dry-run sync preview and human approval before the first write.
- [ ] Add retry, idempotency, rate-limit handling, and audit verification.
- [ ] Run a test against a dedicated test contact/company before enabling production sync.

Discovery did not read, create, update, or email any customer records.
