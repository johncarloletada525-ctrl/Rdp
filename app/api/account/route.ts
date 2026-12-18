import { getAuthenticatedUser, errorResponse } from "@/lib/api-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return errorResponse("Sign in to view account settings.", 401);
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("profiles").select("id, full_name, is_admin, created_at").eq("id", user.id).single();
  if (error) return errorResponse("Unable to load account settings.", 500);
  return Response.json({ profile: { ...data, email: user.email } });
}

export async function PATCH(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return errorResponse("Sign in to update account settings.", 401);
  let fullName: unknown;
  try {
    fullName = (await request.json()).full_name;
  } catch {
    return errorResponse("Request body must be valid JSON.", 400);
  }
  if (typeof fullName !== "string" || fullName.trim().length < 2 || fullName.trim().length > 80) {
    return errorResponse("Name must be between 2 and 80 characters.", 400);
  }
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("profiles").update({ full_name: fullName.trim() }).eq("id", user.id);
  if (error) return errorResponse("Unable to save account settings.", 500);
  return Response.json({ ok: true });
}
