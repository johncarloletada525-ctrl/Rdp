import type { PostgrestError } from "@supabase/supabase-js";
import type { createSupabaseAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;
type ProfileRow = {
  id: string;
  full_name: string;
  is_admin: boolean;
  created_at: string;
};

export async function ensureUserProfile(
  admin: AdminClient,
  user: { id: string; user_metadata?: Record<string, unknown> | null }
): Promise<{ profile: ProfileRow | null; error: PostgrestError | null }> {
  const metadataName = user.user_metadata?.full_name;
  const fullName = typeof metadataName === "string" ? metadataName.trim().slice(0, 80) : "";

  const { error: insertError } = await admin.from("profiles").upsert(
    { id: user.id, full_name: fullName },
    { onConflict: "id", ignoreDuplicates: true }
  );
  if (insertError) return { profile: null, error: insertError };

  const { data, error } = await admin
    .from("profiles")
    .select("id, full_name, is_admin, created_at")
    .eq("id", user.id)
    .maybeSingle();

  return { profile: data as ProfileRow | null, error };
}
