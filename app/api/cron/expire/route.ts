import { getCloudProvider } from "@/lib/providers/registry";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { CloudSession } from "@/lib/session-types";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }
  const admin = createSupabaseAdminClient();
  const now = new Date().toISOString();
  const [{ data: expired, error: expiredError }, { data: deleting, error: deletingError }] = await Promise.all([
    admin.from("cloud_sessions").select("*").lt("expires_at", now).not("status", "in", '("expired","deleted")').limit(50),
    admin.from("cloud_sessions").select("*").eq("status", "deleting").limit(50)
  ]);
  if (expiredError || deletingError) return Response.json({ error: "Unable to load expired sessions." }, { status: 500 });
  const data = [...(expired || []), ...(deleting || []).filter((item) => !(expired || []).some((expiredItem) => expiredItem.id === item.id))];

  const providerConnectivity = new Map<string, Promise<boolean>>();
  const results = await Promise.all((data as CloudSession[]).map(async (session) => {
    try {
      const provider = getCloudProvider(session.provider_id);
      if (!provider) return { id: session.id, expired: false };
      let connected = providerConnectivity.get(session.provider_id);
      if (!connected) {
        connected = provider.checkConnection().then((status) => status.connection === "connected");
        providerConnectivity.set(session.provider_id, connected);
      }
      if (!(await connected)) return { id: session.id, expired: false };
      await provider.delete(session.provider_vm_id, session.provider_nic_id);
      const status = session.status === "deleting" ? "deleted" : "expired";
      const { error: updateError } = await admin.from("cloud_sessions").update({ status }).eq("id", session.id);
      return { id: session.id, expired: !updateError };
    } catch {
      return { id: session.id, expired: false };
    }
  }));
  return Response.json({ processed: results.length, expired: results.filter((item) => item.expired).length });
}
