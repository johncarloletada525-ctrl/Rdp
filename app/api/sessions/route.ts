import { randomUUID } from "node:crypto";
import { getAuthenticatedUser, errorResponse } from "@/lib/api-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { checkAzureConnection, createWindowsVm, deleteVm, getVmResourceIds, getVmState } from "@/lib/provider/azure";
import { VM_SIZES, type VmSize } from "@/lib/vm-sizes";
import type { CloudSession } from "@/lib/session-types";

export const runtime = "nodejs";

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return errorResponse("Sign in to view your environments.", 401);

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("cloud_sessions").select("*").eq("user_id", user.id)
    .not("status", "eq", "deleted").order("created_at", { ascending: false });
  if (error) return errorResponse("Unable to load your environments.", 500);

  const sessions = (data || []) as CloudSession[];
  const provider = await checkAzureConnection();
  if (!provider.connected) {
    return Response.json({
      sessions: sessions.map((session) => ({ ...toSessionView(session), status: "unknown" })),
      providerConfigured: false,
      providerMessage: provider.message
    });
  }

  const refreshed = await Promise.all(sessions.map(async (session) => {
    if (["expired", "deleted", "deleting", "failed"].includes(session.status)) {
      return toSessionView(session);
    }
    if (new Date(session.expires_at).getTime() <= Date.now()) {
      try {
        await deleteVm(session.provider_vm_id);
        const { error: updateError } = await admin.from("cloud_sessions").update({ status: "deleting" })
          .eq("id", session.id).eq("user_id", user.id);
        return { ...toSessionView(session), status: updateError ? "unknown" as const : "deleting" as const };
      } catch {
        return { ...toSessionView(session), status: "unknown" as const };
      }
    }
    try {
      const providerState = await getVmState(session.provider_vm_id);
      const { error: updateError } = await admin.from("cloud_sessions").update({
        status: providerState.status,
        private_ip: providerState.privateIp
      }).eq("id", session.id).eq("user_id", user.id);
      if (updateError) return { ...toSessionView(session), status: "unknown" as const };
      return { ...toSessionView(session), status: providerState.status, private_ip: providerState.privateIp };
    } catch {
      return { ...toSessionView(session), status: "unknown" as const };
    }
  }));
  return Response.json({ sessions: refreshed, providerConfigured: true, providerMessage: provider.message });
}

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return errorResponse("Sign in to create an environment.", 401);
  const provider = await checkAzureConnection();
  if (!provider.connected) return errorResponse(provider.message, 503);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse("Request body must be valid JSON.", 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return errorResponse("Request body must be a JSON object.", 400);
  }
  const input = body as { name?: unknown; size?: unknown; durationHours?: unknown; username?: unknown; password?: unknown };
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const size = input.size as VmSize;
  const durationHours = Number(input.durationHours);
  const username = typeof input.username === "string" ? input.username.trim() : "";
  const password = typeof input.password === "string" ? input.password : "";
  if (name.length < 2 || name.length > 40) return errorResponse("Environment name must be 2–40 characters.", 400);
  if (!Object.hasOwn(VM_SIZES, size)) return errorResponse("Choose a supported environment size.", 400);
  if (![1, 2, 4, 8].includes(durationHours)) return errorResponse("Choose an expiration between 1 and 8 hours.", 400);
  if (!/^[a-zA-Z][a-zA-Z0-9]{2,19}$/.test(username)) return errorResponse("Windows username must be 3–20 letters or numbers and start with a letter.", 400);
  if (password.length < 12 || password.length > 123 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password) || !/[^a-zA-Z0-9]/.test(password)) {
    return errorResponse("Use a 12–123 character Windows password with upper/lowercase letters, a number, and a symbol.", 400);
  }

  const vmName = `flix${user.id.replaceAll("-", "").slice(0, 8)}${randomUUID().replaceAll("-", "").slice(0, 8)}`;
  const admin = createSupabaseAdminClient();
  const specs = VM_SIZES[size];
  const expiresAt = new Date(Date.now() + durationHours * 60 * 60 * 1000).toISOString();
  const resourceIds = getVmResourceIds(vmName);
  const { data, error } = await admin.rpc("create_cloud_session", {
    p_user_id: user.id,
    p_name: name,
    p_vm_size: size,
    p_provider_vm_id: resourceIds.vmId,
    p_provider_nic_id: resourceIds.nicId,
    p_cpu_cores: specs.cpu,
    p_ram_gb: specs.ram,
    p_storage_gb: specs.storage,
    p_expires_at: expiresAt
  });
  if (error) {
    if (error.message === "active_session_limit") {
      return errorResponse("You can have one active environment at a time. Delete or wait for your current environment to expire.", 409);
    }
    return errorResponse("Unable to create an environment record.", 500);
  }
  if (!data) return errorResponse("Unable to create an environment record.", 500);

  let created: Awaited<ReturnType<typeof createWindowsVm>>;
  try {
    created = await createWindowsVm({ name: vmName, size, username, password });
  } catch (error) {
    const { error: updateError } = await admin.from("cloud_sessions").update({ status: "failed" }).eq("id", data.id);
    if (updateError) console.error("Could not record an Azure VM provisioning failure.");
    const detail = error instanceof Error ? error.message : "Unknown Azure provisioning error.";
    return errorResponse(`Azure could not provision this VM: ${detail}`, 502);
  }
  const { error: updateError } = await admin.from("cloud_sessions").update({
    provider_vm_id: created.vmId,
    provider_nic_id: created.nicId,
    private_ip: created.privateIp
  }).eq("id", data.id);
  if (updateError) {
    console.error("Azure accepted a VM request but its session metadata could not be updated.");
    return errorResponse("Azure accepted the VM request, but its status could not be updated. Contact your administrator.", 500);
  }

  const session = { ...data, provider_vm_id: created.vmId, provider_nic_id: created.nicId, private_ip: created.privateIp } as CloudSession;
  return Response.json({ session: toSessionView(session) }, { status: 201 });
}

function toSessionView(session: CloudSession) {
  return {
    id: session.id,
    name: session.name,
    vm_size: session.vm_size,
    status: session.status,
    private_ip: session.private_ip,
    cpu_cores: session.cpu_cores,
    ram_gb: session.ram_gb,
    storage_gb: session.storage_gb,
    expires_at: session.expires_at,
    created_at: session.created_at
  };
}
