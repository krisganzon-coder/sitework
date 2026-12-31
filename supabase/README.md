# Supabase setup for Sitework

Phase 3 provides optional cloud accounts, shared workspaces and synchronization. Local IndexedDB remains the source of truth for offline use.

## Hosted project

- Project: `Sitework`
- Project ref: `kwnlfxhqymppepihulhk`
- Region: `ap-southeast-1` (Singapore)
- API endpoint: `https://kwnlfxhqymppepihulhk.supabase.co`

The following hosted migrations have been applied:

- `20261231060429_sitework_phase_3_cloud_sync_foundation`
- `20261231060453_index_sitework_foreign_keys`
- `20261231070739_sitework_workspace_member_management`
- `20261231070807_sitework_workspace_member_rpc_api`
- `20261231071231_sitework_member_email_sync`
- `20261231071401_sitework_membership_policy_consolidation`
- `20261231071652_sitework_workspace_settings_sync`

The consolidated schema is in `schema.sql`. The repository still needs CLI-generated timestamped migration files before local reset/reproducible deployment workflows can be relied on. No Desktop Commander device is connected, so the Supabase CLI could not be run in the development environment.

## Required deployment configuration

1. Vercel now has `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for production, preview and development. Use a publishable key only; never place a secret or service-role key in client bundles.
2. Set the Supabase Auth Site URL and allowed redirect URLs for the deployed web origin and the mobile/desktop callback URLs.
3. Configure Resend as the custom SMTP provider and verify magic-link email delivery in Supabase Auth before production.
4. Test sign-in, invitation acceptance, team permissions and cross-device sync in real browsers/devices after Auth settings are applied.

Vercel client variables have been configured and a Phase 3 preview redeployment completed successfully. Supabase Auth redirect URLs and custom SMTP remain unconfigured. Resend has been selected as the email provider, but its sending domain, DNS verification and SMTP credentials have not yet been supplied or configured. The app remains offline-capable regardless of cloud availability.

## Data model

- `profiles`: private user profile fields keyed to `auth.users`.
- `workspaces` and `workspace_members`: ownership and team roles.
- `projects`: workspace-scoped project metadata with a stable device-local identifier.
- `jobs`: versioned JSON payloads representing Sitework job state.
- `attachments`: metadata for private photo/PDF objects in `sitework-attachments`.
- `workspace_settings`: versioned, allowlisted preferences synchronized per workspace.

All public application tables have RLS enabled. The private helper functions used by membership policies are not exposed through the Data API. Team role changes and membership removal are server-validated RPCs with owner/admin checks; users cannot grant themselves elevated roles.

## Team access

- Owners and admins can view team membership.
- Owners can assign the admin role. Admins can add editors/viewers and manage non-admin members.
- Owners cannot be removed or demoted by team RPCs.
- Users can create and switch workspaces. Owners and admins can invite an email address, change permitted roles, and remove members.
- Invitations are stored server-side with the requested role. Sitework requests a Supabase magic-link sign-in email for the invitee; after the invitee signs in with that same email, an authenticated RPC accepts the invitation and creates the membership.
- Invitation rows are not directly readable or writable through the Data API. Only manager-validated creation and authenticated email-matched acceptance RPCs are exposed.
- The invitation flow uses Supabase Auth email delivery. Resend is the selected SMTP provider, but delivery remains pending until a sending domain is verified and SMTP credentials are configured. Verify redirect URLs before production; the default email service has sending limits.
- Viewers can download workspace data but cannot upload queued jobs or edit workspace settings.

## Storage

The attachment bucket is private. Paths use `<workspace-id>/<project-id>/<job-id>/<file-name>`. Upload, replacement and deletion require owner/admin/editor membership. The bucket accepts JPEG, PNG, WebP and PDF files up to 25 MB.

After a job's row update is confirmed, Sitework uploads the current local attachments and removes obsolete remote attachment objects and metadata. When a job is deleted, its remote attachments are cleaned up as part of tombstone synchronization. If an object deletion fails, the queue item remains retryable.

## Sync contract and privacy

- IndexedDB remains the local source of truth and works without a network or account.
- Cloud sync is disabled by default. Signing in alone does not upload jobs, settings, or photos.
- Uploading starts only after the user explicitly enables sync. With consent enabled, sync can run manually or on online/15-minute background triggers while the app is active and online.
- Job rows use stable `local_id` values and compare-and-swap version updates through `update_job_if_version`. A stale update becomes a conflict; Sitework does not silently overwrite field records.
- Local queue acknowledgements are guarded by local version so a late network response cannot clear a newer edit.
- Deletions use `deleted_at` tombstones. Modified local jobs are archived as conflicts rather than deleted.
- Both local and remote conflict snapshots remain archived. The UI supports keep-local, use-cloud, and keep-both.
- Private attachment bytes are not marked synced until the object upload is confirmed. Removed local attachments are cleaned up remotely after the job row is confirmed.
- Workspace settings synchronize only `fst-role`, `fst-big`, `fst-crs`, and `fst-brand` metadata. `fst-lic` is excluded. Brand logo bytes remain local and are not uploaded by settings sync.
- Settings use per-workspace versions and conflict detection. Simultaneous local and cloud edits are archived for explicit resolution.
- Sign-out disables future sync but does not delete local jobs, settings, or photos.

## Verification and remaining work

Hosted Supabase checks have been run after schema changes. Security, performance and health checks currently report no findings at warning severity. The unused-index notices seen on a new project are informational.

Remaining before this is production-ready:

- Generate and commit CLI-created timestamped migration files from the hosted schema.
- Configure Vercel variables and Supabase Auth redirects/email delivery.
- Test real cross-device sync and team permissions using two or more authenticated accounts/devices.
- Configure and verify Auth redirects and custom SMTP for invitations.
- Test background sync behavior in installed PWA/mobile/desktop shells; browser timers may be suspended by the operating system.

No user jobs, settings, or photos have been uploaded as part of this implementation.
