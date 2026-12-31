# Sitework growth workflows

## 1. Lead-to-customer

1. **Capture:** Website demo/contact forms create a lead with source, locale, country, and consent evidence.
2. **Deduplicate:** Normalize email and website; match within the workspace before creating a new lead.
3. **Qualify:** Lead Qualification scores fit, need, urgency, authority, and readiness. Score is a recommendation, not an automatic rejection.
4. **Route:** Qualified leads create/attach an opportunity and a sales task.
5. **Prepare:** Sales Advisor drafts a discovery plan, demo agenda, tailored use cases, and follow-up.
6. **Approve/send:** A human approves external emails, proposals, discounts, and commitments.
7. **Close:** A confirmed subscription/payment event—not an agent guess—marks the opportunity won and creates a customer record.

## 2. Campaign-to-pipeline

1. Market Intelligence prepares segment and competitor briefs.
2. Campaign Manager proposes channel mix, audience, spend ceiling, experiments, and attribution.
3. Creative Studio and SEO & Content create copy, landing-page, image, and video briefs.
4. Claims review checks every product statement against approved product facts and current release status.
5. Human approval is required before publishing or spending.
6. Campaign performance is attributed to leads and opportunities using campaign/source IDs.
7. Analytics reports cost per qualified lead, demo conversion, pipeline contribution, and revenue.

## 3. Customer onboarding and deployment

1. A verified closed-won event creates an onboarding project.
2. Onboarding Agent drafts a plan based on plan entitlements, user count, data-import needs, and customer goals.
3. Implementation Specialist verifies workspace, roles, supported devices, and training completion.
4. Deployment Agent checks acceptance evidence, connectivity/sync behavior, backup/restore, permissions, and known limitations.
5. Production go-live requires a human approval and completed checklist.
6. Customer Success takes over with an agreed success plan and 30/60/90-day adoption checkpoints.

## 4. Support and retention

1. Support case is categorized by urgency, product area, and customer impact.
2. Agent drafts troubleshooting steps using approved documentation only.
3. Customer data is accessed only when the support user has an authorized purpose and the minimum necessary access.
4. High-impact incidents are escalated to a human; no agent changes customer data or permissions autonomously.
5. Customer Success prepares health and churn-risk summaries; renewal or subscription changes require human approval.

## Event contracts

| Event | Producer | Consumer | Idempotency key |
|---|---|---|---|
| `lead.created` | Website/API | Qualification, RevOps | lead ID |
| `lead.qualified` | Qualification | Sales Advisor | lead ID + score version |
| `campaign.approved` | Approval service | Campaign connector | approval ID |
| `opportunity.won` | Verified billing/CRM | Onboarding | opportunity ID |
| `onboarding.ready` | Onboarding | Deployment | onboarding project ID |
| `deployment.verified` | Deployment checklist | Customer Success | checklist ID |
| `customer.health_changed` | Analytics/CS | Growth Director | customer ID + period |

## Approval matrix

| Action | Default behavior |
|---|---|
| Research, scoring, draft creation, internal reports | Agent may execute |
| Create/update CRM records within assigned workspace | Agent may execute with audit event |
| Send one-to-one external email | Human approval |
| Bulk email, publish public content, launch ads | Human approval |
| Any ad spend or budget increase | Human approval |
| Discount, pricing, contract, subscription, refund | Human approval |
| Customer-data export or permission change | Human approval + authorization check |
| Production deployment / go-live | Human approval + evidence |
| Delete records or disable safety controls | Not available to agents |

## Global operating rules

- Store timestamps in UTC; render in the user's locale.
- Store locale, country, and currency explicitly; never infer legal consent from location alone.
- Respect applicable privacy, marketing, and data-retention rules in each market.
- Maintain suppression lists and opt-out state before outbound marketing.
- Use one source of truth for product claims, pricing, plans, and release availability.
- Do not fabricate customer testimonials, integrations, case studies, performance claims, or product capabilities.
