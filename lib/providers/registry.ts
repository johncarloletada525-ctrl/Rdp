import { azureProvider } from "./azure";
import type { CloudProviderAdapter, ProviderId, ProviderStatus } from "./types";

const providers: Partial<Record<ProviderId, CloudProviderAdapter>> = {
  azure: azureProvider
};

export function getCloudProvider(id: string): CloudProviderAdapter | null {
  return Object.hasOwn(providers, id) ? providers[id as ProviderId] || null : null;
}

export async function listProviderStatuses(): Promise<ProviderStatus[]> {
  const azure = await azureProvider.checkConnection();
  return [
    azure,
    {
      id: "oci",
      name: "Oracle Cloud Infrastructure",
      available: false,
      connection: "unavailable",
      message: "OCI provisioning is not enabled. Current account signup requirements could not be verified, so FLIX will not request OCI credentials or claim a connection.",
      credentials: [],
      sizes: [],
      setup: [
        "OCI integration is pending verification of current account signup and billing requirements.",
        "No OCI resources are created and no OCI connection can be reported yet."
      ]
    }
  ];
}
