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
