const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

async function api(path: string, key: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers);
  headers.set("apikey", key);
  headers.set("Authorization", `Bearer ${key}`);
  headers.set("Content-Type", "application/json");
  headers.set("Accept-Profile", "public");
  if (options.method && options.method !== "GET") headers.set("Content-Profile", "public");
  return fetch(path, { ...options, headers });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return json(503, { error: "server_not_configured" });

  const token = (req.headers.get("Authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return json(401, { error: "unauthorized" });
  const auth = await fetch(`${url}/auth/v1/user`, { headers: { apikey: anonKey, Authorization: `Bearer ${token}` } });
  if (!auth.ok) return json(401, { error: "invalid_session" });
  const user = await auth.json();

  let body: { workspace_id?: string; approval_id?: string; decision?: string };
  try {
    const raw = await req.text();
    if (raw.length > 4000) return json(413, { error: "payload_too_large" });
    body = JSON.parse(raw);
  } catch {
    return json(400, { error: "invalid_json" });
  }
  const workspaceId = body.workspace_id ?? "";
  const approvalId = body.approval_id ?? "";
  const decision = body.decision ?? "";
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuid.test(workspaceId) || !uuid.test(approvalId) || !["approved", "rejected"].includes(decision)) {
    return json(400, { error: "invalid_request" });
  }

  const membershipUrl = new URL(`${url}/rest/v1/workspace_members`);
  membershipUrl.search = new URLSearchParams({
    select: "role", workspace_id: `eq.${workspaceId}`, user_id: `eq.${user.id}`, limit: "1",
  }).toString();
  const membership = await api(membershipUrl.toString(), serviceKey);
  if (!membership.ok) return json(503, { error: "authorization_check_failed" });
  const roles = await membership.json();
  if (!roles.length || !["owner", "admin"].includes(roles[0].role)) return json(403, { error: "workspace_admin_required" });

  const updateUrl = new URL(`${url}/rest/v1/growth_approval_requests`);
  updateUrl.search = new URLSearchParams({
    id: `eq.${approvalId}`, workspace_id: `eq.${workspaceId}`, status: "eq.pending", select: "id,status,action_type,summary",
  }).toString();
  const update = await api(updateUrl.toString(), serviceKey, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ status: decision, reviewed_by: user.id, reviewed_at: new Date().toISOString() }),
  });
  if (!update.ok) return json(503, { error: "approval_update_failed" });
  const [approval] = await update.json();
  if (!approval) return json(409, { error: "approval_not_pending_or_not_found" });

  const audit = await api(`${url}/rest/v1/growth_audit_events`, serviceKey, {
    method: "POST",
    body: JSON.stringify({
      workspace_id: workspaceId, actor_type: "user", actor_id: user.id,
      event_type: `approval.${decision}`, entity_type: "approval_request", entity_id: approvalId,
      details: { action_type: approval.action_type },
    }),
  });
  if (!audit.ok) return json(503, { error: "audit_record_failed", approval });
  return json(200, { approval });
});
