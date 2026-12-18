import type { VmSize } from "@/lib/vm-sizes";

export type SessionStatus =
  | "provisioning"
  | "running"
  | "stopped"
  | "starting"
  | "stopping"
  | "deleting"
  | "deleted"
  | "expired"
  | "failed"
  | "unknown";

export type CloudSession = {
  id: string;
  user_id: string;
  name: string;
  vm_size: VmSize;
  status: SessionStatus;
  provider_vm_id: string;
  provider_nic_id: string;
  private_ip: string | null;
  cpu_cores: number;
  ram_gb: number;
  storage_gb: number;
  expires_at: string;
  created_at: string;
};

export type SessionView = Omit<CloudSession, "user_id" | "provider_vm_id" | "provider_nic_id">;
