export type ProviderId = "azure" | "oci";
export type ProviderConnectionState = "connected" | "not_configured" | "error" | "unavailable";
export type ProviderVmStatus = "provisioning" | "running" | "stopped" | "starting" | "stopping" | "failed" | "unknown";

export type ProviderStatus = {
  id: ProviderId;
  name: string;
  available: boolean;
  connection: ProviderConnectionState;
  message: string;
  credentials: Array<{ name: string; description: string }>;
  setup: string[];
  sizes: ProviderSize[];
};

export type ProviderSize = {
  id: string;
  title: string;
  description: string;
  cpu: number;
  ram: number;
  storage: number;
};

export type CreateInstanceInput = {
  name: string;
  size: string;
  username: string;
  password: string;
};

export type CreatedInstance = {
  vmId: string;
  nicId: string;
  privateIp: string | null;
};

export interface CloudProviderAdapter {
  readonly id: ProviderId;
  readonly name: string;
  readonly sizes: ProviderSize[];
  checkConnection(): Promise<ProviderStatus>;
  getSize(id: string): ProviderSize | null;
  getResourceIds(name: string): { vmId: string; nicId: string };
  create(input: CreateInstanceInput): Promise<CreatedInstance>;
  getState(vmId: string): Promise<{ status: ProviderVmStatus; privateIp: string | null }>;
  changePower(vmId: string, action: "start" | "stop"): Promise<void>;
  delete(vmId: string, nicId?: string | null): Promise<void>;
}
