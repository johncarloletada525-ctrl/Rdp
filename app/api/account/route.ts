import { getAuthenticatedUser, errorResponse } from "@/lib/api-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { recordDatabaseError } from "@/lib/supabase/diagnostics";
import { ensureUserProfile } from "@/lib/supabase/profiles";

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return errorResponse("Sign in to view account settings.", 401);
  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try {
    admin = createSupabaseAdminClient();
  } catch {
    return errorResponse("Unable to connect to Supabase. Check the server-side Supabase settings in Render.", 503);
  }
  const { profile, error } = await ensureUserProfile(admin, user);
  if (error) {
    recordDatabaseError("GET /api/account", error);
    return errorResponse("Unable to load account settings. Check the Supabase profiles table and service-role key.", 500);
  }
  if (!profile) return errorResponse("Unable to create or load your account profile.", 500);
  return Response.json({ profile: { ...profile, email: user.email } });
}

export async function PATCH(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return errorResponse("Sign in to update account settings.", 401);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse("Request body must be valid JSON.", 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return errorResponse("Request body must be a JSON object.", 400);
  const fullName = (body as { full_name?: unknown }).full_name;
  if (typeof fullName !== "string" || fullName.trim().length < 2 || fullName.trim().length > 80) {
    return errorResponse("Name must be between 2 and 80 characters.", 400);
  }
  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try {
    admin = createSupabaseAdminClient();
  } catch {
    return errorResponse("Unable to connect to Supabase. Check the server-side Supabase settings in Render.", 503);
  }
  const { profile, error: profileError } = await ensureUserProfile(admin, user);
  if (profileError) {
    recordDatabaseError("PATCH /api/account:ensure-profile", profileError);
    return errorResponse("Unable to load your account profile.", 500);
  }
  if (!profile) return errorResponse("Unable to create or load your account profile.", 500);
  const { error } = await admin.from("profiles").update({ full_name: fullName.trim() }).eq("id", user.id);
  if (error) {
    recordDatabaseError("PATCH /api/account", error);
    return errorResponse("Unable to save account settings.", 500);
  }
  return Response.json({ ok: true });
}
