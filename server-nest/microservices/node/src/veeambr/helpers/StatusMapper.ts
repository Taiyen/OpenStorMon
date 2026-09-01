/**
 * Status Mapper for VeeamBR
 * Centralized status mapping, health calculation, and message formatting
 * Ensures DRY principle and consistent status handling across the application
 */

import { HealthStatusItem } from '../Types';

// ========================================
// Type Definitions
// ========================================

export type HealthStatus = 'ok' | 'warning' | 'error' | 'unknown';

// ========================================
// Status Constants (Enum-like objects)
// ========================================

/**
 * Job operational status values (EJobStatus from Swagger)
 */
export const JobStatus = {
  RUNNING: 'running',
  STARTING: 'starting',
  STOPPING: 'stopping',
  STOPPED: 'stopped',
  ENABLED: 'enabled',
  DISABLED: 'disabled',
  INACTIVE: 'inactive'
} as const;

/**
 * Session result values (ESessionResult from Swagger)
 */
export const SessionResult = {
  NONE: 'none',
  SUCCESS: 'success',
  WARNING: 'warning',
  FAILED: 'failed'
} as const;

/**
 * Server/Proxy status values
 */
export const ServerStatus = {
  ONLINE: 'online',
  OFFLINE: 'offline',
  AVAILABLE: 'available',
  UNAVAILABLE: 'unavailable',
  MAINTENANCE: 'maintenance',
  DEGRADED: 'degraded',
  HEALTHY: 'healthy'
} as const;

// ========================================
// Threshold Constants
// ========================================

/**
 * Capacity threshold percentages for repositories
 */
export const CAPACITY_THRESHOLD = {
  WARNING: 85,   // Show warning at 85% used
  CRITICAL: 95   // Show error at 95% used
} as const;

/**
 * Proxy utilization threshold percentages
 */
export const PROXY_UTILIZATION_THRESHOLD = {
  WARNING: 80,   // Show warning at 80% utilization
  CRITICAL: 95   // Show error at 95% utilization
} as const;

// ========================================
// Status to Numeric Code Mapping
// ========================================

/**
 * Map job operational status to numeric code
 * Based on EJobStatus enum order from Swagger
 */
export const JOB_STATUS_CODE_MAP: Record<string, number> = {
  [JobStatus.RUNNING]: 1,
  [JobStatus.STARTING]: 2,
  [JobStatus.STOPPING]: 3,
  [JobStatus.STOPPED]: 4,
  [JobStatus.ENABLED]: 5,
  [JobStatus.DISABLED]: 6,
  [JobStatus.INACTIVE]: 7
};

/**
 * Get numeric code for job status
 */
export function getJobStatusCode(status: string): number {
  const statusLower = normalizeStatus(status);
  return JOB_STATUS_CODE_MAP[statusLower] || 0;
}

// ========================================
// Status to Health Mapping
// ========================================

/**
 * Map job operational status to health status
 * Note: This checks if job is running/enabled, NOT the result!
 */
export function mapJobOperationalStatusToHealth(status: string): HealthStatus {
  const statusLower = normalizeStatus(status);

  // Running or Enabled states are healthy
  if (statusLower === JobStatus.RUNNING ||
    statusLower === JobStatus.ENABLED ||
      statusLower === JobStatus.STARTING) {
    return 'ok';
  }

  // Stopping is a transitional state
  if (statusLower === JobStatus.STOPPING) {
    return 'warning';
  }

  // Disabled or Stopped states indicate potential issues
  if (statusLower === JobStatus.DISABLED ||
    statusLower === JobStatus.STOPPED ||
      statusLower === JobStatus.INACTIVE) {
    return 'warning';
  }

  return 'unknown';
}

/**
 * Map session result to health status
 * Note: This checks the result of the last job execution
 */
export function mapSessionResultToHealth(lastResult: string): HealthStatus {
  const resultLower = normalizeStatus(lastResult);

  // Success or None (no run yet) are healthy
  if (resultLower === SessionResult.SUCCESS || resultLower === SessionResult.NONE) {
    return 'ok';
  }

  if (resultLower === SessionResult.WARNING) {
    return 'warning';
  }

  if (resultLower === SessionResult.FAILED) {
    return 'error';
  }

  return 'unknown';
}

/**
 * Map server/proxy status to health status
 */
export function mapServerStatusToHealth(status: string): HealthStatus {
  const statusLower = normalizeStatus(status);

  if (statusLower === ServerStatus.ONLINE ||
    statusLower === ServerStatus.AVAILABLE ||
      statusLower === ServerStatus.HEALTHY) {
    return 'ok';
  }

  if (statusLower === ServerStatus.OFFLINE ||
      statusLower === ServerStatus.UNAVAILABLE) {
    return 'error';
  }

  if (statusLower === ServerStatus.MAINTENANCE ||
      statusLower === ServerStatus.DEGRADED) {
    return 'warning';
  }

  return 'unknown';
}

/**
 * Map repository capacity to health status
 * Based on used percentage thresholds
 */
export function mapCapacityToHealth(usedPercent: number): HealthStatus {
  if (isNaN(usedPercent)) return 'unknown';

  if (usedPercent >= CAPACITY_THRESHOLD.CRITICAL) {
    return 'error';
  }

  if (usedPercent >= CAPACITY_THRESHOLD.WARNING) {
    return 'warning';
  }

  return 'ok';
}

