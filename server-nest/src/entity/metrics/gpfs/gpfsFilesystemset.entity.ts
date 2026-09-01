import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const gpfsFilesystemset = createSchema({
  schema: 'metrics',
  name: 'metrics_gpfs_filesystemset',
  override: defaultStorageDefinition,
  columns: {
    inodes_allocated: {},
    inodes_free: {},
    inodes_max: {},
  },
  tmpColumns: { avg: [0, 15] },
});
