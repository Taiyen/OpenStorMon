import { createSchema } from '../CustomSchema';

export const WindowsFixed_disk = createSchema({
  schema: 'metrics',
  name: 'metrics_windows_fixed_disk',
  override: { withoutMinValues: true },
  columns: {
    UsedSpace: {},
    Size: {},
    DiskReadBytesPersec: {},
    DiskWriteBytesPerse: {},
    DiskReadsPersec: {},
    DiskWritesPersec: {},
    AvgDisksecPerRead: {},
    AvgDisksecPerReadB: {},
    AvgDisksecPerWrite: {},
    AvgDisksecPerWriteB: {},
    disk_percent_used: {},
  },
  tmpColumns: { avg: [1, 3] },
});
