import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import {
  BaseProcessor,
  type ArchitectureNode,
  type ConfigurationLayer,
  type PerformanceLayer,
  type ProcessorHealthOutput,
} from './BaseProcessor';
import type { FortigateFetchedData } from '../Types';

/**
 * Per-VDOM processor. FortiGate is multi-tenant via virtual domains. Even
 * single-VDOM appliances always carry the implicit `root` VDOM, so this
 * processor always emits at least one item.
 */
export class VdomProcessor extends BaseProcessor {
  override generateArchitecture(data: FortigateFetchedData): ArchitectureNode[] {
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    const vdoms = this.collectVdomNames(data);
    return vdoms.map(name => {
      const itemId = ObjectHierarchyHelper.vdomItemId(this.hostcfgId, name);
      return ObjectHierarchyHelper.createNode(itemId, name, 'vdom', name, [deviceId]);
    });
  }

  override generateConfiguration(data: FortigateFetchedData): ConfigurationLayer {
    const out: ConfigurationLayer = {};
    for (const name of this.collectVdomNames(data)) {
      const itemId = ObjectHierarchyHelper.vdomItemId(this.hostcfgId, name);
      const vdomDef = data.vdoms.find(v => v.name === name);
      const resource = data.vdomResources.find(r => r.vdom === name);
      const sess = resource?.objects?.session;
      const maxSessions = this.effectiveSessionMax(sess);
      out[itemId] = {
        name,
        status: this.str(vdomDef?.status),
        vdom_type: this.str(vdomDef?.vdom_type),
        vcluster_id: vdomDef?.vcluster_id != null ? String(vdomDef.vcluster_id) : '',
        max_session: maxSessions != null ? String(maxSessions) : '',
        current_session: sess?.current_usage != null ? String(sess.current_usage) : '',
      };
    }
    return out;
  }

  override generateHealthStatus(data: FortigateFetchedData): ProcessorHealthOutput {
    const out: ProcessorHealthOutput = { statuses: [], data: {} };
    for (const name of this.collectVdomNames(data)) {
      const itemId = ObjectHierarchyHelper.vdomItemId(this.hostcfgId, name);
      const sess = data.vdomResources.find(r => r.vdom === name)?.objects?.session;
      let status: ProcessorHealthOutput['statuses'][number]['status'] = 'ok';
      let reason = '';
      const maxSessions = this.effectiveSessionMax(sess);
      if (maxSessions != null && maxSessions > 0 && sess?.current_usage != null) {
        const ratio = sess.current_usage / maxSessions;
        if (ratio >= 0.9) {
          status = 'warning';
          reason = `Sessions ${(ratio * 100).toFixed(1)}% of max`;
        }
      }
      out.statuses.push({ item_id: itemId, label: name, status, data: reason });
      out.data[itemId] = this.hsEntry(name, status, reason);
    }
    return out;
  }

  override generatePerformance(data: FortigateFetchedData, timestamp: number): PerformanceLayer {
    const perf: PerformanceLayer = {};
    for (const name of this.collectVdomNames(data)) {
      const itemId = ObjectHierarchyHelper.vdomItemId(this.hostcfgId, name);
      const usage = data.resourceUsagePerVdom?.get(name);
      const resource = data.vdomResources.find(r => r.vdom === name);
      const sess = resource?.objects?.session;
      // Probe testdata format provides per-vdom CPU/memory percent in
      // `vdom-resource.results.cpu / .memory`. The simulator only exposes
      // them via `resource/usage?vdom=*` rolling samples.
      const vdomCpu = resource?.cpu ?? this.percentFromSampleArray(usage?.cpu);
      const vdomMem = resource?.memory ?? this.percentFromSampleArray(usage?.mem);
      this.addPerf(perf, 'vdom', itemId, timestamp, {
        cpu_usage: vdomCpu,
        memory_used_percent: vdomMem,
        sessions_total:
          this.numberFromSampleArray(usage?.session) ?? sess?.current_usage ?? null,
        ipv4_sessions_total: this.numberFromSampleArray(usage?.session),
        ipv6_sessions_total: this.numberFromSampleArray(usage?.session6),
        setup_ratio:
          resource?.setup_rate ?? this.numberFromSampleArray(usage?.setuprate) ?? null,
      });
    }
    return perf;
  }

  /**
   * Pull most recent `current` from a FortiOS rolling sample series.
   * Tolerates the legacy object shape `{user, system}` by summing those.
   */
  private percentFromSampleArray(value: unknown): number | null {
    if (Array.isArray(value) && value.length > 0) {
      const last = value[value.length - 1] || value[0];
      const cur = (last as { current?: unknown })?.current;
      return typeof cur === 'number' ? cur : null;
    }
    if (value && typeof value === 'object') {
      const obj = value as { user?: number; system?: number; used?: number; free?: number; total?: number };
      if (obj.user != null || obj.system != null) {
        return Math.min(100, (obj.user || 0) + (obj.system || 0));
      }
      if (obj.used != null && obj.total != null && obj.total > 0) return (obj.used / obj.total) * 100;
      if (obj.used != null && obj.free != null && obj.used + obj.free > 0) return (obj.used / (obj.used + obj.free)) * 100;
    }
    return null;
  }

  private numberFromSampleArray(value: unknown): number | null {
    if (Array.isArray(value) && value.length > 0) {
      const last = value[value.length - 1] || value[0];
      const cur = (last as { current?: unknown })?.current;
      return typeof cur === 'number' ? cur : null;
    }
    return null;
  }

  /**
   * FortiOS session limit: admin override wins, then global_max.
   * When both are 0 the limit is unset (hardware/model cap not inferred here).
   */
  private effectiveSessionMax(sess?: { custom_max?: number; global_max?: number }): number | null {
    if (!sess) return null;
    if (sess.custom_max != null && sess.custom_max > 0) return sess.custom_max;
    if (sess.global_max != null && sess.global_max > 0) return sess.global_max;
    return null;
  }

  private collectVdomNames(data: FortigateFetchedData): string[] {
    const names = new Set<string>();
    for (const v of data.vdoms || []) {
      if (v?.name) names.add(v.name);
    }
    if (names.size === 0) names.add('root');
    return [...names];
  }
}
