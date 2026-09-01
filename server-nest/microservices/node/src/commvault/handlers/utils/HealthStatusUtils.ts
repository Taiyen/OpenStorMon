/**
 * Health Status Utility Functions
 * Centralized logic for determining health status from various entity status fields
 */

export type HealthStatus = 'ok' | 'warning' | 'error' | 'unknown';

/**
 * Determine health status from status string
 * Handles various formats: 'Online', 'ONLINE', 'online', 'Ok', 'OK', 'ok', etc.
 */
export function determineStatusFromString(status?: string | null): HealthStatus {
  if (!status) {
    return 'unknown';
  }

  const statusLower = status.toLowerCase().trim();

  // Online/OK statuses
  if (statusLower.includes('online') || statusLower === 'ok' || statusLower === 'ready' || statusLower === 'active') {
    return 'ok';
  }

  // Error/Offline statuses
  if (statusLower.includes('offline') || statusLower.includes('error') || statusLower === 'failed' || statusLower === 'down') {
    return 'error';
  }

  // Warning statuses
  if (statusLower.includes('warning') || statusLower.includes('degraded') || statusLower === 'partial') {
    return 'warning';
  }

  // Default to unknown if status doesn't match known patterns
  return 'unknown';
}

/**
 * Determine health status from boolean/numeric online flag
 * Common pattern: isOnline === 'Yes' or status === 1
 */
export function determineStatusFromOnlineFlag(
  isOnline?: string | number | boolean | null,
  status?: string | null
): HealthStatus {
  // Check string flags
  if (typeof isOnline === 'string') {
    const onlineLower = isOnline.toLowerCase().trim();
    if (onlineLower === 'yes' || onlineLower === 'true' || onlineLower === '1') {
      return 'ok';
    }
    if (onlineLower === 'no' || onlineLower === 'false' || onlineLower === '0') {
      return 'error';
    }
  }

  // Check numeric flags
  if (typeof isOnline === 'number') {
    return isOnline === 1 ? 'ok' : (isOnline === 0 ? 'error' : 'unknown');
  }

  // Check boolean flags
  if (typeof isOnline === 'boolean') {
    return isOnline ? 'ok' : 'error';
  }

  // Fallback to status string if isOnline is not available
  if (status) {
    return determineStatusFromString(status);
  }

  return 'unknown';
}

/**
 * Determine health status with custom logic for storage entities
 * Checks status string and falls back to online flag
 */
export function determineStorageStatus(
  status?: string | null,
  isOnline?: string | number | boolean | null
): HealthStatus {
  // First try status string
  if (status) {
    const statusFromString = determineStatusFromString(status);
    if (statusFromString !== 'unknown') {
      return statusFromString;
    }
  }

  // Fallback to online flag
  return determineStatusFromOnlineFlag(isOnline, status);
}

