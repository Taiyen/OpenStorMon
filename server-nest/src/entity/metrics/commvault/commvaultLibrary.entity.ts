import { createSchema, CustomColumnOptions, defaultBackupDefinition } from '../CustomSchema';

/**
 * Commvault Library (Tape/Disk Library) metrics
 *
 * All capacity values in BYTES
 * All throughput values in BYTES/SECOND
 *
 * Libraries can be:
 * - Tape libraries (with tapeLibSummary)
 * - Magnetic/Disk libraries (with magLibSummary)
 *
 * Capacity metrics may not be available for all library types
 */
export interface ICommvaultLibraryMetric {
  time: Date;
  item_id: string;

  // Capacity metrics (from magLibSummary for disk libraries)
  // These may be null for tape libraries without capacity reporting
  capacity_total: number;           // Total capacity in bytes (totalCapacity)
  capacity_free: number;            // Free space in bytes (totalFreeSpace)
  capacity_available: number;       // Available space in bytes (totalAvailableSpace)
  capacity_used: number;            // Used space in bytes (calculated: total - free)
  capacity_used_percent: number;    // Used percentage 0-100 (calculated)

  // Throughput metrics (available for both tape and disk libraries)
  throughput_1h: number;            // Last hour throughput in bytes/sec (from last_hour_throughput)
  bytes_backed_up_1h: number;       // Bytes backed up in last 1 hour (from bytesBackedupInLast1H)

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

export const CommvaultLibrary = createSchema({
  schema: 'metrics',
  name: 'metrics_commvault_library',
  override: defaultBackupDefinition,
  columns: {
    // Capacity metrics
    capacity_total: defaultDefinition,
    capacity_free: defaultDefinition,
    capacity_available: defaultDefinition,
    capacity_used: defaultDefinition,
    capacity_used_percent: defaultDefinition,
    // Throughput metrics
    throughput_1h: defaultDefinition,
    bytes_backed_up_1h: defaultDefinition,
  },
  tmpColumns: { avg: [0, 13] },
});
