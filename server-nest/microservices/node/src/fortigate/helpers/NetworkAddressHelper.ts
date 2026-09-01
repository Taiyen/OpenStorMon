import { UtilityFunctions } from '../../ts-modules/UtilityFunctions';

/** FortiOS interface addresses are often host/mask (e.g. 10.0.0.1/24). */
export function fortigateHostIp(value: string | null | undefined): string | undefined {
  const raw = String(value ?? '').trim();
  if (!raw) return undefined;
  const host = raw.split('/')[0]?.trim();
  if (!host || host === '0.0.0.0') return undefined;
  return host;
}

/** Validated, de-duplicated IPs as a comma-separated string. */
export function joinValidIps(values: Array<string | null | undefined>): string {
  return UtilityFunctions.collectValidIPs(values.map(v => fortigateHostIp(v))).join(', ');
}

/** Validated, de-duplicated MACs as a comma-separated string. */
export function joinValidMacs(values: Array<string | null | undefined>): string {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const mac = UtilityFunctions.normalizeMAC(value);
    if (mac && !seen.has(mac)) {
      seen.add(mac);
      result.push(mac);
    }
  }
  return result.join(', ');
}

/** Valid host IPs extracted from a FortiOS interface address field. */
export function validIpsFromInterface(value: string | null | undefined): string[] {
  const host = fortigateHostIp(value);
  return host ? UtilityFunctions.collectValidIPs([host]) : [];
}
