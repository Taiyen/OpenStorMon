import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";
import type { TapeLibraryRepository } from "../../tapelibrary";
import { mapFlatProperties } from "../data-loaders/CyberneticsVtlFlatDataLoader";
import { hasCurrentVtlRelation, isCurrentVtlTimestamp, virtualTapeSnapshotRows } from "../helpers/CyberneticsVtlFreshness";

const CYBERNETICS_VTL = HwTypeKey.CYBERNETICSVTL;

interface ScopedItems {
  deviceId?: string;
  items: any[];
}

interface VirtualTapeScope {
  deviceId?: string;
  itemIds: string[];
  rows: Record<string, any>[];
}

interface ConfigurationScope extends ScopedItems {
  rows: Record<string, any>[];
}

type VirtualTapeSnapshotMembershipKey = "logicalLibraryItemId" | "poolItemId";

/**
 * Resolves current VTL membership from collector configuration properties.
 *
 * The architecture relation store only upserts parents. A drive moved to a
 * different Logical Library could therefore retain its former parent there.
 * These methods intentionally use the latest VTL-specific
 * `logicalLibraryItemId` and `poolItemId` properties instead.
 */
export class CyberneticsVtlMembershipResolver {
  constructor(private readonly repository: TapeLibraryRepository) {}

  async virtualTapeScope(logicalLibraryItemId: string): Promise<VirtualTapeScope> {
    return this.virtualTapeSnapshotScope(logicalLibraryItemId, "logicalLibraryItemId");
  }

  async virtualTapePoolScope(poolItemId: string): Promise<VirtualTapeScope> {
    return this.virtualTapeSnapshotScope(poolItemId, "poolItemId");
  }

  async unassignedVirtualTapeScope(deviceId: string): Promise<VirtualTapeScope> {
    return (await this.virtualTapeMembershipScopes(deviceId)).unassigned;
  }

  async unassignedVirtualTapeItems(deviceId: string): Promise<ScopedItems> {
    return this.virtualTapeItemsFromScope(await this.unassignedVirtualTapeScope(deviceId));
  }

  async unresolvedVirtualTapeScope(deviceId: string): Promise<VirtualTapeScope> {
    return (await this.virtualTapeMembershipScopes(deviceId)).unresolved;
  }

  async virtualTapeMembershipScopes(deviceId: string): Promise<{ unassigned: VirtualTapeScope; unresolved: VirtualTapeScope }> {
    const properties = await this.repository.getPropertiesForItem(`data_cartridges_${deviceId}_id`);
    const unassigned: Record<string, any>[] = [];
    const unresolved: Record<string, any>[] = [];
    for (const snapshot of virtualTapeSnapshotRows(properties)) {
      const libraryCurrent = hasCurrentVtlRelation(snapshot, "logicalLibrary");
      const poolCurrent = hasCurrentVtlRelation(snapshot, "pool");
      if ((libraryCurrent && snapshot.logicalLibraryItemId) || (poolCurrent && snapshot.poolItemId)) continue;
      (libraryCurrent && poolCurrent ? unassigned : unresolved).push(snapshot);
    }
    return {
      unassigned: { deviceId, itemIds: unassigned.map(row => row.item_id), rows: unassigned },
      unresolved: { deviceId, itemIds: unresolved.map(row => row.item_id), rows: unresolved },
    };
  }

  async unresolvedVirtualTapeItems(deviceId: string): Promise<ScopedItems> {
    return this.virtualTapeItemsFromScope(await this.unresolvedVirtualTapeScope(deviceId));
  }

  async virtualTapeItems(logicalLibraryItemId: string): Promise<ScopedItems> {
    return this.virtualTapeItemsFromScope(await this.virtualTapeScope(logicalLibraryItemId));
  }

  async virtualTapePoolItems(poolItemId: string): Promise<ScopedItems> {
    return this.virtualTapeItemsFromScope(await this.virtualTapePoolScope(poolItemId));
  }

  private async virtualTapeSnapshotScope(parentItemId: string, membershipKey: VirtualTapeSnapshotMembershipKey): Promise<VirtualTapeScope> {
    const deviceId = await this.deviceIdFor(parentItemId);
    if (!deviceId) return { itemIds: [], rows: [] };

    const properties = await this.repository.getPropertiesForItem(`data_cartridges_${deviceId}_id`);
    const relation = membershipKey === "poolItemId" ? "pool" : "logicalLibrary";
    const rows = virtualTapeSnapshotRows(properties).filter(
      snapshot => hasCurrentVtlRelation(snapshot, relation) && String(snapshot[membershipKey] ?? "") === parentItemId
    );

    return { deviceId, itemIds: rows.map(row => row.item_id), rows };
  }

  private async virtualTapeItemsFromScope(scope: VirtualTapeScope): Promise<ScopedItems> {
    if (!scope.deviceId || scope.itemIds.length === 0) return { deviceId: scope.deviceId, items: [] };

    const itemIds = new Set(scope.itemIds);
    const tapes = await this.repository.findBySubsystem("data_cartridge", scope.deviceId, CYBERNETICS_VTL);
    return { deviceId: scope.deviceId, items: tapes.filter(tape => itemIds.has(tape.item_id)) };
  }

