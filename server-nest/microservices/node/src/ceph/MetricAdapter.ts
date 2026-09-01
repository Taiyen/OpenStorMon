import { Metric } from './Metric';

export const FAKE_COUNTER_METRICS = new Set(["ceph_pool_rd", "ceph_pool_rd_bytes", "ceph_pool_wr", "ceph_pool_wr_bytes"]);

export class MetricAdapter {
  static parseMetrics(data: string): Metric[] {
    // Defensive: caller may pass undefined / null / object (e.g. when the
    // storage backend returns parsed JSON or a BasicResponseDTO error).
    // Returning an empty list lets downstream code treat it as "no previous data"
    // instead of crashing the whole fetch task.
    if (typeof data !== 'string' || data.length === 0) {
      return [];
    }

    const lines = data.split('\n');
    const metrics: Metric[] = [];
    let currentType: 'gauge' | 'counter' | 'fake counter' | 'untyped' = 'gauge';

    lines.forEach(line => {
      line = line.trim();

      // Skip empty or help lines
      if (line.startsWith("# HELP") || !line) return;

      // Set type of metrics by # TYPE
      if (line.startsWith("# TYPE")) {
        if (line.includes("counter")) {
          currentType = 'counter';
        } else if (line.includes("gauge")) {
          currentType = 'gauge';
        } else if (line.includes("untyped")) {
          currentType = 'untyped';
        }
        return;
      }

      // Use regex to separate name with labels from the value at the end
      const match = line.match(/^([^{\s]+(?:\{[^}]*\})?)\s+([\d.]+)$/);
      if (!match) return;

      const nameWithLabels = match[1];
      const value = parseFloat(match[2]);
      if (isNaN(value)) return;

      const metricName = nameWithLabels.replace(/{.*}$/, '');
      const type = FAKE_COUNTER_METRICS.has(metricName) ? 'counter' : currentType;

      metrics.push(new Metric(nameWithLabels, type, value));
    });

    return metrics;
  }
}
