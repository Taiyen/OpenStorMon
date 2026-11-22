/**
 * Builds VTL relationships from exact item IDs. Dynamic membership and mount
 * state come from current configuration rather than architecture parents.
 */

import { HwTypeKey } from "@const/hwTypeKey.constants";
import { TopologyBox, TopologyItem, TopologyRequest } from "@dto/pageResponse.dto";
import { ItemProperty } from "@entity/itemProperty.entity";
import { ObjectItem } from "@entity/objectItem.entity";
import { getDataSource } from "@xormon/config/dataSource";
import { Request } from "express";
import { In } from "typeorm";
import { URL } from "../../URL";
import { createTopologyBuilder } from "../../TopologyBuilder";
import { createTopologyItemBuilder } from "../../TopologyItemBuilder";
import {
  isCurrentVtlRelation,
  isCurrentVtlTimestamp,
  virtualTapeSnapshotRows,
  VTL_CURRENT_DATA_MAX_AGE_MS,
} from "../../cyberneticsvtl/helpers/CyberneticsVtlFreshness";

export type CyberneticsVtlTopologyView =
  | "library-drives"
  | "drive-mounted-tapes"
  | "cyraid-storage-disks"
  | "physical-library-drives"
  | "physical-drive-tapes"
  | "virtual-drive-physical-drives";

interface VtlCartridgeSnapshot {
  mountedDriveItemIds?: unknown;
}

interface LatestMetric {
  time?: Date;
  values: Record<string, number | undefined>;
}

interface VtlTopologyScope {
  deviceId: string;
  libraries: ObjectItem[];
  drives: ObjectItem[];
  tapes: ObjectItem[];
  raids: ObjectItem[];
  storageDisks: ObjectItem[];
  physicalLibraries: ObjectItem[];
  physicalTapeDrives: ObjectItem[];
  physicalTapes: ObjectItem[];
  cartridgeSnapshots: Map<string, VtlCartridgeSnapshot>;
  driveProperties: Map<string, Map<string, string | null>>;
  storageDiskProperties: Map<string, Map<string, string | null>>;
  physicalLibraryProperties: Map<string, Map<string, string | null>>;
  physicalTapeDriveProperties: Map<string, Map<string, string | null>>;
  physicalTapeProperties: Map<string, Map<string, string | null>>;
}

interface VtlLink {
  sourceId: string;
  targetId: string;
  role?: string;
}

const VTL_VIEW_SUBSYSTEMS: Record<CyberneticsVtlTopologyView, string[]> = {
  "library-drives": ["logicallibrary", "drive"],
  "drive-mounted-tapes": ["drive", "data_cartridge"],
  "cyraid-storage-disks": ["raid", "storage_disk"],
  "physical-library-drives": ["physical_library", "physical_tape_drive"],
  "physical-drive-tapes": ["physical_tape_drive", "physical_tape"],
  "virtual-drive-physical-drives": ["drive", "physical_tape_drive"],
};
const VTL_HW_TYPE = HwTypeKey.CYBERNETICSVTL;

export class CyberneticsVtlTopologyBuilder {
  static async build(view: CyberneticsVtlTopologyView, topologyRequest: TopologyRequest, request?: Request): Promise<TopologyBox> {
    const scope = await this.loadScope(topologyRequest, view);

    switch (view) {
      case "library-drives":
        return this.buildLibraryDrives(scope, request);
      case "drive-mounted-tapes":
        return this.buildDriveMountedTapes(scope, request);
      case "cyraid-storage-disks":
        return this.buildCyraidStorageDisks(scope, request);
      case "physical-library-drives":
        return this.buildPhysicalLibraryDrives(scope, request);
      case "physical-drive-tapes":
        return this.buildPhysicalDriveTapes(scope, request);
      case "virtual-drive-physical-drives":
        return this.buildVirtualDrivePhysicalDrives(scope, request);
    }
  }

