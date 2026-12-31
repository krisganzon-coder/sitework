# Supabase setup for Sitework

Phase 3 introduces the cloud schema only. It does not connect the app to a hosted Supabase project or upload local data.

## Required project settings

1. Create a dedicated Supabase project for Sitework.
2. Configure the Auth Site URL and allowed redirect URLs for the deployed web app and the mobile/desktop callback URLs before enabling sign-in.
3. Enable email OTP or magic-link sign-in in Auth. Keep account creation optional in the app.
4. Use only the project URL and publishable key in client applications. Never put a secret or service-role key in web, mobile, or desktop bundles.
5. Review the SQL in `schema.sql`, then apply it through a versioned Supabase migration.
6. Run Supabase security and performance advisors after applying the schema.

## Data model

- `profiles`: private user profile fields keyed to `auth.users`.
- `workspaces` and `workspace_members`: account ownership and future team roles.
- `projects`: workspace-scoped project metadata with a stable device-local identifier.
- `jobs`: versioned JSON payloads that can represent the existing Sitework job state.
- `attachments`: metadata for private photo/PDF objects stored in the `sitework-attachments` bucket.

## Access model

Every public table has RLS enabled. A signed-in user can only read their own profile and rows in workspaces where they have a membership. Owners, admins and editors can write project, job and attachment metadata; viewers are read-only. Workspace membership initialization permits only the authenticated workspace owner to insert their own `owner` membership. Invitations and role changes must be implemented later through a server-validated flow; clients cannot grant themselves elevated roles.

Storage is private. Object paths must use `<workspace-id>/<project-id>/<job-id>/<file-name>`. Upload and modification require owner/admin/editor membership. The bucket accepts JPEG, PNG, WebP and PDF files up to 25 MB.

## Sync contract (next implementation step)

- IndexedDB remains the local source of truth and continues to work with no network or account.
- Sync is disabled by default. No job, setting, or photo is uploaded before the user signs in and explicitly enables sync.
- Each local record maps to a cloud row through a stable `local_id`; cloud UUIDs are not used as local primary keys.
- Each job carries a monotonically increasing `version`. Updates must call `update_job_if_version` with the version last read; the database increments the version only when it still matches. A zero-row result is a conflict, not a successful save. The function runs as the caller and remains subject to RLS.
- On conflict, preserve the local and remote versions as separate recoverable copies. Never silently use last-write-wins for field records.
- Deletions use `deleted_at` tombstones until all connected devices have had a chance to observe them.
- Photo bytes upload only after metadata sync succeeds; metadata is not marked synced until the object upload is confirmed.
- Sync queue retries must be idempotent and use exponential backoff. Sign-out disables sync and clears the in-memory client session without deleting local jobs.

## Current limitations

This schema has not yet been applied to a hosted database because no Supabase project is currently connected to this ChatGPT session. The app does not yet expose sign-in, workspace, or sync controls. Those are separate implementation and verification steps.
