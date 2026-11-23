import { TapeArchitectureItem, TapeLibraryData } from "../../tape-core/interfaces/TapeTypes";
import { ConfigurationOutput, CyberneticsVtlDataContext, MetricItems } from "../helpers/CyberneticsVtlDataContext";
import {
  CyberneticsVtlComponentHandler,
  CyberneticsVtlComponentType,
  CyberneticsVtlHealthStatus,
  CyberneticsVtlPerformanceSubsystem,
} from "./CyberneticsVtlComponentHandler";

export class CyberneticsVtlStorageDiskHandler implements CyberneticsVtlComponentHandler {
  readonly componentType: CyberneticsVtlComponentType = "storage_disks";
  readonly performanceSubsystem: CyberneticsVtlPerformanceSubsystem = "storage_disk";

  constructor(private readonly context: CyberneticsVtlDataContext) {}

  validateData(data: TapeLibraryData): boolean {
    return data !== null && data !== undefined;
  }

  processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): ConfigurationOutput {
    const { rawData, values, index: dataIndex } = this.context;
    const isoTimestamp = new Date(timestamp * 1000).toISOString();
    const result: ConfigurationOutput = {};

    for (const disk of rawData.storageDisks) {
      const raidRelation = dataIndex.raidRelationForStorageDisk(disk);
      const raid = raidRelation?.raid;
      const memberRaidId = values.toOptionalNumber(disk.raid?.id);
      const spareRaidId = values.toOptionalNumber(disk.spare?.raid?.id);
      const raidKnown =
        raid !== undefined
          ? dataIndex.endpointsAvailable("/devices/physical/raids")
          : memberRaidId !== undefined && memberRaidId < 0 && (spareRaidId === undefined || spareRaidId < 0);
      result[dataIndex.storageDiskItemId(disk)] = {
        timestamp: isoTimestamp,
        type: "physical_storage_disk",
        id: disk.id,
        name: dataIndex.storageDiskLabel(disk),
        longName: disk.longName,
        serialNumber: disk.serialNumber,
        model: disk.model,
        firmwareVersion: disk.firmwareVersion,
        location: disk.location,
        diskType: values.formatOptionalStatus(disk.type),
        status: values.diskStatusLabel(disk) || "unknown",
        raidName: dataIndex.relationshipValue(raid && dataIndex.raidLabel(raid), raidKnown),
        raidItemId: dataIndex.relationshipValue(raid && dataIndex.raidItemId(raid), raidKnown),
        raidRole: dataIndex.relationshipValue(raidRelation?.role, raidKnown),
        raidRelationCurrent: raidKnown,
        rotational: values.optionalBoolean(disk.flags?.rotational) ?? null,
        hotPluggable: values.optionalBoolean(disk.flags?.hotPluggable) ?? null,
        responding: values.optionalBoolean(disk.flags?.responding) ?? null,
        enclosureId: values.toOptionalNumber(disk.enclosure?.id),
        enclosureSlot: values.toOptionalNumber(disk.enclosure?.slot),
        filesystem: values.formatOptionalStatus(disk.filesystem?.type),
        smartTemperature: values.smartTemperature(disk) ?? null,
        // Used by topology before the first metric row is available.
        capacityTotal: values.toOptionalNumber(disk.capacity?.max) ?? null,
        capacityUsed: values.toOptionalNumber(disk.capacity?.used) ?? null,
        capacityFree: values.toOptionalNumber(disk.capacity?.free) ?? null,
        capacityUsedPercent:
          values.toOptionalNumber(disk.capacity?.pctUsed) ??
          values.capacityUsedPercentIfKnown(values.toOptionalNumber(disk.capacity?.used), values.toOptionalNumber(disk.capacity?.max)) ??
          null,
      };
    }

    return result;
  }

  getArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[] {
    const { rawData, index: dataIndex } = this.context;
    const storageDisksGroupId = `storage_disks_${hostcfgId}_id`;
    const items: TapeArchitectureItem[] = [];

    if (rawData.storageDisks.length > 0 || rawData.raids.length > 0) {
      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: storageDisksGroupId,
        label: `Physical Disk Storage (${rawData.storageDisks.length})`,
        parents: [hostcfgId],
        subsystem: "storage_disks",
      });

      for (const disk of rawData.storageDisks) {
        items.push({
          hostcfg_id: hostcfgId,
          hw_type: hwType,
          item_id: dataIndex.storageDiskItemId(disk),
          label: dataIndex.storageDiskLabel(disk),
          parents: [hostcfgId, storageDisksGroupId],
          subsystem: "storage_disk",
        });
      }
    }

    return items;
  }

  generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): MetricItems {
    const { rawData, values, index: dataIndex } = this.context;
    const result: MetricItems = {};

    for (const disk of rawData.storageDisks) {
      const metrics = this.context.physicalStorageMetrics(disk, dataIndex.storageDiskItemId(disk));
      const temperature = values.smartTemperature(disk);
      if (temperature !== undefined) {
        metrics.temperature = temperature;
      }

      if (Object.keys(metrics).length > 0) {
        result[dataIndex.storageDiskItemId(disk)] = {
          [timestamp]: metrics,
        };
      }
    }

    return result;
  }

  generateHealthStatus(data: TapeLibraryData, hostcfgId: string): CyberneticsVtlHealthStatus[] {
    const { rawData, values, index: dataIndex } = this.context;
    const applianceLocation = "Virtual Tape Library";

    // Unknown optional component status does not affect appliance health.
    return rawData.storageDisks.map(disk => {
      const health = values.storageDiskHealth(disk);
      const raid = dataIndex.raidForStorageDisk(disk);
      return {
        name: dataIndex.storageDiskLabel(disk),
        item_id: dataIndex.storageDiskItemId(disk),
        status: health.status,
        location: values.healthLocation(applianceLocation, disk.location, raid?.location, raid && dataIndex.raidLabel(raid)),
        data: [health.detail, values.capacityPercentLabel(disk.capacity)].filter(Boolean).join(" • "),
      };
    });
  }
}