  /** Library membership comes from the current `logicalLibraryItemId`. */
  private static async buildLibraryDrives(scope: VtlTopologyScope, request?: Request): Promise<TopologyBox> {
    const libraryById = new Map(scope.libraries.map(item => [item.item_id, item]));
    const links: VtlLink[] = [];

    for (const drive of scope.drives) {
      const libraryId = this.currentRelationshipValue(scope.driveProperties.get(drive.item_id), "logicalLibraryItemId");
      if (!libraryId || !libraryById.has(libraryId)) continue;
      links.push({ sourceId: libraryId, targetId: drive.item_id });
    }

    const linkedLibraryIds = new Set(links.map(link => link.sourceId));
    const linkedDriveIds = new Set(links.map(link => link.targetId));
    const builder = this.createBuilder(request);
    builder.addGroup(
      "Logical Libraries",
      "logicallibrary",
      scope.libraries.filter(item => linkedLibraryIds.has(item.item_id)).map(item => this.createItem(item))
    );
    builder.addGroup(
      "Virtual Tape Drives",
      "drive",
      scope.drives.filter(item => linkedDriveIds.has(item.item_id)).map(item => this.createItem(item))
    );

    for (const link of links) {
      builder.addConnection(link.sourceId, link.targetId, "logicallibrary", "drive");
    }

    builder.setOrder([["logicallibrary"], ["drive"]]);
    return builder.build();
  }

  private static async buildDriveMountedTapes(scope: VtlTopologyScope, request?: Request): Promise<TopologyBox> {
    const driveById = new Map(scope.drives.map(item => [item.item_id, item]));
    const tapeById = new Map(scope.tapes.map(item => [item.item_id, item]));
    const links: VtlLink[] = [];

    for (const [tapeId, snapshot] of scope.cartridgeSnapshots) {
      if (!tapeById.has(tapeId)) continue;
      for (const driveId of this.stringArray(snapshot.mountedDriveItemIds)) {
        if (driveById.has(driveId)) {
          links.push({ sourceId: driveId, targetId: tapeId });
        }
      }
    }

    const linkedDriveIds = new Set(links.map(link => link.sourceId));
    const linkedTapeIds = new Set(links.map(link => link.targetId));
    const builder = this.createBuilder(request);

    builder.addGroup(
      "Drives",
      "drive",
      scope.drives
        .filter(item => linkedDriveIds.has(item.item_id))
        .map(item => {
          const operation = scope.driveProperties.get(item.item_id)?.get("operation");
          const label = operation ? `${item.label} (${operation})` : item.label;
          return this.createItem(item, label);
        })
    );
    builder.addGroup(
      "Mounted Virtual Tapes",
      "data_cartridge",
      scope.tapes.filter(item => linkedTapeIds.has(item.item_id)).map(item => this.createItem(item))
    );

    for (const link of links) {
      builder.addConnection(link.sourceId, link.targetId, "drive", "data_cartridge");
    }

    builder.setOrder([["drive"], ["data_cartridge"]]);
    return builder.build();
  }

  /** RAID membership uses the documented relation saved as `raidItemId`. */
  private static async buildCyraidStorageDisks(scope: VtlTopologyScope, request?: Request): Promise<TopologyBox> {
    const raidById = new Map(scope.raids.map(item => [item.item_id, item]));
    const diskById = new Map(scope.storageDisks.map(item => [item.item_id, item]));
    const links: VtlLink[] = [];

    for (const disk of scope.storageDisks) {
      const raidProperties = scope.storageDiskProperties.get(disk.item_id);
      const raidId = this.currentRelationshipValue(raidProperties, "raidItemId");
      if (!raidId || !raidById.has(raidId) || !diskById.has(disk.item_id)) continue;
      links.push({
        sourceId: raidId,
        targetId: disk.item_id,
        role: this.currentRelationshipValue(raidProperties, "raidRole"),
      });
    }

    const capacityMetrics = await this.loadLatestMetrics(
      "metrics.metrics_cyberneticsvtl_storage_disk",
      scope.storageDisks.map(item => item.item_id),
      ["capacity_used_percent"]
    );
    const builder = this.createBuilder(request);

    builder.addGroup(
      "CYRAID Arrays",
      "raid",
      scope.raids.map(item => this.createItem(item))
    );
    builder.addGroup(
      "Disks",
      "storage_disk",
      scope.storageDisks.map(item => {
        const percent = this.storageDiskCapacityPercent(item.item_id, scope.storageDiskProperties, capacityMetrics);
        const role = this.currentRelationshipValue(scope.storageDiskProperties.get(item.item_id), "raidRole");
        const suffix = [
          role === "hot spare" ? "hot spare" : undefined,
          percent === undefined ? undefined : `${this.formatPercent(percent)} used`,
        ]
          .filter(Boolean)
          .join(" · ");
        const label = suffix ? `${item.label} (${suffix})` : item.label;
        return this.createItem(item, label);
      })
    );

    for (const link of links) {
      builder.addConnection(link.sourceId, link.targetId, "raid", "storage_disk");
    }

    builder.setOrder([["raid"], ["storage_disk"]]);
    return builder.build();
  }

