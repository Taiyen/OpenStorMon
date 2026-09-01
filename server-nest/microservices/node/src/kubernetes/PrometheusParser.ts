export interface MetricLabels {
  [key: string]: string;
}

export interface MetricEntry {
  name: string;
  labels: MetricLabels;
  value: number;
  timestamp: number | null;
}

export interface AggregatedMetrics {
  node: number;
  namespaces: Record<string, number>;
  pods: Record<string, number>;
  containers: Record<string, number>;
}

const cAdvisorMetrics = [
  "container_fs_usage_bytes",
  "container_fs_reads_bytes_total",
  "container_fs_writes_bytes_total",
  "container_fs_reads_total",
  "container_fs_writes_total",
  "container_fs_read_seconds_total",
  "container_fs_write_seconds_total",
  "container_network_receive_bytes_total",
  "container_network_receive_packets_total",
  "container_network_transmit_bytes_total",
  "container_network_transmit_packets_total",
  "container_processes",
  "machine_cpu_cores",
  "container_cpu_usage_seconds_total",
  //'container_memory_usage_bytes',
  "container_memory_working_set_bytes",
  "machine_memory_bytes",
];

/**
 * Parsuje text Prometheus (např. z cAdvisor /metrics) do pole objektů
 */
export function parsePrometheusText(text: string): MetricEntry[] {
  const lines = text.split("\n");
  const metrics: MetricEntry[] = [];

  for (const line of lines) {
    const trimmed = line.trim();

    // Přeskoč komentáře a prázdné řádky
    if (!trimmed || trimmed.startsWith("#")) continue;

    // Odděl hodnotu a případný timestamp
    const parts = trimmed.split(/\s+/);
    const metricPart = parts[0];
    const value = parseFloat(parts[1]);
    const timestamp = parts[2] ? parseInt(parts[2]) : null;

    // Odděl název metriky a labely
    const match = metricPart.match(/^([^{}]+)(?:\{([^}]*)\})?$/);
    if (!match) continue;

    const name = match[1];
    const labelString = match[2];

    const labels: MetricLabels = {};

    if (labelString) {
      const regex = /(\w+)=["']?([^,"']+)["']?/g;
      let m: RegExpExecArray | null;
      while ((m = regex.exec(labelString)) !== null) {
        labels[m[1]] = m[2];
      }
    }

    if (cAdvisorMetrics.includes(name)) {
      metrics.push({ name, labels, value, timestamp });
    }
  }

  return metrics;
}