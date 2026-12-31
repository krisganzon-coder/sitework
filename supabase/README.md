# Supabase setup for Sitework

Phase 3 provisions the hosted Supabase project and applies the cloud schema. It does not connect the app or upload local data.

## Required project settings

1. Hosted project: `Sitework` (`kwnlfxhqymppepihulhk`, `ap-southeast-1`).
2. Configure the Auth Site URL and allowed redirect URLs for the deployed web app and the mobile/desktop callback URLs before enabling sign-in.
3. Enable email OTP or magic-link sign-in in Auth. Keep account creation optional in the app.
4. Use only the project URL and publishable key in client applications. Never put a secret or service-role key in web, mobile, or desktop bundles.
5. The reviewed schema in `schema.sql` has been applied to the hosted project as `sitework_phase_3_cloud_sync_foundation`; supporting foreign-key indexes were applied as `index_sitework_foreign_keys`.
6. Security, performance, and health checks completed. No security findings or unindexed foreign-key findings remain; unused-index notices are expected on a new database with no workload yet.
7. Generate and commit the local timestamped migration history with the Supabase CLI before relying on local reset/reproducible deployment workflows.

## Data model

- `profiles`: private user profile fields keyed to `auth.users`.
- `workspaces` and `workspace_members`: account ownership and future team roles.
- `projects`: workspace-scoped project metadata with a stable device-local identifier.
- `jobs`: versioned JSON payloads that can represent the existing Sitework job state.
- `attachments`: metadata for private photo/PDF objects stored in the `sitework-attachments` bucket.

## Access model

Every public table has RLS enabled. A signed-in user can only read their own profile and rows in workspaces where they have a membership. Owners, admins and editors can write project, job and attachment metadata; viewers are read-only. Workspace membership initialization permits only the authenticated workspace owner to insert their own `owner` membership. Invitations and role changes must be implemented later through a server-validated flow; clients cannot grant themselves elevated roles.

Storage is private. Object paths must use `<workspace-id>/<project-id>/<job-id>/<file-name>`. Upload and modification require owner/admin/editor membership. The bucket accepts JPEG, PNG, WebP and PDF files up to 25 MB.

## Sync contract

- IndexedDB remains the local source of truth and continues to work with no network or account.
- Sync is disabled by default. No job, setting, or photo is uploaded before the user signs in and explicitly enables sync.
- Each local record maps to a cloud row through a stable `local_id`; cloud UUIDs are not used as local primary keys.
- Each job carries a monotonically increasing `version`. Updates must call `update_job_if_version` with the version last read; the database increments the version only when it still matches. A zero-row result is a conflict, not a successful save. The function runs as the caller and remains subject to RLS.
- On conflict, preserve the local and remote versions as separate recoverable copies. Never silently use last-write-wins for field records.
- Deletions use `deleted_at` tombstones until all connected devices have had a chance to observe them.
- Photo bytes upload only after metadata sync succeeds; metadata is not marked synced until the object upload is confirmed.
- A device-local IndexedDB v2 queue records job upserts and deletion tombstones. Repeated edits coalesce by stable local ID and increment a local version; queue metadata includes retry attempts, next retry time, and last error. Existing jobs can be seeded into the queue only after the user explicitly enables future sync. The queue is durable across restarts and is not a network uploader.
- IndexedDB also stores both local and remote snapshots for unresolved conflicts. A conflict remains unresolved until the user explicitly chooses local, remote, or keep-both; both snapshots remain in the archive.
- Sync acknowledgements are guarded by the local version so a slow network response cannot clear a newer edit. The account screen now has a separate Sync now action. After explicit consent, the client creates or reuses a personal workspace and default project, sends queued job metadata, uses compare-and-swap updates, records conflicts locally, and uploads private photo objects only after the job row is confirmed. Failed items receive exponential retry metadata; conflict items pause rather than repeatedly overwrite. The processor runs manually or on an online/15-minute background trigger after explicit sync consent. It uploads queued jobs and downloads cloud jobs plus their private attachments into IndexedDB on another device. It uploads queued jobs and downloads cloud jobs plus their private attachments into IndexedDB on another device. The account screen shows unresolved conflicts and supports keep-local, use-cloud, and keep-both decisions; both snapshots remain archived. Background scheduling, team workspace selection, remote attachment cleanup, and settings synchronization remain outstanding. Remote tombstones are pulled to clean local copies; locally modified jobs are conflicted rather than deleted. Sign-out disables sync and clears the in-memory client session without deleting local jobs.

## Current limitations

The hosted schema is live and verified. The repository still needs a CLI-generated timestamped migration file to mirror the hosted migration history for local reproducibility. The app now exposes an optional email magic-link account screen. The client loads the pinned Supabase JavaScript SDK only when cloud account configuration is present. Configure Vercel build variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (publishable key only), then add the deployed Sitework origin to Supabase Auth's Site URL / allowed redirect URLs and enable email OTP or magic-link delivery. Until those deployment settings are applied, the account screen remains inactive and offline use is unchanged. The app stores the user's future-sync preference locally after confirming a valid signed-in session; signing out clears that preference. The durable local queue, bidirectional job/photo sync path, and conflict-review UI are implemented. The workspace is currently a personal default workspace. Remote attachment cleanup, settings sync, online/periodic background scheduling, workspace selection, and member role management are implemented. Adding members currently requires an existing Sitework account; email invitations for people who have not signed in yet remain outstanding. The CLI-generated migration files are also outstanding. The client still requires Vercel build variables and Supabase Auth redirect/email configuration before live sign-in can be tested. No local jobs, settings, or photos have been uploaded.