  /** Physical-library membership uses the exact `physicalLibraryItemId`. */
  private static async buildPhysicalLibraryDrives(scope: VtlTopologyScope, request?: Request): Promise<TopologyBox> {
    const libraryById = new Map(scope.physicalLibraries.map(item => [item.item_id, item]));
    const links: VtlLink[] = [];

    for (const drive of scope.physicalTapeDrives) {
      const libraryId = this.currentRelationshipValue(scope.physicalTapeDriveProperties.get(drive.item_id), "physicalLibraryItemId");
      if (!libraryId || !libraryById.has(libraryId)) continue;
      links.push({ sourceId: libraryId, targetId: drive.item_id });
    }

    const slotMetrics = await this.loadLatestMetrics(
      "metrics.metrics_cyberneticsvtl_physical_library",
      scope.physicalLibraries.map(item => item.item_id),
      ["slots_used_percent"]
    );
    const builder = this.createBuilder(request);

    builder.addGroup(
      "Physical Tape Libraries",
      "physical_library",
      scope.physicalLibraries.map(item => {
        const percent = this.physicalLibrarySlotPercent(item.item_id, scope.physicalLibraryProperties, slotMetrics);
        const label = percent === undefined ? item.label : `${item.label} (${this.formatPercent(percent)} slots used)`;
        return this.createItem(item, label);
      })
    );
    builder.addGroup(
      "Physical Tape Drives",
      "physical_tape_drive",
      scope.physicalTapeDrives.map(item => this.createItem(item))
    );

    for (const link of links) {
      builder.addConnection(link.sourceId, link.targetId, "physical_library", "physical_tape_drive");
    }

    builder.setOrder([["physical_library"], ["physical_tape_drive"]]);
    return builder.build();
  }

  /** A physical-tape mount is current state, not an architecture parent. */
  private static async buildPhysicalDriveTapes(scope: VtlTopologyScope, request?: Request): Promise<TopologyBox> {
    const driveById = new Map(scope.physicalTapeDrives.map(item => [item.item_id, item]));
    const links: VtlLink[] = [];

    for (const tape of scope.physicalTapes) {
      const driveId = this.currentRelationshipValue(scope.physicalTapeProperties.get(tape.item_id), "physicalDriveItemId");
      if (!driveId || !driveById.has(driveId)) continue;
      links.push({ sourceId: driveId, targetId: tape.item_id });
    }

    const transferMetrics = await this.loadLatestMetrics(
      "metrics.metrics_cyberneticsvtl_physical_tape_drive",
      scope.physicalTapeDrives.map(item => item.item_id),
      ["data_rate"]
    );
    const linkedPhysicalDriveIds = new Set(links.map(link => link.sourceId));
    const linkedPhysicalTapeIds = new Set(links.map(link => link.targetId));
    const builder = this.createBuilder(request);

    builder.addGroup(
      "Physical Tape Drives",
      "physical_tape_drive",
      scope.physicalTapeDrives
        .filter(item => linkedPhysicalDriveIds.has(item.item_id))
        .map(item => {
          const transfer = transferMetrics.get(item.item_id)?.values.data_rate;
          const label = transfer === undefined ? item.label : `${item.label} (${this.formatRate(transfer)})`;
          return this.createItem(item, label);
        })
    );
    builder.addGroup(
      "Mounted Physical Tapes",
      "physical_tape",
      scope.physicalTapes.filter(item => linkedPhysicalTapeIds.has(item.item_id)).map(item => this.createItem(item))
    );

    for (const link of links) {
      builder.addConnection(link.sourceId, link.targetId, "physical_tape_drive", "physical_tape");
    }

    builder.setOrder([["physical_tape_drive"], ["physical_tape"]]);
    return builder.build();
  }

