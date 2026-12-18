export const VM_SIZES = {
  Standard_B2s: { label: "Balanced", cpu: 2, ram: 4, storage: 128 },
  Standard_D2s_v5: { label: "Performance", cpu: 2, ram: 8, storage: 128 },
  Standard_D4s_v5: { label: "Power", cpu: 4, ram: 16, storage: 256 }
} as const;

export type VmSize = keyof typeof VM_SIZES;
