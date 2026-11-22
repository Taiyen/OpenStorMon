import type { TapeLibraryRepository } from "../../tapelibrary";
import { CYBERNETICS_VTL } from "../constants";

const BOOLEAN_PROPERTIES = new Set([
  "assigned",
  "autoload",
  "loaded",
  "standalone",
  "rotational",
  "hotPluggable",
  "responding",
  "needsRestart",
  "sharedDiskPrimary",
  "sharedDiskHotSpare",
  "virtualProcessorEnabled",
  "virtualTapesCreating",
  "lockdownEnabled",
  "lockdownForceReadOnly",
  "licenseBackupLimitExceeded",
  "licenseDedupe",
  "licenseCompression",
  "licenseReplication",
  "licenseCyraid",
  "licenseStoragePools",
  "licenseIscsiStorage",
  "licenseCloudOffload",
  "licenseVirtualTapePools",
  "licenseStatistics",
  "licenseStatisticsEligible",
  "licenseVisibility",
  "inSync",
  "writeProtected",
  "accessible",
  "waitForWrite",
  "cleaningTape",
  "mediumError",
  "otherError",
  "hardwareError",
  "needsCleaning",
  "rewinding",
  "unloading",
  "loading",
  "inventoryAvailable",
  "autoLoader",
  "autoCache",
  "mapEnabled",
  "offloadsEnabled",
]);

export function mapFlatProperties(itemId: string, props: Record<string, string>): Record<string, any> {
  const mapped: Record<string, any> = {};
  Object.entries(props || {}).forEach(([key, value]) => {
    mapped[key] = BOOLEAN_PROPERTIES.has(key) && (value === "true" || value === "false") ? value === "true" : value;
  });
  return { ...mapped, item_id: itemId };
}

export class CyberneticsVtlFlatDataLoader {
  constructor(private readonly repository: TapeLibraryRepository) {}

  async loadOne(itemId: string): Promise<Record<string, any> | null> {
    const props = await this.repository.getPropertiesForItem(itemId);
    if (!props || Object.keys(props).length === 0) return null;
    return mapFlatProperties(itemId, props);
  }

  async loadBySubsystem(parentId: string, subsystem: string): Promise<Record<string, any>[]> {
    const itemIds = await this.repository.getItemIdsBySubsystem(parentId, subsystem, CYBERNETICS_VTL);
    if (!itemIds || itemIds.length === 0) return [];

    const propsByItem = await this.repository.getPropertiesForItems(itemIds);
    return itemIds.map(itemId => mapFlatProperties(itemId, propsByItem[itemId] || {})).filter(item => Object.keys(item).length > 1);
  }
}
