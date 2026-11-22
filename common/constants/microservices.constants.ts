export const perlModules = {
  whitelist: [
    // Undefined package name in module file
    'VMware::VILib',
    // False negative 'use Api' is in comment section of GpfsApi module
    'Api',
    // Xorux_lib is used only if $XormonNG=1
    'Xorux_lib',
  ],
} as const;

export enum FusioncomputeNetworkType {
  COMMON = 0,
  SR_IOV = 2,
  USER_MODE = 4,
}

export const FUSIONCOMPUTE_NETWORK_TYPE_LABELS: Record<number, string> = {
  [FusioncomputeNetworkType.COMMON]: 'Common',
  [FusioncomputeNetworkType.SR_IOV]: 'SR-IOV',
  [FusioncomputeNetworkType.USER_MODE]: 'User-mode',
};
