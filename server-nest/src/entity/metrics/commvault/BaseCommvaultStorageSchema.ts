import { createSchema, CustomColumnOptions, defaultBackupDefinition } from '../CustomSchema';

/**
 * Base interface for Commvault Storage metrics
 * All capacity values in BYTES
 */
export interface ICommvaultStorageMetric {
  time: Date;
  item_id: string;
  capacity_total: number;        // Total capacity in bytes
  capacity_free: number;         // Free space in bytes
  capacity_used: number;         // Used space in bytes (calculated)
  capacity_used_percent: number; // Used percentage (0-100)
  size_on_disk: number;         // Physical size on disk in bytes (after dedup)
  dedupe_savings_percent: number;// Deduplication savings percentage

  // Reserved for future metrics (used during migrations)
  // These are NEVER generated in runtime performance collection
  tmp0?: number;
  tmp1?: number;
  tmp2?: number;
  tmp3?: number;
  tmp4?: number;
  tmp5?: number;
  tmp6?: number;
  tmp7?: number;
  tmp8?: number;
  tmp9?: number;
  tmp10?: number;
  tmp11?: number;
  tmp12?: number;
  tmp13?: number;
}

const defaultDefinition: CustomColumnOptions = {
  type: 'float8',
};

/**
 * Create a storage metrics schema with a specific table name
 */
export function createStorageSchema(tableName: string) {
  return createSchema({
    schema: 'metrics',
    name: tableName,
    override: defaultBackupDefinition,
    columns: {
      capacity_total: defaultDefinition,
      capacity_free: defaultDefinition,
      capacity_used: defaultDefinition,
      capacity_used_percent: defaultDefinition,
      size_on_disk: defaultDefinition,
      dedupe_savings_percent: defaultDefinition,
    },
    tmpColumns: { avg: [0, 13] },
  });
}
