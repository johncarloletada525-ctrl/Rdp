import { getAuthenticatedUser, errorResponse } from "@/lib/api-auth";
import { changeVmPower, deleteVm } from "@/lib/provider/azure";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { CloudSession } from "@/lib/session-types";

export const runtime = "nodejs";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getAuthenticatedUser();
  if (!user) return errorResponse("Sign in to manage environments.", 401);
  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse("Request body must be valid JSON.", 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return errorResponse("Request body must be a JSON object.", 400);
  const action = (body as { action?: unknown }).action;
  if (!["start", "stop", "delete"].includes(String(action))) return errorResponse("Unsupported environment action.", 400);

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("cloud_sessions").select("*").eq("id", id).eq("user_id", user.id).single();
  if (error || !data) return errorResponse("Environment not found.", 404);
  const session = data as CloudSession;
  if (session.status === "expired" || session.status === "deleted") return errorResponse("This environment has expired.", 410);
  if (new Date(session.expires_at).getTime() <= Date.now() && action !== "delete") {
    return errorResponse("This environment has expired and cannot be started or stopped.", 410);
  }

  try {
    if (action === "start") {
      if (session.status !== "stopped") return errorResponse("Only stopped environments can be started.", 409);
      await changeVmPower(session.provider_vm_id, "start");
      const { error: updateError } = await admin.from("cloud_sessions").update({ status: "starting" }).eq("id", id).eq("user_id", user.id);
      if (updateError) return errorResponse("Azure accepted the start request, but the session status could not be updated.", 500);
    } else if (action === "stop") {
      if (session.status !== "running") return errorResponse("Only running environments can be stopped.", 409);
      await changeVmPower(session.provider_vm_id, "stop");
      const { error: updateError } = await admin.from("cloud_sessions").update({ status: "stopping" }).eq("id", id).eq("user_id", user.id);
      if (updateError) return errorResponse("Azure accepted the stop request, but the session status could not be updated.", 500);
    } else {
      await deleteVm(session.provider_vm_id);
      const { error: updateError } = await admin.from("cloud_sessions").update({ status: "deleting" }).eq("id", id).eq("user_id", user.id);
      if (updateError) return errorResponse("Azure accepted the delete request, but the session status could not be updated.", 500);
    }
  } catch {
    return errorResponse("Azure could not complete that action. Refresh the environment status and try again.", 502);
  }

  return Response.json({ ok: true });
}
