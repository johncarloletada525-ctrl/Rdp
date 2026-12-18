import {
  changeVmPower,
  checkAzureConnection,
  createWindowsVm,
  deleteVm,
  getVmResourceIds,
  getVmState,
  isAzureConfigured,
} from "@/lib/provider/azure";
import type { CloudProviderAdapter, ProviderSize, ProviderStatus } from "./types";
import { VM_SIZES, type VmSize } from "@/lib/vm-sizes";

const sizes: ProviderSize[] = Object.entries(VM_SIZES).map(([id, size]) => ({
  id,
  title: size.label,
  description: id === "Standard_B2s" ? "A great place to start"
    : id === "Standard_D2s_v5" ? "More memory for your tools"
    : "For heavier builds and multitasking",
  cpu: size.cpu,
  ram: size.ram,
  storage: size.storage
}));

export const azureProvider: CloudProviderAdapter = {
  id: "azure",
  name: "Microsoft Azure",
  sizes,
  async checkConnection(): Promise<ProviderStatus> {
    const result = await checkAzureConnection();
    return {
      id: "azure",
      name: "Microsoft Azure",
      available: true,
      connection: result.connected ? "connected" : isAzureConfigured() ? "error" : "not_configured",
      message: result.message,
      credentials: [
        { name: "AZURE_TENANT_ID", description: "Microsoft Entra tenant/directory ID." },
        { name: "AZURE_CLIENT_ID", description: "Service principal application/client ID." },
        { name: "AZURE_CLIENT_SECRET", description: "Service principal client secret value." },
        { name: "AZURE_SUBSCRIPTION_ID", description: "Azure subscription that owns the VM resources." },
        { name: "AZURE_RESOURCE_GROUP", description: "Resource group where FLIX creates virtual machines." },
        { name: "AZURE_SUBNET_ID", description: "Full resource ID of a private subnet." },
        { name: "AZURE_LOCATION", description: "Optional region; defaults to eastus." }
      ],
      setup: [
        "Create an Entra app registration and service principal.",
        "Grant it Contributor on the resource group and access to the private subnet.",
        "Add the values above to the Render service Environment page, then redeploy.",
        "Set up Azure Bastion or a trusted VPN; FLIX does not open public RDP."
      ],
      sizes
    };
  },
  getSize(id) {
    return sizes.find((size) => size.id === id) || null;
  },
  getResourceIds(name) {
    return getVmResourceIds(name);
  },
  create(input) {
    if (!Object.hasOwn(VM_SIZES, input.size)) {
      return Promise.reject(new Error("Unsupported Azure virtual machine size."));
    }
    return createWindowsVm({ ...input, size: input.size as VmSize });
  },
  getState(vmId) {
    return getVmState(vmId);
  },
  changePower(vmId, action) {
    return changeVmPower(vmId, action);
  },
  delete(vmId, nicId) {
    return deleteVm(vmId, nicId);
  }
};