/**
 * Map repository online status to health status
 */
export function mapRepositoryOnlineToHealth(isOnline: boolean | undefined): HealthStatus {
  if (isOnline === undefined) return 'unknown';
  return isOnline ? 'ok' : 'error';
}

// ========================================
// Status Check Utilities
// ========================================

/**
 * Check if job is active (running, starting or stopping)
 */
export function isJobActive(status: string): boolean {
  const statusLower = normalizeStatus(status);
  return statusLower === JobStatus.RUNNING ||
    statusLower === JobStatus.STARTING ||
         statusLower === JobStatus.STOPPING;
}

/**
 * Check if server/proxy is online
 */
export function isServerOnline(status: string): boolean {
  const statusLower = normalizeStatus(status);
  return statusLower === ServerStatus.ONLINE ||
         statusLower === ServerStatus.AVAILABLE;
}

/**
 * Check if session result is successful
 */
export function isSessionSuccessful(result: string): boolean {
  const resultLower = normalizeStatus(result);
  return resultLower === SessionResult.SUCCESS;
}

// ========================================
// Capacity Utilities
// ========================================

/**
 * Calculate used percentage from capacity
 */
export function calculateUsedPercent(usedGB: number | undefined, capacityGB: number | undefined): number {
  if (!capacityGB || capacityGB === 0) return 0;
  if (!usedGB) return 0;
  // Clamp to 0-100 to guard against inconsistent API data (used > total)
  const percent = (usedGB / capacityGB) * 10000;
  return Math.round(Math.min(10000, Math.max(0, percent))) / 100;
}

// ========================================
// Overall Health Calculation
// ========================================

/**
 * Calculate overall health from multiple health statuses
 * Returns the worst status (error > warning > unknown > ok)
 */
export function calculateOverallHealth(statuses: HealthStatus[]): HealthStatus {
  if (statuses.includes('error')) {
    return 'error';
  }
  if (statuses.includes('warning')) {
    return 'warning';
  }
  if (statuses.includes('unknown')) {
    return 'unknown';
  }
  return 'ok';
}

/**
 * Aggregate health items and calculate overall device health
 * Device-level aggregation with custom business logic:
 * - Component errors result in device warning (not error)
 * - Device error would mean complete backup system failure
 */
export function aggregateDeviceHealth(childHealth: Record<string, HealthStatusItem[]>): {
  status: HealthStatus;
  message: string;
  timestamp: string;
} {
  const statusCounts = {
    ok: 0,
    warning: 0,
    error: 0,
    unknown: 0
  };

  // Count statuses
  for (const items of Object.values(childHealth)) {
    for (const item of items) {
      if (item.status in statusCounts) {
        statusCounts[item.status as keyof typeof statusCounts]++;
      }
    }
  }

  // Determine overall status with business logic
  let overallStatus: HealthStatus = 'ok';
  if (statusCounts.error > 0 || statusCounts.warning > 0) {
    overallStatus = 'warning'; // Component issues result in warning
  } else if (statusCounts.unknown > 0) {
    overallStatus = 'unknown';
  }

  // Build message
  const messages: string[] = [];
  if (statusCounts.error > 0) {
    messages.push(`${statusCounts.error} component(s) in error state`);
  }
  if (statusCounts.warning > 0) {
    messages.push(`${statusCounts.warning} component(s) with warnings`);
  }
  if (statusCounts.unknown > 0) {
    messages.push(`${statusCounts.unknown} component(s) with unknown status`);
  }

  const statusMessage = messages.length > 0
    ? messages.join(', ')
    : 'All components are healthy';

  return {
    status: overallStatus,
    message: statusMessage,
    timestamp: new Date().toISOString()
  };
}

// ========================================
// Message Formatting
// ========================================

/**
 * Build health status message for job
 */
export function buildJobHealthMessage(name: string, status: string, lastResult?: string): string {
  if (lastResult && lastResult !== status) {
    return `${name}: ${status} (Last result: ${lastResult})`;
  }
  return `${name}: ${status}`;
}

/**
 * Build health status message for repository (capacity-based)
 */
export function buildRepositoryCapacityMessage(name: string, usedPercent: number, freeGb: number): string {
  return `${name}: ${usedPercent.toFixed(1)}% used, ${freeGb.toFixed(1)} GB free`;
}

/**
 * Build health status message for repository (online status-based)
 */
export function buildRepositoryHealthMessage(name: string, isOnline: boolean | undefined): string {
  const status = isOnline ? 'Online' : 'Offline';
  return `${name}: ${status}`;
}

/**
 * Build health status message for proxy
 */
export function buildProxyHealthMessage(name: string, status: string, currentTasks?: number, maxTasks?: number): string {
  if (currentTasks !== undefined && maxTasks !== undefined) {
    return `${name}: ${status} (${currentTasks}/${maxTasks} tasks)`;
  }
  return `${name}: ${status}`;
}

// ========================================
// Utility Functions
// ========================================

/**
 * Normalize status string to lowercase for comparison
 * Handles null, undefined, and trims whitespace
 */
export function normalizeStatus(status: string | undefined | null): string {
  return (status || '').toLowerCase().trim();
}
