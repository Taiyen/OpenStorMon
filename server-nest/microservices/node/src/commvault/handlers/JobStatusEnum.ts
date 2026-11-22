import { Color } from '@const/color.constants';
/**
 * Commvault Job Status Enumeration
 * Based on official Commvault API documentation
 *
 * Source: https://api.commvault.com/docs/latest/api/cv/JobOperations/get-backup-job-summary/
 *
 */

/**
 * All possible job statuses from Commvault API
 */
export enum JobStatus {
  // === ACTIVE STATES (job is running or waiting) ===
  RUNNING = 'Running',
  WAITING = 'Waiting',
  PENDING = 'Pending',
  SUSPEND = 'Suspend',
  SUSPENDED = 'Suspended',
  KILL_PENDING = 'Kill Pending',
  INTERRUPT_PENDING = 'Interrupt Pending',
  INTERRUPTED = 'Interrupted',
  QUEUED = 'Queued',
  RUNNING_CANNOT_BE_VERIFIED = 'Running (cannot be verified)',
  ABNORMAL_TERMINATED_CLEANUP = 'Abnormal Terminated Cleanup',

  // === TERMINAL STATES (job finished) ===
  COMPLETED = 'Completed',
  COMPLETED_WITH_ERRORS = 'Completed w/ one or more errors',
  COMPLETED_WITH_WARNINGS = 'Completed w/ one or more warnings',
  COMMITTED = 'Committed',
  FAILED = 'Failed',
  FAILED_TO_START = 'Failed to Start',
  KILLED = 'Killed'
}

/**
 * Check if job is active (running, pending, waiting, suspended, etc.)
 */
export function isActiveJob(status: string): boolean {
  const statusLower = status.toLowerCase();
  return (
    statusLower === 'running' ||
    statusLower === 'waiting' ||
    statusLower === 'pending' ||
    statusLower === 'suspend' ||
    statusLower === 'suspended' ||
    statusLower === 'queued' ||
    statusLower.includes('interrupt') ||
    statusLower.includes('kill pending') ||
    statusLower.includes('cannot be verified') ||
    statusLower.includes('abnormal terminated cleanup')
  );
}

/**
 * Check if job is terminal (finished)
 */
export function isTerminalJob(status: string): boolean {
  return !isActiveJob(status);
}

/**
 * Map job status to timeline state number for Gantt diagram
 * Returns:
 *  0 = Not active (terminal or no data)
 *  1 = Running (actively processing)
 *  2 = Pending/Waiting/Queued (waiting to start)
 *  3 = Suspended/Interrupted (paused)
 */
export function getTimelineStateNumber(status: string): number {
  const statusLower = status.toLowerCase();

  // Running states
  if (
    statusLower === 'running' ||
    statusLower.includes('cannot be verified') ||
    statusLower.includes('abnormal terminated cleanup')
  ) {
    return 1;
  }

  // Pending/Waiting/Queued states
  if (
    statusLower === 'pending' ||
    statusLower === 'waiting' ||
    statusLower === 'queued'
  ) {
    return 2;
  }

  // Suspended/Interrupted states
  if (
    statusLower === 'suspend' ||
    statusLower === 'suspended' ||
    statusLower === 'interrupted' ||
    statusLower.includes('interrupt pending') ||
    statusLower.includes('kill pending')
  ) {
    return 3;
  }

  // Terminal states (not shown in timeline)
  return 0;
}

/**
 * Map timeline state number to display string
 */
export function getTimelineStateName(stateNumber: number): string {
  const stateMap: Record<number, string> = {
    0: 'not active',
    1: 'running',
    2: 'pending',
    3: 'suspended'
  };
  return stateMap[stateNumber] || 'not active';
}

/**
 * Get color for timeline state
 */
export function getTimelineStateColor(stateNumber: number): string {
  const colorMap: Record<number, string> = {
    0: Color.job.status.notActive,   // Light gray - not active
    1: Color.job.status.running,   // Green - running
    2: Color.job.status.pending,   // Orange - pending
    3: Color.job.status.suspended    // Red - suspended/interrupted
  };
  return colorMap[stateNumber] || Color.job.status.notActive;
}

/**
 * Get health status from job status
 * Returns: 'ok' | 'warning' | 'error' | 'unknown'
 */
export function getHealthStatus(status: string): 'ok' | 'warning' | 'error' | 'unknown' {
  const statusLower = status.toLowerCase();

  // OK states - normal running/waiting states and successful completion
  if (
    statusLower === 'running' ||
    statusLower === 'waiting' ||
    statusLower === 'pending' ||
    statusLower === 'queued' ||
    statusLower === 'completed' ||
    statusLower === 'committed'
  ) {
    return 'ok';
  }

  // WARNING states - suspended, interrupted, completed with issues, abnormal states
  if (
    statusLower === 'suspend' ||
    statusLower === 'suspended' ||
    statusLower === 'interrupted' ||
    statusLower.includes('interrupt pending') ||
    statusLower.includes('completed w/') ||
    statusLower.includes('warning') ||
    statusLower.includes('cannot be verified') ||
    statusLower.includes('abnormal terminated cleanup')
  ) {
    return 'warning';
  }

  // ERROR states - failed or killed
  if (
    statusLower.includes('failed') ||
    statusLower === 'killed' ||
    statusLower.includes('kill pending')
  ) {
    return 'error';
  }

  return 'unknown';
}

