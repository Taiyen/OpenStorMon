import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import {
  BaseProcessor,
  type ArchitectureNode,
  type ConfigurationLayer,
  type HealthSubState,
  type PerformanceLayer,
  type ProcessorHealthOutput,
} from './BaseProcessor';
import type { FortigateFetchedData, FortigateSensor } from '../Types';

/**
 * Per-sensor processor for `system/sensor-info`. One ObjectItem per sensor
 * (temperature / fan / voltage). Each sensor's value lands in a
 * type-specific column (`temperature` / `fan_speed` / `voltage`); other
 * columns stay null. Alarm state is surfaced via health status only.
 *
 * FortiGate-VM returns an empty sensor list -- procesor then emits no items.
 * For physical appliances every sensor surfaces independently so the UI can
 * draw per-sensor graphs (FourGraphBox per JSON spec).
 */
export class SensorProcessor extends BaseProcessor {
  static readonly SUBSYSTEM = 'sensor';

  override generateArchitecture(data: FortigateFetchedData): ArchitectureNode[] {
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    const out: ArchitectureNode[] = [];
    for (const s of data.sensors || []) {
      const node = this.buildNode(s, deviceId);
      if (node) out.push(node);
    }
    return out;
  }

  override generateConfiguration(data: FortigateFetchedData): ConfigurationLayer {
    const out: ConfigurationLayer = {};
    for (const s of data.sensors || []) {
      const itemId = this.itemIdFor(s);
      if (!itemId) continue;
      const t = s.thresholds || {};
      out[itemId] = {
        sensor_id: this.str(s.id),
        sensor_name: this.str(s.name),
        sensor_type: this.str(s.type),
        threshold_upper_critical: t.upper_critical != null ? String(t.upper_critical) : '',
        threshold_upper_non_critical: t.upper_non_critical != null ? String(t.upper_non_critical) : '',
        threshold_lower_critical: t.lower_critical != null ? String(t.lower_critical) : '',
        threshold_lower_non_critical: t.lower_non_critical != null ? String(t.lower_non_critical) : '',
      };
    }
    return out;
  }

  override generateHealthStatus(data: FortigateFetchedData): ProcessorHealthOutput {
    const out: ProcessorHealthOutput = { statuses: [], data: {} };
    for (const s of data.sensors || []) {
      const itemId = this.itemIdFor(s);
      if (!itemId) continue;
      const label = s.name || s.id || 'sensor';
      const status: ProcessorHealthOutput['statuses'][number]['status'] = s.alarm ? 'error' : 'ok';
      const reason = s.alarm
        ? `Sensor ${label} reports alarm (value=${s.value ?? '?'})`
        : '';
      const subStates: HealthSubState[] = [{
        category: 'sensors',
        key: 'sensor_alarm',
        label: 'Sensor Alarm',
        status,
        reason,
        value: s.value ?? undefined,
      }];
      out.statuses.push({ item_id: itemId, label, status, data: reason });
      out.data[itemId] = this.hsEntryWithItems(label, subStates, reason);
    }
    return out;
  }

  override generatePerformance(data: FortigateFetchedData, timestamp: number): PerformanceLayer {
    const perf: PerformanceLayer = {};
    for (const s of data.sensors || []) {
      const itemId = this.itemIdFor(s);
      if (!itemId) continue;
      const t = (s.type || '').toLowerCase();
      // Polymorphic value column: only the matching type fills its column.
      const isTemp = t.includes('temp');
      const isFan = t.includes('fan');
      const isVolt = t.includes('volt') || t.includes('power');
      this.addPerf(perf, SensorProcessor.SUBSYSTEM, itemId, timestamp, {
        temperature: isTemp ? (s.value ?? null) : null,
        fan_speed:   isFan ? (s.value ?? null) : null,
        voltage:     isVolt ? (s.value ?? null) : null,
      });
    }
    return perf;
  }

  // ---------- Internals ----------

  private itemIdFor(s: FortigateSensor): string | null {
    const name = s.name || s.id;
    const type = s.type || 'unknown';
    if (!name) return null;
    return ObjectHierarchyHelper.sensorItemId(this.hostcfgId, type, name);
  }

  private buildNode(s: FortigateSensor, deviceId: string): ArchitectureNode | null {
    const itemId = this.itemIdFor(s);
    if (!itemId) return null;
    const label = s.name || s.id || 'sensor';
    return ObjectHierarchyHelper.createNode(
      itemId,
      label,
      SensorProcessor.SUBSYSTEM,
      s.id || s.name || itemId,
      [deviceId],
    );
  }
}
