import { getAuthenticatedUser, errorResponse } from "@/lib/api-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return errorResponse("Sign in to continue.", 401);
  const admin = createSupabaseAdminClient();
  const { data: profile } = await admin.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!profile?.is_admin) return errorResponse("Administrator access is required.", 403);

  const [
    { data: users, error: usersError },
    { data: sessions, error: sessionsError },
    { count: userCount, error: userCountError },
    { count: sessionCount, error: sessionCountError },
    { count: runningCount, error: runningCountError }
  ] = await Promise.all([
    admin.from("profiles").select("id, full_name, created_at").order("created_at", { ascending: false }).limit(100),
    admin.from("cloud_sessions").select("id, status, created_at").order("created_at", { ascending: false }).limit(200),
    admin.from("profiles").select("id", { count: "exact", head: true }),
    admin.from("cloud_sessions").select("id", { count: "exact", head: true }),
    admin.from("cloud_sessions").select("id", { count: "exact", head: true }).eq("status", "running")
  ]);
  if (usersError || sessionsError || userCountError || sessionCountError || runningCountError) {
    return errorResponse("Unable to load administrator data.", 500);
  }

  const userIds = (users || []).map((item) => item.id);
  const { data: authData, error: authError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (authError) return errorResponse("Unable to load administrator data.", 500);
  const emails = new Map(authData.users.filter((item) => userIds.includes(item.id)).map((item) => [item.id, item.email || ""]));
  const counts = {
    users: userCount || 0,
    sessions: sessionCount || 0,
    running: runningCount || 0
  };
  return Response.json({
    counts,
    users: (users || []).map((item) => ({ ...item, email: emails.get(item.id) || "" })),
    sessions: (sessions || []).slice(0, 20)
  });
}