  /** This appliance-internal drive association is not a SAN/WWN path. */
  private static async buildVirtualDrivePhysicalDrives(scope: VtlTopologyScope, request?: Request): Promise<TopologyBox> {
    const virtualDriveById = new Map(scope.drives.map(item => [item.item_id, item]));
    const links: VtlLink[] = [];

    for (const physicalDrive of scope.physicalTapeDrives) {
      const virtualDriveId = this.currentRelationshipValue(
        scope.physicalTapeDriveProperties.get(physicalDrive.item_id),
        "virtualDriveItemId"
      );
      if (!virtualDriveId || !virtualDriveById.has(virtualDriveId)) continue;
      links.push({ sourceId: virtualDriveId, targetId: physicalDrive.item_id });
    }

    const linkedVirtualDriveIds = new Set(links.map(link => link.sourceId));
    const linkedPhysicalDriveIds = new Set(links.map(link => link.targetId));
    const builder = this.createBuilder(request);
    builder.addGroup(
      "Mapped Virtual Drives",
      "drive",
      scope.drives.filter(item => linkedVirtualDriveIds.has(item.item_id)).map(item => this.createItem(item))
    );
    builder.addGroup(
      "Mapped Physical Tape Drives",
      "physical_tape_drive",
      scope.physicalTapeDrives.filter(item => linkedPhysicalDriveIds.has(item.item_id)).map(item => this.createItem(item))
    );

    for (const link of links) {
      builder.addConnection(link.sourceId, link.targetId, "drive", "physical_tape_drive");
    }

    builder.setOrder([["drive"], ["physical_tape_drive"]]);
    return builder.build();
  }

  private static createBuilder(request?: Request) {
    const builder = createTopologyBuilder().setLimit(100);
    if (request) builder.setAcl(request);
    return builder;
  }

