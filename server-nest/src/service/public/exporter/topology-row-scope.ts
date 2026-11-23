/** Opt-in row membership: preserve only rows that identify this item, never match labels. */
export function topologyRowsForItem(rows: unknown, itemId: string): Record<string, unknown>[] {
  if (!Array.isArray(rows)) throw new TypeError('row_item_id requires a JSON topology array');
  return rows.filter((row): row is Record<string, unknown> => row !== null && typeof row === 'object'
    && Object.entries(row).some(([key, value]) => (key.endsWith(' ID') || key === 'item_id') && value === itemId));
}
