const ARM = "https://management.azure.com";
const COMPUTE_API = "2023-09-01";
const NETWORK_API = "2023-09-01";

import { VM_SIZES, type VmSize } from "@/lib/vm-sizes";
export { VM_SIZES } from "@/lib/vm-sizes";
export type { VmSize } from "@/lib/vm-sizes";
export type AzureState = "provisioning" | "running" | "stopped" | "starting" | "stopping" | "failed" | "unknown";

class AzureApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

type AzureConfig = {
  tenant: string;
  client: string;
  secret: string;
  subscription: string;
  resourceGroup: string;
  subnetId: string;
  location: string;
};

export type CreatedVm = {
  vmId: string;
  nicId: string;
  privateIp: string | null;
};

function config(): AzureConfig {
  const required = {
    tenant: process.env.AZURE_TENANT_ID,
    client: process.env.AZURE_CLIENT_ID,
    secret: process.env.AZURE_CLIENT_SECRET,
    subscription: process.env.AZURE_SUBSCRIPTION_ID,
    resourceGroup: process.env.AZURE_RESOURCE_GROUP,
    subnetId: process.env.AZURE_SUBNET_ID
  };
  const { tenant, client, secret, subscription, resourceGroup, subnetId } = required;
  if (!tenant || !client || !secret || !subscription || !resourceGroup || !subnetId) {
    throw new Error("Azure is not configured. Add the Azure service principal and private subnet settings.");
  }
  return {
    tenant,
    client,
    secret,
    subscription,
    resourceGroup,
    subnetId,
    location: process.env.AZURE_LOCATION || "eastus"
  };
}

export function isAzureConfigured() {
  return [
    "AZURE_TENANT_ID",
    "AZURE_CLIENT_ID",
    "AZURE_CLIENT_SECRET",
    "AZURE_SUBSCRIPTION_ID",
    "AZURE_RESOURCE_GROUP",
    "AZURE_SUBNET_ID"
  ].every((key) => Boolean(process.env[key]));
}

async function getAccessToken(c: AzureConfig) {
  const response = await fetch(`https://login.microsoftonline.com/${c.tenant}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: c.client,
      client_secret: c.secret,
      scope: "https://management.azure.com/.default",
      grant_type: "client_credentials"
    }),
    cache: "no-store"
  });
  if (!response.ok) throw new Error("Azure authentication failed. Check the service principal settings.");
  const result = (await response.json()) as { access_token?: string };
  if (!result.access_token) throw new Error("Azure did not return an access token.");
  return result.access_token;
}

async function arm<T>(
  token: string,
  path: string,
  init: RequestInit = {},
  apiVersion = COMPUTE_API
): Promise<{ data: T; response: Response }> {
  const response = await fetch(`${ARM}${path}${path.includes("?") ? "&" : "?"}api-version=${apiVersion}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      ...init.headers
    },
    cache: "no-store"
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message = body?.error?.message;
    throw new AzureApiError(typeof message === "string" ? message : `Azure request failed (${response.status}).`, response.status);
  }
  const text = await response.text();
  return { data: (text ? JSON.parse(text) : {}) as T, response };
}

function resourcePath(c: AzureConfig, resource: string, name: string) {
  return `/subscriptions/${c.subscription}/resourceGroups/${encodeURIComponent(c.resourceGroup)}/providers/${resource}/${encodeURIComponent(name)}`;
}

export function getVmResourceIds(name: string) {
  const c = config();
  const vmPath = resourcePath(c, "Microsoft.Compute/virtualMachines", name);
  const nicPath = resourcePath(c, "Microsoft.Network/networkInterfaces", `${name}-nic`);
  return { vmId: `${ARM}${vmPath}`, nicId: `${ARM}${nicPath}` };
}

