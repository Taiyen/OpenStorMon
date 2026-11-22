import { createSchema } from '../CustomSchema';

export const FusioncomputeDatastore = createSchema({
  schema: 'metrics',
  name: 'metrics_fusioncompute_datastore',
  override: { withoutMinValues: true },
  columns: {
    used: {},
    free: {},
    total: {},
    capacity_used_percent: {},
    read_per_second: {},
    write_per_second: {},
    await: {},
    svctm: {},
    // await + svctm, computed in FusionCompute.ts's addDatastoreLatency().
    latency: {},
    // Only available on the /datastores listing snapshot, never as curve-data -
    // see FusionCompute.ts's injectSnapshotFields().
    thin_rate: {},
    actual_capacity: {},
    actual_free: {},
  },
  tmpColumns: { avg: [3, 14] },
});
