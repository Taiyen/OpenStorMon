import type { ServiceLogger } from '../ts-modules/ServiceLogger';
import type { F5ApiHandler } from './F5ApiHandler';
import { DEBUG_REQUESTS, elapsed, formatDuration } from './helpers/DebugLog';

/**
 * Debug probes (debug=2): read-only iControl REST data the collector does not use yet.
 * Each response is only written to the log (URL, result and the raw body) so that new
 * parsers or features can be built from customer logs. Nothing is stored. Only GET; a
 * resource the device does not have (e.g. hardware sensors on Virtual Edition) is logged
 * and skipped. All HA members (`cm/device`) and the raw CPU / interface / trunk stats
 * are already in the regular collection log at debug=2.
 */
const PROBES: Array<{ name: string; path: string }> = [
  { name: 'hardware (sensors, chassis, serial number)', path: '/mgmt/tm/sys/hardware' },
  { name: 'HA device groups', path: '/mgmt/tm/cm/device-group' },
  { name: 'HA traffic groups', path: '/mgmt/tm/cm/traffic-group/stats' },
  { name: 'failover status', path: '/mgmt/tm/sys/failover' },
  { name: 'license', path: '/mgmt/tm/sys/license' },
  { name: 'SSL certificates', path: '/mgmt/tm/sys/file/ssl-cert' },
  { name: 'provisioned modules', path: '/mgmt/tm/sys/provision' },
];

/** Runs the probes and returns the run-log summary line. */
export async function runF5Probes(api: F5ApiHandler, logger: ServiceLogger): Promise<string> {
  const started = Date.now();
  logger.debug(`F5 probes: ${PROBES.length} read-only requests for data the collector does not use yet`, DEBUG_REQUESTS);
  let failed = 0;
  // The handler's request limiter keeps the BIG-IP load the same as the regular collection.
  await Promise.all(PROBES.map(async probe => {
    try {
      const result = await api.probe(probe.path);
      if (!result.ok) failed++;
      const items = (result.payload as { items?: unknown[]; entries?: object } | undefined);
      const count = Array.isArray(items?.items) ? `, ${items.items.length} items`
        : items?.entries ? `, ${Object.keys(items.entries).length} entries` : '';
      logger.debug(`F5 probe ${probe.name}: ${result.ok ? `ok${count}` : `failed (HTTP ${result.statusCode ?? 'no response'})`}`, DEBUG_REQUESTS);
    } catch (error) {
      failed++;
      logger.debug(`F5 probe ${probe.name}: failed – ${error instanceof Error ? error.message : String(error)}`, DEBUG_REQUESTS);
    }
  }));
  return `Probes: ${PROBES.length} requests – ${PROBES.length - failed} ok, ${failed} failed (${formatDuration(elapsed(started))})`;
}
