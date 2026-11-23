import { createSchema } from '../CustomSchema';

// Overflow metrics table for the Nutanix host subsystem.
// The primary metrics_nutanix_host table has no spare tmp slots left, so new
// metrics live here. The metrics-server (app.service) and PerformanceBuilder
// auto-route columns to this table by membership — no per-metric wiring needed.
export const NutanixHost1 = createSchema({
  schema: 'metrics',
  name: 'metrics_nutanix_host_1',
  columns: {
    capacity_used_percent: {},
    received: {},
    transmitted: {},
  },
  tmpColumns: { avg: [2, 15] },
});
