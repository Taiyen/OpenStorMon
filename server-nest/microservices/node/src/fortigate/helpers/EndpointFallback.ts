/**
 * FortiOS monitor endpoints that expose the same data on `/select` and base
 * paths depending on firmware version. NG tries variants in order and caches
 * the working path per operation id in saved-data between fetch cycles.
 */
export const ENDPOINT_FALLBACK_PATHS: Readonly<Record<string, readonly string[]>> = {
  interfaceSelect: [
    '/api/v2/monitor/system/interface/select?vdom=*&include_vlan=true&include_aggregate=true',
    '/api/v2/monitor/system/interface?vdom=*&include_vlan=true&include_aggregate=true',
  ],
  licenseStatus: [
    '/api/v2/monitor/license/status/select',
    '/api/v2/monitor/license/status',
  ],
  haStatistics: [
    '/api/v2/monitor/system/ha-statistics',
    '/api/v2/monitor/system/ha-statistics/select',
  ],
  haPeer: [
    '/api/v2/monitor/system/ha-peer',
    '/api/v2/monitor/system/ha-peer/select',
  ],
  haChecksums: [
    '/api/v2/monitor/system/ha-checksums?scope=global',
    '/api/v2/monitor/system/ha-checksums/select?scope=global',
  ],
  sensorInfo: [
    '/api/v2/monitor/system/sensor-info?vdom=root',
    '/api/v2/monitor/system/sensor-info/select?vdom=root',
    '/api/v2/monitor/system/sensor-info',
  ],
  managedSwitchPortStats: [
    '/api/v2/monitor/switch-controller/managed-switch/port-stats?vdom=*&start=0&count=1000',
    '/api/v2/monitor/switch-controller/managed-switch/port-stats?start=0&count=1000',
    '/api/v2/monitor/switch-controller/managed-switch/port-stats',
  ],
  managedSwitchHealth: [
    '/api/v2/monitor/switch-controller/managed-switch/health?vdom=*',
    '/api/v2/monitor/switch-controller/managed-switch/health',
  ],
  // Inventory: cross-VDOM light status first. `vdom=*` is required to see switches
  // managed in a non-management VDOM (a bare call returns an empty 200 there). Bare
  // variants and the legacy heavy URL (inline counters on older FW) follow and are
  // tried when a variant errors.
  managedSwitches: [
    '/api/v2/monitor/switch-controller/managed-switch/status?vdom=*&start=0&count=1000',
    '/api/v2/monitor/switch-controller/managed-switch/status?start=0&count=1000',
    '/api/v2/monitor/switch-controller/managed-switch/status?count=1000',
    '/api/v2/monitor/switch-controller/managed-switch/status?vdom=*&start=0&poe=true&port_stats=true&transceiver=true&count=1000',
  ],
};

/** Operations where a cached working path is only trusted if it is cross-VDOM
 *  (`vdom=*`). A bare managed-switch path resolves to the management VDOM only,
 *  so a device with switches in another VDOM would have cached the bare path
 *  from a prior build and keep getting an empty HTTP 200 (the cached path is
 *  tried first and short-circuits the fallback). Ignoring a non-`vdom=*` cached
 *  path forces the `vdom=*` variant to be re-probed first, so such devices
 *  self-heal without clearing saved-data; devices that genuinely resolve to a
 *  `vdom=*` path (light or heavy) keep their cache. */
const REQUIRE_VDOM_WILDCARD_CACHE = new Set<string>(['managedSwitches']);

export function pathsForOperation(
  operationId: string,
  defaultUrl: string,
  cachedPath?: string,
): string[] {
  const variants = ENDPOINT_FALLBACK_PATHS[operationId];
  if (!variants || variants.length === 0) return [defaultUrl];
  const cacheDistrusted =
    REQUIRE_VDOM_WILDCARD_CACHE.has(operationId) && !!cachedPath && !cachedPath.includes('vdom=*');
  const usableCache = cacheDistrusted ? undefined : cachedPath;
  const ordered = usableCache && variants.includes(usableCache)
    ? [usableCache, ...variants.filter(p => p !== usableCache)]
    : [...variants];
  if (!ordered.includes(defaultUrl)) {
    ordered.unshift(defaultUrl);
  }
  return [...new Set(ordered)];
}
