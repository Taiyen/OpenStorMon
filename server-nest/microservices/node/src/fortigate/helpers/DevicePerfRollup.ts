import type { ArchitectureNode } from './ObjectHierarchyHelper';
import { HW_TYPE_SWITCH, ObjectHierarchyHelper } from './ObjectHierarchyHelper';
import type { PerformanceLayer } from '../processors/BaseProcessor';

/** LAN fleet Data/Packet metrics rolled up from ports to device (Cisco / FortiSwitch). */
export const LAN_DEVICE_ROLLUP_METRICS = [
  'bits_data_in',
  'bits_data_out',
  'data_in',
  'data_out',
  'unicast_pkts_in',
  'unicast_pkts_out',
  'error_in',
  'error_out',
  'discards_in',
  'discards_out',
] as const;

/** FortiGate device rollup — no discard counters on interface/select. */
export const FORTIGATE_DEVICE_ROLLUP_METRICS = [
  'bits_data_in',
  'bits_data_out',
  'data_in',
  'data_out',
  'unicast_pkts_in',
  'unicast_pkts_out',
  'error_in',
  'error_out',
] as const;

/** Sum FortiGate physical interface rates onto the FortiGate device item. */
export function rollupFortigatePhysicalToDevice(
  perf: PerformanceLayer,
  hostcfgId: string,
  timestamp: number,
): void {
  const deviceId = ObjectHierarchyHelper.deviceItemId(hostcfgId);
  const physical = perf.physical;
  if (!physical) return;
  rollupItemsToDevice(
    perf,
    'physical',
    'device',
    deviceId,
    Object.keys(physical),
    timestamp,
    FORTIGATE_DEVICE_ROLLUP_METRICS,
  );
}

/** Sum FortiSwitch port rates onto each managed-switch device item. */
export function rollupFortiswitchPortsToDevice(
  perf: PerformanceLayer,
  arch: ArchitectureNode[],
  timestamp: number,
): void {
  const portsBySwitch = new Map<string, string[]>();
  for (const node of arch) {
    if (node.hw_type !== HW_TYPE_SWITCH || node.subsystem !== 'physical') continue;
    const switchId = node.parents[node.parents.length - 1];
    if (!switchId) continue;
    const list = portsBySwitch.get(switchId) ?? [];
    list.push(node.item_id);
    portsBySwitch.set(switchId, list);
  }
  for (const [switchId, portIds] of portsBySwitch) {
    rollupItemsToDevice(
      perf,
      'physical',
      'device',
      switchId,
      portIds,
      timestamp,
      LAN_DEVICE_ROLLUP_METRICS,
    );
  }
}

function rollupItemsToDevice(
  perf: PerformanceLayer,
  sourceSubsystem: string,
  targetSubsystem: string,
  deviceItemId: string,
  sourceItemIds: string[],
  timestamp: number,
  metrics: readonly string[],
): void {
  const tsKey = String(timestamp);
  const summed: Record<string, number> = {};

  for (const itemId of sourceItemIds) {
    const row = perf[sourceSubsystem]?.[itemId]?.[tsKey];
    if (!row) continue;
    for (const metric of metrics) {
      const value = row[metric];
      if (value == null || Number.isNaN(value)) continue;
      summed[metric] = (summed[metric] ?? 0) + value;
    }
  }

  if (Object.keys(summed).length === 0) return;

  if (!perf[targetSubsystem]) perf[targetSubsystem] = {};
  if (!perf[targetSubsystem][deviceItemId]) perf[targetSubsystem][deviceItemId] = {};
  perf[targetSubsystem][deviceItemId][tsKey] = {
    ...(perf[targetSubsystem][deviceItemId][tsKey] ?? {}),
    ...summed,
  };
}
