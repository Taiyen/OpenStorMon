/**
 * Parsing helpers for Junos RPC replies (xml2js shape), shared by FetchTask
 * and TestTask so the connection test reads a device exactly like the fetch does.
 */

/**
 * xml2js parses an element with attributes (e.g. <start-time junos:seconds="...">text</start-time>)
 * into { _: 'text', $: { ... } } instead of a plain string. Unwrap that case; otherwise pass through.
 * Strings are trimmed: Junos XML often wraps text in newlines (<status>\nOK\n</status>).
 */
export function extractText(value: any): any {
  if (value && typeof value === 'object' && '_' in value) {
    value = value['_'];
  }
  return typeof value === 'string' ? value.trim() : value;
}

/**
 * The `element` of an RPC reply for each Routing Engine / node. A single
 * chassis replies with rpc-reply/<element> (one entry, no reName). An SRX
 * chassis cluster or a Virtual Chassis wraps it per node/member:
 * rpc-reply/multi-routing-engine-results/multi-routing-engine-item
 * (<re-name>node0|member0</re-name>, <element>), one entry per item, in reply order.
 */
export function perReElements(data: any, element: string): { reName?: string; node: any; }[] {
  const reply = data?.['rpc-reply'];
  if (reply?.[element]?.[0]) {
    return [{ node: reply[element][0] }];
  }
  return (reply?.['multi-routing-engine-results']?.[0]?.['multi-routing-engine-item'] ?? [])
    .filter((item: any) => item?.[element]?.[0])
    .map((item: any) => ({ reName: extractText(item['re-name']?.[0]), node: item[element][0] }));
}

/**
 * Junos version from a <software-information> element, in this fallback order:
 *  1. <junos-version> (newer Junos)
 *  2. package-information[name="junos"]/comment, e.g.
 *     "JUNOS Software Release [12.1X46-D15.3]" -> "12.1X46-D15.3"
 *  3. package-information[name="JUNOS version"]/comment, last word
 *  4. version-information[component="MGD"]/release, up to the last digit
 * The first <package-information> isn't necessarily the junos package
 * (newer releases list e.g. the kernel package first), so match by name.
 */
export function parseJunosVersion(softwareInformation: any): string | undefined {
  const text = (value: any): string | undefined => {
    const result = extractText(value);
    return result == null ? undefined : String(result) || undefined;
  };

  const junosVersion = text(softwareInformation?.['junos-version']?.[0]);
  if (junosVersion) {
    return junosVersion;
  }

  const packages: any[] = softwareInformation?.['package-information'] ?? [];
  const packageComment = (name: string) =>
    text(packages.find(p => text(p?.['name']?.[0]) === name)?.['comment']?.[0]);

  const junosComment = packageComment('junos');
  if (junosComment) {
    const match = junosComment.match(/\[([^\]]+)\]/);
    if (match) {
      return match[1];
    }
  }

  const versionComment = packageComment('JUNOS version');
  if (versionComment) {
    return versionComment.split(/\s+/).pop();
  }

  const versionInfos: any[] = softwareInformation?.['version-information'] ?? [];
  const mgdRelease = text(versionInfos.find(v => text(v?.['component']?.[0]) === 'MGD')?.['release']?.[0]);
  const mgdMatch = mgdRelease?.match(/^(.*\d)/);
  if (mgdMatch) {
    return mgdMatch[1];
  }

  return undefined;
}

/**
 * Chassis serial number from a <chassis-inventory> element; falls back to the
 * Backplane, then Midplane module serial when the chassis itself has none.
 */
export function chassisSerial(chassisInventory: any): string | undefined {
  const chassis = chassisInventory?.['chassis']?.[0];
  const modules: any[] = chassis?.['chassis-module'] ?? [];
  const moduleSerial = (name: string) =>
    extractText(modules.find(m => extractText(m?.['name']?.[0]) === name)?.['serial-number']?.[0]);
  return extractText(chassis?.['serial-number']?.[0])
    ?? moduleSerial('Backplane')
    ?? moduleSerial('Midplane');
}

/**
 * The master Routing Engine from a get-route-engine-information reply.
 * Dual-RE chassis list both REs; the master one is reported, not just the
 * first listed (which can be the backup): mastership-state starting with
 * "master" wins, and a single RE without that element counts as master.
 * SRX cluster / Virtual Chassis: one route-engine-information per node/member,
 * each with its own master RE; the first node's (node0 / member0) is used.
 * `count` is the number of REs in the reply.
 */
export function masterRouteEngine(data: any): { re?: any; reName?: string; count: number; } {
  const routeEngines = perReElements(data, 'route-engine-information').flatMap(({ reName, node }) =>
    (node['route-engine'] ?? []).map((re: any) => ({ reName, re })));
  const isMaster = (re: any) =>
    String(extractText(re?.['mastership-state']?.[0]) ?? 'master').toLowerCase().startsWith('master');
  const selected = routeEngines.find(({ re }) => isMaster(re)) ?? routeEngines[0];
  return { re: selected?.re, reName: selected?.reName, count: routeEngines.length };
}

/**
 * Real front-panel ports only, by Junos naming (type-fpc/pic/port), e.g.
 * ge-0/0/0, xe-1/2/3, et-0/0/48. Aggregates (ae, reth), irb/vlan and
 * internal/virtual interfaces don't match.
 */
export function isPhysicalPortName(ifaceName: string): boolean {
  return /^(ge|xe|et|fe|mge|xle|fte)-\d+\/\d+\/\d+$/.test(ifaceName);
}
