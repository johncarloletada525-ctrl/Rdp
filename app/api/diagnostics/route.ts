import { getAuthenticatedUser, errorResponse } from "@/lib/api-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { diagnoseDatabaseError, recordDatabaseError } from "@/lib/supabase/diagnostics";

export const runtime = "nodejs";

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return errorResponse("Sign in to check deployment configuration.", 401);

  const environment = {
    supabaseUrl: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
    supabaseAnonKey: Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    supabaseServiceRoleKey: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY)
  };
  const database = {
    profiles: { ok: false, message: "Not checked." },
    cloudSessions: { ok: false, message: "Not checked." },
    providerMigration: { ok: false, message: "Not checked." }
  };

  if (!environment.supabaseUrl || !environment.supabaseServiceRoleKey) {
    return Response.json({
      environment,
      database: {
        ...database,
        profiles: { ok: false, message: "Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Render." },
        cloudSessions: { ok: false, message: "Database check skipped because server Supabase credentials are missing." },
        providerMigration: { ok: false, message: "Database check skipped because server Supabase credentials are missing." }
      }
    });
  }

  try {
    const admin = createSupabaseAdminClient();
    const [{ error: profileError }, { error: sessionError }] = await Promise.all([
      admin.from("profiles").select("id").eq("id", user.id).maybeSingle(),
      admin.from("cloud_sessions").select("id, provider_id").eq("user_id", user.id).limit(1)
    ]);

    if (profileError) {
      recordDatabaseError("diagnostics:profiles", profileError);
      database.profiles = diagnoseDatabaseError(profileError, "profiles");
    } else {
      database.profiles = { ok: true, message: "Profile table is readable by the server key." };
    }

    if (sessionError) {
      recordDatabaseError("diagnostics:cloud_sessions", sessionError);
      const diagnosis = diagnoseDatabaseError(sessionError);
      database.cloudSessions = diagnosis;
      database.providerMigration = diagnosis.code === "42703" || diagnosis.code === "PGRST204"
        ? diagnosis
        : { ok: false, message: "Could not verify provider migration because cloud_sessions is not readable." };
    } else {
      database.cloudSessions = { ok: true, message: "Environment table is readable by the server key." };
      database.providerMigration = { ok: true, message: "Provider selection column is present." };
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Supabase server credentials are invalid.";
    database.cloudSessions = {
      ok: false,
      message: message.includes("Supabase server credentials")
        ? "Set SUPABASE_SERVICE_ROLE_KEY in Render and redeploy."
        : "Unable to connect to Supabase. Check the project URL, service-role key, and Supabase availability."
    };
  }

  return Response.json({ environment, database });
}
