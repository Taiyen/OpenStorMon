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
    '/api/v2/monitor/switch-controller/managed-switch/port-stats?start=0&count=1000',
    '/api/v2/monitor/switch-controller/managed-switch/port-stats',
  ],
  // Inventory: light status first (same inventory, no wasted FG work; `port_stats`
  // is empty on 7.4+). The heavy legacy URL (vdom=* + port_stats=true) stays last
  // for older FW that carries inline counters.
  managedSwitches: [
    '/api/v2/monitor/switch-controller/managed-switch/status?start=0&count=1000',
    '/api/v2/monitor/switch-controller/managed-switch/status?count=1000',
    '/api/v2/monitor/switch-controller/managed-switch/status?vdom=*&start=0&poe=true&port_stats=true&transceiver=true&count=1000',
  ],
};

/** Operations whose cached path must be ignored when it points at a known-heavy
 *  variant, so a light-first reorder applies after upgrade without clearing
 *  saved-data. Keyed by operation id -> substring that marks the heavy path. */
const IGNORE_CACHED_PATH_MARKER: Readonly<Record<string, string>> = {
  managedSwitches: 'port_stats=true',
};

export function pathsForOperation(
  operationId: string,
  defaultUrl: string,
  cachedPath?: string,
): string[] {
  const variants = ENDPOINT_FALLBACK_PATHS[operationId];
  if (!variants || variants.length === 0) return [defaultUrl];
  const heavyMarker = IGNORE_CACHED_PATH_MARKER[operationId];
  const usableCache =
    cachedPath && heavyMarker && cachedPath.includes(heavyMarker) ? undefined : cachedPath;
  const ordered = usableCache && variants.includes(usableCache)
    ? [usableCache, ...variants.filter(p => p !== usableCache)]
    : [...variants];
  if (!ordered.includes(defaultUrl)) {
    ordered.unshift(defaultUrl);
  }
  return [...new Set(ordered)];
}