  private static async loadScope(topologyRequest: TopologyRequest, view: CyberneticsVtlTopologyView): Promise<VtlTopologyScope> {
    const deviceId = topologyRequest.item_id || "";
    if (!deviceId) {
      return {
        deviceId,
        libraries: [],
        drives: [],
        tapes: [],
        raids: [],
        storageDisks: [],
        physicalLibraries: [],
        physicalTapeDrives: [],
        physicalTapes: [],
        cartridgeSnapshots: new Map(),
        driveProperties: new Map(),
        storageDiskProperties: new Map(),
        physicalLibraryProperties: new Map(),
        physicalTapeDriveProperties: new Map(),
        physicalTapeProperties: new Map(),
      };
    }

    const items = await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          hw_type: VTL_HW_TYPE,
          subsystem: In(VTL_VIEW_SUBSYSTEMS[view]),
          parents: {
            parent: deviceId,
          },
        },
        relations: {
          parents: true,
          properties: true,
        },
      });

    const libraries = items.filter(item => item.subsystem === "logicallibrary");
    const drives = items.filter(item => item.subsystem === "drive");
    const tapes = items.filter(item => item.subsystem === "data_cartridge");
    const raids = items.filter(item => item.subsystem === "raid");
    const storageDisks = items.filter(item => item.subsystem === "storage_disk");
    const physicalLibraries = items.filter(item => item.subsystem === "physical_library");
    const physicalTapeDrives = items.filter(item => item.subsystem === "physical_tape_drive");
    const physicalTapes = items.filter(item => item.subsystem === "physical_tape");
    const cartridgeSnapshots =
      view === "drive-mounted-tapes" ? await this.loadCartridgeSnapshots(deviceId) : new Map<string, VtlCartridgeSnapshot>();
    const driveProperties = new Map<string, Map<string, string | null>>(drives.map(drive => [drive.item_id, this.propertyMap(drive)]));
    const storageDiskProperties = new Map<string, Map<string, string | null>>(
      storageDisks.map(disk => [disk.item_id, this.propertyMap(disk)])
    );
    const physicalLibraryProperties = new Map<string, Map<string, string | null>>(
      physicalLibraries.map(library => [library.item_id, this.propertyMap(library)])
    );
    const physicalTapeDriveProperties = new Map<string, Map<string, string | null>>(
      physicalTapeDrives.map(drive => [drive.item_id, this.propertyMap(drive)])
    );
    const physicalTapeProperties = new Map<string, Map<string, string | null>>(
      physicalTapes.map(tape => [tape.item_id, this.propertyMap(tape)])
    );

    return {
      deviceId,
      libraries,
      drives,
      tapes,
      raids,
      storageDisks,
      physicalLibraries,
      physicalTapeDrives,
      physicalTapes,
      cartridgeSnapshots,
      driveProperties,
      storageDiskProperties,
      physicalLibraryProperties,
      physicalTapeDriveProperties,
      physicalTapeProperties,
    };
  }

  private static async loadCartridgeSnapshots(deviceId: string): Promise<Map<string, VtlCartridgeSnapshot>> {
    const properties = await getDataSource()
      .getRepository(ItemProperty)
      .findBy({
        item_id: `data_cartridges_${deviceId}_id`,
        property_name: In(["data", "inventoryAvailable"]),
      });
    const rows = virtualTapeSnapshotRows(Object.fromEntries(properties.map(property => [property.property_name, property.property_value])));
    return new Map(rows.map(row => [row.item_id, row as VtlCartridgeSnapshot]));
  }

  private static propertyMap(item: ObjectItem): Map<string, string | null> {
    return new Map((item.properties || []).map(property => [property.property_name, property.property_value]));
  }

  private static createItem(item: ObjectItem, label = item.label): TopologyItem {
    const builder = createTopologyItemBuilder(label || item.item_id, item.item_id, true);
    const url = new URL().generateFromObject(item);
    if (url) builder.withUrl(url);
    return builder.build();
  }

  /**
   * Metrics are optional for topology: before the first metrics row exists,
   * structural relationships still render without fabricated zeroes.
   */
  private static async loadLatestMetrics(entityName: string, itemIds: string[], columns: string[]): Promise<Map<string, LatestMetric>> {
    const uniqueIds = [...new Set(itemIds)];
    if (uniqueIds.length === 0) return new Map();

    try {
      const repository = getDataSource().getRepository(entityName);
      const now = new Date();
      const rows = await repository
        .createQueryBuilder("metric")
        .distinctOn(["metric.item_id"])
        .select(["metric.item_id", "metric.time", ...columns.map(column => `metric.${column}`)])
        .where("metric.item_id IN (:...itemIds)", { itemIds: uniqueIds })
        .andWhere("metric.time BETWEEN :cutoff AND :now", { cutoff: new Date(now.getTime() - VTL_CURRENT_DATA_MAX_AGE_MS), now })
        .orderBy("metric.item_id", "ASC")
        .addOrderBy("metric.time", "DESC")
        .getRawMany();

      const metrics = new Map<string, LatestMetric>();
      for (const row of rows) {
        const itemId = this.stringValue(row.metric_item_id ?? row.item_id);
        if (!itemId) continue;
        const values: Record<string, number | undefined> = {};
        for (const column of columns) {
          values[column] = this.numberValue(row[`metric_${column}`] ?? row[column]);
        }

        const rawTime = row.metric_time ?? row.time;
        const time = rawTime ? new Date(rawTime) : undefined;
        metrics.set(itemId, {
          time: time && Number.isFinite(time.getTime()) ? time : undefined,
          values,
        });
      }
      return metrics;
    } catch (error) {
      console.error(`[CyberneticsVtlTopologyBuilder] Error loading latest metrics from ${entityName}:`, error);
      return new Map();
    }
  }

  private static storageDiskCapacityPercent(
    diskId: string,
    properties: Map<string, Map<string, string | null>>,
    metrics: Map<string, LatestMetric>
  ): number | undefined {
    const diskProperties = properties.get(diskId);
    const used = this.numberValue(diskProperties?.get("capacityUsed"));
    const total = this.numberValue(diskProperties?.get("capacityTotal"));
    const percent =
      this.numberValue(diskProperties?.get("capacityUsedPercent")) ??
      (used !== undefined && used >= 0 && total !== undefined && total > 0 ? (used / total) * 100 : undefined);
    return this.currentPercent(diskProperties?.get("timestamp"), percent, metrics.get(diskId), "capacity_used_percent");
  }

  private static physicalLibrarySlotPercent(
    libraryId: string,
    properties: Map<string, Map<string, string | null>>,
    metrics: Map<string, LatestMetric>
  ): number | undefined {
    const libraryProperties = properties.get(libraryId);
    const used = this.numberValue(libraryProperties?.get("occupiedSlots"));
    const total = this.numberValue(libraryProperties?.get("totalSlots"));
    const percent = used !== undefined && used >= 0 && total !== undefined && total > 0 ? (used / total) * 100 : undefined;
    return this.currentPercent(libraryProperties?.get("timestamp"), percent, metrics.get(libraryId), "slots_used_percent");
  }

  private static currentPercent(
    timestamp: string | null | undefined,
    percent: number | undefined,
    metric: LatestMetric | undefined,
    key: string
  ): number | undefined {
    const propertyTime = isCurrentVtlTimestamp(timestamp) ? new Date(timestamp).getTime() : undefined;
    const metricTime = isCurrentVtlTimestamp(metric?.time) ? metric.time.getTime() : undefined;
    const value =
      propertyTime !== undefined && (metricTime === undefined || propertyTime > metricTime)
        ? percent
        : metricTime !== undefined
          ? metric.values[key]
          : undefined;
    return value === undefined ? undefined : this.clampPercent(value);
  }

  private static stringArray(value: unknown): string[] {
    if (Array.isArray(value)) {
      return value.map(item => this.stringValue(item)).filter((item): item is string => Boolean(item));
    }
    return [];
  }

  private static stringValue(value: unknown): string | undefined {
    if (value === undefined || value === null) return undefined;
    const normalized = String(value).trim();
    return normalized || undefined;
  }

  /** Dynamic relationships are current-state data, not durable architecture. */
  private static currentRelationshipValue(properties: Map<string, string | null> | undefined, key: string): string | undefined {
    if (!properties) return undefined;
    const availabilityKey: Record<string, string> = {
      logicalLibraryItemId: "logicalLibraryRelationCurrent",
      raidItemId: "raidRelationCurrent",
      raidRole: "raidRelationCurrent",
      physicalLibraryItemId: "physicalLibraryRelationCurrent",
      virtualDriveItemId: "virtualDriveRelationCurrent",
      physicalTapeItemId: "physicalTapeRelationCurrent",
      physicalDriveItemId: "physicalDriveRelationCurrent",
      virtualTapeItemId: "virtualTapeRelationCurrent",
    };
    const marker = availabilityKey[key];
    if (!marker || !isCurrentVtlRelation(properties.get("timestamp"), properties.get(marker))) return undefined;
    return this.stringValue(properties.get(key));
  }

  private static numberValue(value: unknown): number | undefined {
    if (value === undefined || value === null || value === "") return undefined;
    const number = Number(value);
    return Number.isFinite(number) ? number : undefined;
  }

  private static clampPercent(value: number): number {
    return Math.min(100, Math.max(0, value));
  }

  private static formatPercent(value: number): string {
    return `${Math.round(value * 100) / 100}%`;
  }

  private static formatRate(value: number): string {
    const absolute = Math.max(0, value);
    const units = ["B/s", "kB/s", "MB/s", "GB/s", "TB/s"];
    let unitIndex = 0;
    let scaled = absolute;
    while (scaled >= 1000 && unitIndex < units.length - 1) {
      scaled /= 1000;
      unitIndex += 1;
    }
    return `${Math.round(scaled * 100) / 100} ${units[unitIndex]}`;
  }
}
