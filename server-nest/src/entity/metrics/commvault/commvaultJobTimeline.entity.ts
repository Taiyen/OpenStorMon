import { createSchema, defaultBackupDefinition } from '../CustomSchema';

/**
 * Job Timeline entity for Gantt diagram visualization
 * Stores job status over time for timeline visualization
 * Similar to ibmts4500Drive.entity.ts with drive_operation
 *
 * Status mapping (only active states are tracked):
 * 0 = Not active (no data - job completed/failed/not started)
 * 1 = Running (job is actively running)
 * 2 = Pending (job is waiting to run)
 *
 * Note: Terminal states (completed, failed, killed) are NOT written to avoid timeline clutter.
 * When job finishes, no data is written -> shows as gray/empty in gantt.
 */
export const CommvaultJobTimeline = createSchema({
  schema: 'metrics',
  name: 'metrics_commvault_jobtimeline',
  override: defaultBackupDefinition,
  columns: {
    // Job status as number for Gantt visualization (only active states tracked)
    // 0 = Not active, 1 = Running, 2 = Pending
    // Terminal states (completed, failed, killed) are not written
    job_status: {},
    // Optional: Job name for tooltip (can also be loaded from properties/config)
    job_name: { type: 'varchar', metricType: 'max' },
  },
  tmpColumns: { avg: [0, 13] },
});
