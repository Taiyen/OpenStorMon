import { createSchema, min5MinDefinition } from '../CustomSchema';

// Device-level snapshot: the route_engine child item's CPU breakdown
// (cpu_user/-background/-system/-interrupt/-idle/-usage) and
// memory_used_percent are duplicated here — there's no longer a
// route_engine item page to view them on directly (see Lan.ts), and the
// Summary overview's simpleGraphs can only plot metrics stored directly on
// the device item anyway. cpu_usage is 100 - route_engine's cpu_idle, since a
// single device-level number should read as usage, not idle. bits_data_in/out
// etc. are the sum of all physical interfaces' perf, needed because the
// fleet-wide LAN "Data"/"Packet" pages (no item_id) aggregate by device-level
// items, not ports.
export const JuniperDevice = createSchema({
  schema: 'metrics',
  name: 'metrics_juniper_device',
  override: min5MinDefinition,
  columns: {
    cpu_user: {},
    cpu_background: {},
    cpu_system: {},
    cpu_interrupt: {},
    cpu_idle: {},
    cpu_usage: {},
    memory_used_percent: {},
    bits_data_in: { type: 'float8' },
    bits_data_out: { type: 'float8' },
    data_in: { type: 'float8' },
    data_out: { type: 'float8' },
    unicast_pkts_in: { type: 'float8' },
    unicast_pkts_out: { type: 'float8' },
    error_in: { type: 'float8' },
    error_out: { type: 'float8' },
    discards_in: { type: 'float8' },
    discards_out: { type: 'float8' },
  },
  tmpColumns: { avg: [0, 15], max: [16, 17] },
});
