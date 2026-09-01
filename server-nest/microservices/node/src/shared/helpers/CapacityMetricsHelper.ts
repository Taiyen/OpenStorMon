/**
 * Capacity Metrics Helper
 *
 * Normalizes capacity metrics before they are stored as performance/configuration
 * data. Backup APIs (Veeam ONE, Veeam B&R, ...) occasionally return inconsistent
 * values (negative free space, used > total). Storing those raw values produces
 * negative segments in stacked capacity graphs, so we clamp them at write time.
 */

export interface NormalizedCapacityMetrics {
  capacity_total: number;
  capacity_used: number;
  capacity_free: number;
  capacity_used_percent: number;
}

/**
 * Clamp capacity inputs into a consistent, non-negative set of metrics.
 *
 * Rules:
 * - all byte values are >= 0
 * - used never exceeds total
 * - free is derived as max(0, total - used) when total is known
 * - percent is clamped to 0-100 (rounded to 2 decimals)
 */
export function normalizeCapacityMetrics(input: {
  total?: number | null;
  used?: number | null;
  free?: number | null;
}): NormalizedCapacityMetrics {
  const total = Math.max(0, toNumber(input.total));

  let used = input.used != null ? Math.max(0, toNumber(input.used)) : undefined;
  let free = input.free != null ? Math.max(0, toNumber(input.free)) : undefined;

  if (used === undefined && free !== undefined && total > 0) {
    used = Math.max(0, total - free);
  }
  if (free === undefined && used !== undefined && total > 0) {
    free = Math.max(0, total - used);
  }

  used = used ?? 0;

  // Reconcile against total when total is known: used cannot exceed total,
  // and free is recomputed to keep used + free === total.
  if (total > 0) {
    used = Math.min(used, total);
    free = Math.max(0, total - used);
  } else {
    free = free ?? 0;
  }

  const percent = total > 0
    ? Math.round(Math.min(100, Math.max(0, (used / total) * 100)) * 100) / 100
    : 0;

  return {
    capacity_total: total,
    capacity_used: used,
    capacity_free: free,
    capacity_used_percent: percent
  };
}

function toNumber(value: number | null | undefined): number {
  if (value === null || value === undefined || isNaN(value)) return 0;
  return value;
}
