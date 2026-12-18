import type { PostgrestError } from "@supabase/supabase-js";

export type DatabaseDiagnostic = {
  ok: boolean;
  message: string;
  code?: string;
};

export function diagnoseDatabaseError(error: PostgrestError, table = "cloud_sessions"): DatabaseDiagnostic {
  const code = error.code || "unknown";
  if (code === "42P01" || code === "PGRST205") {
    return {
      ok: false,
      code,
      message: `The Supabase ${table} table is missing. Apply 202612180001_init.sql in the Supabase SQL Editor.`
    };
  }
  if (code === "42703" || code === "PGRST204") {
    return {
      ok: false,
      code,
      message: "A required database column is missing. Apply 202612180002_provider_selection.sql in the Supabase SQL Editor."
    };
  }
  if (code === "42501" || code === "PGRST301") {
    return {
      ok: false,
      code,
      message: "Supabase denied the server database request. Check SUPABASE_SERVICE_ROLE_KEY in Render and confirm it is the service_role key."
    };
  }
  return {
    ok: false,
    code,
    message: "Supabase could not read the environment table. Check the applied migrations and Render Supabase credentials."
  };
}

export function recordDatabaseError(context: string, error: PostgrestError) {
  console.error(`[${context}] Supabase database error`, {
    code: error.code || "unknown",
    message: error.message,
    details: error.details,
    hint: error.hint
  });
}