export async function createWindowsVm(input: {
  name: string;
  size: VmSize;
  username: string;
  password: string;
}): Promise<CreatedVm> {
  const c = config();
  const token = await getAccessToken(c);
  const nicName = `${input.name}-nic`;
  const nicPath = resourcePath(c, "Microsoft.Network/networkInterfaces", nicName);
  const vmPath = resourcePath(c, "Microsoft.Compute/virtualMachines", input.name);

  const { data: nic } = await arm<{ id?: string; properties?: { ipConfigurations?: Array<{ properties?: { privateIPAddress?: string } }> } }>(
    token,
    nicPath,
    {
      method: "PUT",
      body: JSON.stringify({
        location: c.location,
        properties: {
          ipConfigurations: [{
            name: "primary",
            properties: {
              privateIPAllocationMethod: "Dynamic",
              subnet: { id: c.subnetId }
            }
          }]
        }
      })
    },
    NETWORK_API
  );
  const nicId = nic.id || `${ARM}${nicPath}`;

  try {
    const { data: vm } = await arm<{ id?: string }>(token, vmPath, {
      method: "PUT",
      body: JSON.stringify({
        location: c.location,
        properties: {
          hardwareProfile: { vmSize: input.size },
          osProfile: {
            computerName: input.name.slice(0, 15),
            adminUsername: input.username,
            adminPassword: input.password,
            windowsConfiguration: { enableAutomaticUpdates: true, provisionVMAgent: true }
          },
          storageProfile: {
            imageReference: {
              publisher: "MicrosoftWindowsServer",
              offer: "WindowsServer",
              sku: "2022-datacenter-azure-edition",
              version: "latest"
            },
            osDisk: {
              createOption: "FromImage",
              diskSizeGB: VM_SIZES[input.size].storage,
              managedDisk: { storageAccountType: "StandardSSD_LRS" }
            }
          },
          networkProfile: { networkInterfaces: [{ id: nicId, properties: { primary: true } }] }
        }
      })
    });
    return { vmId: vm.id || `${ARM}${vmPath}`, nicId, privateIp: nic.properties?.ipConfigurations?.[0]?.properties?.privateIPAddress || null };
  } catch (error) {
    try {
      await arm(token, nicPath, { method: "DELETE" }, NETWORK_API);
    } catch {
      console.error("Could not clean up an Azure network interface after VM provisioning failed.");
    }
    throw error;
  }
}

export async function getVmState(vmId: string): Promise<{ status: AzureState; privateIp: string | null }> {
  const c = config();
  const token = await getAccessToken(c);
  const vmName = decodeURIComponent(vmId.split("/").pop() || "");
  const vmPath = resourcePath(c, "Microsoft.Compute/virtualMachines", vmName);
  const [instanceView, vm] = await Promise.all([
    arm<{ statuses?: Array<{ code?: string }> }>(token, `${vmPath}/instanceView`),
    arm<{ properties?: { networkProfile?: { networkInterfaces?: Array<{ id?: string }> } } }>(token, vmPath)
  ]);
  const stateCode = instanceView.data.statuses?.find((status) => status.code?.startsWith("PowerState/"))?.code?.split("/")[1];
  const provisionCode = instanceView.data.statuses?.find((status) => status.code?.startsWith("ProvisioningState/"))?.code?.split("/")[1];
  const status: AzureState = stateCode === "running" ? "running"
    : stateCode === "stopped" || stateCode === "deallocated" ? "stopped"
    : stateCode === "starting" ? "starting"
    : stateCode === "stopping" || stateCode === "deallocating" ? "stopping"
    : provisionCode === "Failed" ? "failed"
    : "provisioning";
  const nicId = vm.data.properties?.networkProfile?.networkInterfaces?.[0]?.id;
  let privateIp: string | null = null;
  if (nicId) {
    const nicPath = `${nicId.replace(ARM, "")}`;
    const { data: nic } = await arm<{ properties?: { ipConfigurations?: Array<{ properties?: { privateIPAddress?: string } }> } }>(
      token,
      nicPath,
      {},
      NETWORK_API
    );
    privateIp = nic.properties?.ipConfigurations?.[0]?.properties?.privateIPAddress || null;
  }
  return { status, privateIp };
}

export async function changeVmPower(vmId: string, action: "start" | "stop") {
  const c = config();
  const token = await getAccessToken(c);
  const vmName = decodeURIComponent(vmId.split("/").pop() || "");
  const vmPath = resourcePath(c, "Microsoft.Compute/virtualMachines", vmName);
  const endpoint = action === "start" ? "start" : "deallocate";
  await arm(token, `${vmPath}/${endpoint}`, { method: "POST" });
}

export async function deleteVm(vmId: string, nicId?: string | null) {
  const c = config();
  const token = await getAccessToken(c);
  const vmName = decodeURIComponent(vmId.split("/").pop() || "");
  const vmPath = resourcePath(c, "Microsoft.Compute/virtualMachines", vmName);
  try {
    await arm(token, vmPath, { method: "DELETE" });
  } catch (error) {
    if (!(error instanceof AzureApiError) || error.status !== 404) throw error;
  }
  if (nicId) {
    const nicPath = nicId.replace(ARM, "");
    try {
      await arm(token, nicPath, { method: "DELETE" }, NETWORK_API);
    } catch (error) {
      if (!(error instanceof AzureApiError) || error.status !== 404) throw error;
    }
  }
}
