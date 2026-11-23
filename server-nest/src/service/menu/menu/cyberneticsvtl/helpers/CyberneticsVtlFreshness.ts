// Allow three five-minute collection intervals before hiding live values.
export const VTL_CURRENT_DATA_MAX_AGE_MS = 15 * 60 * 1000;
export const VTL_CLOCK_SKEW_TOLERANCE_MS = 30 * 1000;

export function isCurrentVtlTimestamp(value: string | Date | undefined | null, now = Date.now()): boolean {
  if (!value) return false;
  const time = new Date(value).getTime();
  return Number.isFinite(time) && time <= now + VTL_CLOCK_SKEW_TOLERANCE_MS && now - time <= VTL_CURRENT_DATA_MAX_AGE_MS;
}

export function hasCurrentVtlRelation(properties: Record<string, any> | undefined, relation: string): boolean {
  return isCurrentVtlRelation(properties?.timestamp, properties?.[`${relation}RelationCurrent`]);
}

export function isCurrentVtlRelation(timestamp: string | Date | undefined | null, current: unknown): boolean {
  return isCurrentVtlTimestamp(timestamp) && (current === true || current === "true");
}

export function virtualTapeSnapshotRows(properties: Record<string, any>): Record<string, any>[] {
  try {
    const data = typeof properties?.data === "string" ? JSON.parse(properties.data) : properties?.data;
    if (!data || typeof data !== "object" || Array.isArray(data)) return [];
    return Object.entries(data).flatMap(([itemId, value]) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) return [];
      const row = { ...value, item_id: itemId } as Record<string, any>;
      if (properties.inventoryAvailable === false || properties.inventoryAvailable === "false" || !isCurrentVtlTimestamp(row.timestamp)) {
        row.status = "Last known inventory (current collection unavailable)";
        row.mountedDrive = undefined;
        row.mountedDriveItemIds = undefined;
        row.logicalLibraryRelationCurrent = false;
        row.poolRelationCurrent = false;
      }
      return [row];
    });
  } catch {
    return [];
  }
}
