const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const schema = fs.readFileSync(path.join(__dirname, "../supabase/schema.sql"), "utf8");

test("cloud schema enables RLS on every exposed Sitework table", () => {
  for (const table of ["profiles", "workspaces", "workspace_members", "projects", "jobs", "attachments"]) {
    assert.match(schema, new RegExp("alter table public\\." + table + " enable row level security", "i"));
  }
});

test("cloud schema grants Data API access only to authenticated users", () => {
  assert.doesNotMatch(schema, /^\s*grant\s+.*\bto\s+(public|anon)\b/im);
  assert.doesNotMatch(schema, /service_role|raw_user_meta_data|user_metadata/i);
  assert.match(schema, /grant select, insert, update, delete on public\.jobs to authenticated/i);
});

test("job writes are membership-scoped and preserve optimistic versions", () => {
  assert.match(schema, /version bigint not null default 1/i);
  assert.match(schema, /unique \(project_id, local_id\)/i);
  assert.match(schema, /editors can update jobs[\s\S]*?with check/i);
  assert.match(schema, /updated_by = \(select auth\.uid\(\)\)/i);
  assert.match(schema, /unique \(id, workspace_id\)/i);
  assert.match(schema, /function public\.update_job_if_version/i);
  assert.match(schema, /version = version \+ 1/i);
  assert.match(schema, /revoke all on function public\.update_job_if_version/i);
});

test("attachment storage is private and constrained by membership", () => {
  assert.match(schema, /'sitework-attachments',[\s\S]*?false/i);
  assert.match(schema, /create policy "workspace members can read attachment objects"/i);
  assert.match(schema, /create policy "editors can upload attachment objects"/i);
  assert.match(schema, /file_size_limit/i);
});

test("workspace membership lookup avoids recursive RLS evaluation", () => {
  assert.match(schema, /create schema if not exists private/i);
  assert.match(schema, /function private\.is_workspace_member/i);
  assert.match(schema, /security definer[\s\S]*?set search_path = pg_catalog, public/i);
  assert.match(schema, /revoke all on function private\.is_workspace_member\(uuid\) from public/i);
  assert.match(schema, /or \(select private\.is_workspace_member\(id\)\)/i);
});

test("cloud schema indexes foreign-key access paths", () => {
  for (const index of [
    "workspaces_owner_idx",
    "projects_created_by_idx",
    "jobs_created_by_idx",
    "jobs_updated_by_idx",
    "jobs_project_workspace_idx",
    "attachments_workspace_idx",
    "attachments_project_idx",
    "attachments_created_by_idx",
    "attachments_job_workspace_idx"
  ]) {
    assert.match(schema, new RegExp("create index if not exists " + index, "i"));
  }
});
