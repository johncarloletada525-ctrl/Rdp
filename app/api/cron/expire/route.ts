import { deleteVm } from "@/lib/provider/azure";
import { isAzureConfigured } from "@/lib/provider/azure";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { CloudSession } from "@/lib/session-types";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }
  if (!isAzureConfigured()) return Response.json({ error: "Azure is not configured." }, { status: 503 });
  const admin = createSupabaseAdminClient();
  const now = new Date().toISOString();
  const [{ data: expired, error: expiredError }, { data: deleting, error: deletingError }] = await Promise.all([
    admin.from("cloud_sessions").select("*").lt("expires_at", now).not("status", "in", '("expired","deleted")').limit(50),
    admin.from("cloud_sessions").select("*").eq("status", "deleting").limit(50)
  ]);
  if (expiredError || deletingError) return Response.json({ error: "Unable to load expired sessions." }, { status: 500 });
  const data = [...(expired || []), ...(deleting || []).filter((item) => !(expired || []).some((expiredItem) => expiredItem.id === item.id))];

  const results = await Promise.all((data as CloudSession[]).map(async (session) => {
    try {
      await deleteVm(session.provider_vm_id, session.provider_nic_id);
      const status = session.status === "deleting" ? "deleted" : "expired";
      const { error: updateError } = await admin.from("cloud_sessions").update({ status }).eq("id", session.id);
      return { id: session.id, expired: !updateError };
    } catch {
      return { id: session.id, expired: false };
    }
  }));
  return Response.json({ processed: results.length, expired: results.filter((item) => item.expired).length });
}