  async virtualDriveScope(logicalLibraryItemId: string): Promise<ConfigurationScope> {
    const deviceId = await this.deviceIdFor(logicalLibraryItemId);
    if (!deviceId) return { items: [], rows: [] };

    const items = await this.repository.findBySubsystem("drive", deviceId, CYBERNETICS_VTL);
    if (items.length === 0) return { deviceId, items: [], rows: [] };
    const propertiesByItem = await this.repository.getPropertiesForItems(items.map(item => item.item_id));
    const scopedItems = items.filter(item => this.logicalLibraryId(propertiesByItem[item.item_id]) === logicalLibraryItemId);
    return {
      deviceId,
      items: scopedItems,
      rows: scopedItems.map(item => mapFlatProperties(item.item_id, propertiesByItem[item.item_id] || {})),
    };
  }

  async virtualDriveItems(logicalLibraryItemId: string): Promise<ScopedItems> {
    const scope = await this.virtualDriveScope(logicalLibraryItemId);
    return scope.deviceId ? { deviceId: scope.deviceId, items: scope.items } : { items: [] };
  }

  async unassignedVirtualDriveItems(deviceId: string): Promise<ScopedItems> {
    return (await this.virtualDriveMembershipScopes(deviceId)).unassigned;
  }

  async unresolvedVirtualDriveItems(deviceId: string): Promise<ScopedItems> {
    return (await this.virtualDriveMembershipScopes(deviceId)).unresolved;
  }

  async virtualDriveMembershipScopes(deviceId: string): Promise<{ unassigned: ScopedItems; unresolved: ScopedItems }> {
    const items = await this.repository.findBySubsystem("drive", deviceId, CYBERNETICS_VTL);
    if (items.length === 0) return { unassigned: { deviceId, items: [] }, unresolved: { deviceId, items: [] } };
    const propertiesByItem = await this.repository.getPropertiesForItems(items.map(item => item.item_id));
    const unassigned: any[] = [];
    const unresolved: any[] = [];
    for (const item of items) {
      const properties = propertiesByItem[item.item_id];
      if (!hasCurrentVtlRelation(properties, "logicalLibrary")) unresolved.push(item);
      else if (!this.logicalLibraryId(properties)) unassigned.push(item);
    }
    return { unassigned: { deviceId, items: unassigned }, unresolved: { deviceId, items: unresolved } };
  }

  async physicalLibraryItems(physicalLibraryItemId: string, subsystem: "physical_tape_drive" | "physical_tape"): Promise<ScopedItems> {
    const scope = await this.physicalLibraryScope(physicalLibraryItemId, subsystem);
    return scope.deviceId ? { deviceId: scope.deviceId, items: scope.items } : { items: [] };
  }

  async physicalLibraryScope(
    physicalLibraryItemId: string,
    subsystem: "physical_tape_drive" | "physical_tape"
  ): Promise<ConfigurationScope> {
    const deviceId = await this.deviceIdFor(physicalLibraryItemId);
    if (!deviceId) return { items: [], rows: [] };

    const items = await this.repository.findBySubsystem(subsystem, deviceId, CYBERNETICS_VTL);
    if (items.length === 0) return { deviceId, items: [], rows: [] };
    const propertiesByItem = await this.repository.getPropertiesForItems(items.map(item => item.item_id));
    const scopedItems = items.filter(
      item =>
        hasCurrentVtlRelation(propertiesByItem[item.item_id], "physicalLibrary") &&
        propertiesByItem[item.item_id]?.physicalLibraryItemId === physicalLibraryItemId
    );
    return {
      deviceId,
      items: scopedItems,
      rows: scopedItems.map(item => mapFlatProperties(item.item_id, propertiesByItem[item.item_id] || {})),
    };
  }

  /**
   * OpenAPI explicitly distinguishes a physical drive outside a tape library
   * with `standaloneDrive`. Keep this view disjoint from library members so a
   * drive never appears twice in the menu tree.
   */
  async standalonePhysicalTapeDriveItems(deviceId: string): Promise<ScopedItems> {
    const items = await this.repository.findBySubsystem("physical_tape_drive", deviceId, CYBERNETICS_VTL);
    const propertiesByItem = await this.repository.getPropertiesForItems(items.map(item => item.item_id));
    return {
      deviceId,
      items: items.filter(
        item =>
          isCurrentVtlTimestamp(propertiesByItem[item.item_id]?.timestamp) &&
          mapFlatProperties(item.item_id, propertiesByItem[item.item_id] || {}).standalone === true
      ),
    };
  }

  private async deviceIdFor(itemId: string): Promise<string | undefined> {
    const item = await this.repository.getItemInfo(itemId);
    if (item?.subsystem === "device") return item.item_id;

    const parentIds = await this.repository.getParents(itemId);
    for (const parentId of parentIds) {
      const parent = await this.repository.getItemInfo(parentId);
      if (parent?.subsystem === "device") return parent.item_id;
    }
    return undefined;
  }

  private logicalLibraryId(properties: Record<string, string> | undefined): string | undefined {
    if (!hasCurrentVtlRelation(properties, "logicalLibrary")) return undefined;
    const value = properties?.logicalLibraryItemId;
    if (value === undefined || value === null) return undefined;
    const id = String(value).trim();
    return id || undefined;
  }
}
