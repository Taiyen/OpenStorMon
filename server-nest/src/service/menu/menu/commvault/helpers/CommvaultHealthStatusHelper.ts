/**
 * Commvault Health Status Helper
 * Provides utilities for determining and normalizing health status values
 */

export type HealthStatus = 'ok' | 'warning' | 'error' | 'unknown';

/**
 * Determine health status from status string
 * Handles various formats: 'Online', 'ONLINE', 'online', 'Ok', 'OK', 'ok', etc.
 *
 * @param status - Status string from Commvault API or database
 * @returns Normalized health status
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
  if (statusLower.includes('offline') || statusLower.includes('error') || statusLower === 'failed' || statusLower === 'down' || statusLower === 'never backed up') {
    return 'error';
  }

  // Warning statuses
  if (statusLower.includes('warning') || statusLower.includes('degraded') || statusLower === 'partial' || statusLower.includes('maintenance')) {
    return 'warning';
  }

  // Default to unknown if status doesn't match known patterns
  return 'unknown';
}

/**
 * Get status order for sorting (error first, then warning, ok, unknown)
 * Lower number = higher priority (shown first)
 */
export function getStatusOrder(status: HealthStatus): number {
  const orderMap: Record<HealthStatus, number> = {
    'error': 0,
    'warning': 1,
    'ok': 2,
    'unknown': 3
  };
  return orderMap[status] ?? 99;
}

/**
 * Sort components by status priority
 */
export function sortByStatus<T extends { normalizedStatus: HealthStatus }>(components: T[]): T[] {
  return components.sort((a, b) => {
    const orderA = getStatusOrder(a.normalizedStatus);
    const orderB = getStatusOrder(b.normalizedStatus);
    return orderA - orderB;
  });
}

