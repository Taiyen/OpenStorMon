import { TapeArchitectureItem, TapeLibraryData } from "../../tape-core/interfaces/TapeTypes";
import { ConfigurationItem, ConfigurationOutput, CyberneticsVtlDataContext, MetricItems } from "../helpers/CyberneticsVtlDataContext";
import {
  CyberneticsVtlComponentHandler,
  CyberneticsVtlComponentType,
  CyberneticsVtlHealthStatus,
  CyberneticsVtlPerformanceSubsystem,
} from "./CyberneticsVtlComponentHandler";

export class CyberneticsVtlDataCartridgeHandler implements CyberneticsVtlComponentHandler {
  readonly componentType: CyberneticsVtlComponentType = "data_cartridges";
  readonly performanceSubsystem: CyberneticsVtlPerformanceSubsystem = "data_cartridge";

  constructor(private readonly context: CyberneticsVtlDataContext) {}

  validateData(data: TapeLibraryData): boolean {
    return data !== null && data !== undefined;
  }

  processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): ConfigurationOutput {
    const { rawData, values, index: dataIndex } = this.context;
    const isoTimestamp = new Date(timestamp * 1000).toISOString();
    const driveMountsKnown = dataIndex.hasCompleteVirtualDriveMounts();
    const result: ConfigurationOutput = {};
    const cartridges: Record<string, ConfigurationItem> = {};

    for (const tape of rawData.tapes) {
      const logicalLibrary = dataIndex.virtualLibraryForTape(tape);
      const pool = dataIndex.poolForTape(tape);
      const mountedDrives = dataIndex.mountedDrivesForTape(tape);
      const libraryIndex = values.toOptionalNumber(tape.indexes?.virtualLibrary);
      const libraryKnown = logicalLibrary !== undefined || (libraryIndex !== undefined && libraryIndex < 0);
      const poolKnown =
        pool !== undefined ||
        tape.pool === null ||
        (typeof tape.pool === "object" && tape.pool?.uuid === null && tape.pool?.id == null && !tape.pool?.name);
      cartridges[dataIndex.tapeItemId(tape)] = {
        timestamp: isoTimestamp,
        type: "virtual_tape",
        name: tape.name,
        volumeTag: tape.volumeTag,
        status: values.virtualTapeStatus(tape),
        pool: dataIndex.poolName(dataIndex.poolReferenceForTape(tape)),
        logicalLibrary: logicalLibrary?.name,
        logicalLibraryItemId: dataIndex.relationshipValue(logicalLibrary && dataIndex.libraryItemId(logicalLibrary), libraryKnown),
        poolItemId: dataIndex.relationshipValue(pool && dataIndex.poolItemId(pool), poolKnown),
        logicalLibraryRelationCurrent: libraryKnown,
        poolRelationCurrent: poolKnown,
        mountedDriveItemIds: driveMountsKnown ? mountedDrives.map(drive => dataIndex.driveItemId(drive)) : undefined,
        mountedDrive: driveMountsKnown ? mountedDrives.map(drive => drive.name || `Drive ${drive.id}`).join(", ") || undefined : undefined,
        capacityTotal: values.toOptionalNumber(tape.capacity?.max),
        capacityUsed: values.toOptionalNumber(tape.capacity?.used),
        capacityFree: values.toOptionalNumber(tape.capacity?.free),
        capacityPreallocated: values.toOptionalNumber(tape.capacity?.preallocated),
        compressionRatio: values.optionalCompressionRatio(tape),
        dedupeRatio: values.toOptionalNumber(tape.dedupe?.ratio),
      };
    }

    result[`data_cartridges_${hostcfgId}_id`] = dataIndex.isVirtualTapeInventoryAvailable()
      ? { data: cartridges, inventoryAvailable: true, timestamp: isoTimestamp }
      : { inventoryAvailable: false };

    return result;
  }

  getArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[] {
    const { rawData, index: dataIndex } = this.context;
    const logicalLibrariesGroupId = `logicallibraries_${hostcfgId}_id`;
    const poolsGroupId = `pools_${hostcfgId}_id`;
    const items: TapeArchitectureItem[] = [];
    const cartridgesGroupId = `data_cartridges_${hostcfgId}_id`;
    const tapeInventoryAvailable = dataIndex.isVirtualTapeInventoryAvailable();

    items.push({
      hostcfg_id: hostcfgId,
      hw_type: hwType,
      item_id: cartridgesGroupId,
      label: tapeInventoryAvailable ? `Virtual Tapes (${data.media.length})` : "Virtual Tapes (data unavailable)",
      parents: [hostcfgId],
      subsystem: "data_cartridges",
    });

    for (const tape of rawData.tapes) {
      const library = dataIndex.virtualLibraryForTape(tape);
      const pool = dataIndex.poolForTape(tape);
      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: dataIndex.tapeItemId(tape),
        label: tape.volumeTag || tape.name || `Tape ${tape.id}`,
        parents: [
          hostcfgId,
          cartridgesGroupId,
          ...(library ? [logicalLibrariesGroupId, dataIndex.libraryItemId(library)] : []),
          ...(pool ? [poolsGroupId, dataIndex.poolItemId(pool)] : []),
        ],
        subsystem: "data_cartridge",
      });
    }

    return items;
  }

  generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): MetricItems {
    const { rawData, values, logger, index: dataIndex } = this.context;
    const completeDriveMounts = dataIndex.hasCompleteVirtualDriveMounts();
    const result: MetricItems = {};

    for (const tape of rawData.tapes) {
      const mountedDrives = dataIndex.mountedDrivesForTape(tape);
      const capacityTotal = values.toOptionalNumber(tape.capacity?.max);
      const capacityUsed = values.toOptionalNumber(tape.capacity?.used);
      const capacityFree = values.toOptionalNumber(tape.capacity?.free);
      const capacityPreallocated = values.toOptionalNumber(tape.capacity?.preallocated);
      const tapeMetrics: Record<string, number> = {};
      if (capacityTotal !== undefined) tapeMetrics.capacity_total = capacityTotal;
      if (capacityUsed !== undefined) tapeMetrics.capacity_used = capacityUsed;
      if (capacityFree !== undefined) tapeMetrics.capacity_free = capacityFree;
      if (capacityPreallocated !== undefined) tapeMetrics.capacity_preallocated = capacityPreallocated;
      const usedPercent = values.capacityUsedPercentIfKnown(capacityUsed, capacityTotal);
      if (usedPercent !== undefined) tapeMetrics.capacity_used_percent = usedPercent;
      const tapeCompressionRatio = values.optionalCompressionRatio(tape);
      if (tapeCompressionRatio !== undefined) tapeMetrics.compression_ratio = tapeCompressionRatio;
      const tapeDedupeRatio = values.toOptionalNumber(tape.dedupe?.ratio);
      if (tapeDedupeRatio !== undefined) tapeMetrics.dedupe_ratio = tapeDedupeRatio;

      // No mount is idle; incomplete mounted-drive stats are unknown.
      const reportedDrive = values.toOptionalNumber(tape.indexes?.virtualTapeDrive);
      const mountConsistent =
        mountedDrives.length > 0 || ((reportedDrive === undefined || reportedDrive < 0) && tape.flags?.activity?.mounted !== true);
      if (completeDriveMounts && mountConsistent) {
        const mountedDriveRead = values.sumIfComplete(mountedDrives.map(drive => values.speedBytes(drive.stats?.read)));
        const mountedDriveWrite = values.sumIfComplete(mountedDrives.map(drive => values.speedBytes(drive.stats?.write)));
        if (mountedDriveRead !== undefined) tapeMetrics.mounted_drive_read = mountedDriveRead;
        if (mountedDriveWrite !== undefined) tapeMetrics.mounted_drive_write = mountedDriveWrite;
        if (mountedDriveRead !== undefined && mountedDriveWrite !== undefined) {
          tapeMetrics.mounted_drive_data_rate = mountedDriveRead + mountedDriveWrite;
        }
      }
      if (tapeMetrics.mounted_drive_data_rate === undefined) {
        logger.debug(`Mounted-drive throughput omitted because detail stats are unavailable for tape ${tape.id}`, 1);
      }

      result[dataIndex.tapeItemId(tape)] = {
        [timestamp]: tapeMetrics,
      };
    }

    return result;
  }

  generateHealthStatus(data: TapeLibraryData, hostcfgId: string): CyberneticsVtlHealthStatus[] {
    const { rawData, values, index: dataIndex } = this.context;
    const applianceLocation = "Virtual Tape Library";

    // Publish recovery too; the health page lists only media requiring attention.
    const virtualTapeStatuses = rawData.tapes.map(tape => {
      const attention = Object.entries(tape.flags?.attention || {})
        .filter(([, enabled]) => enabled === true)
        .map(([name]) => name);
      const unreadable = tape.flags?.readable === false;
      const detail = [unreadable ? "not readable" : undefined, attention.length > 0 ? `attention: ${attention.join(", ")}` : undefined]
        .filter(Boolean)
        .join(" • ");
      return {
        name: tape.volumeTag || tape.name || `Virtual Tape ${tape.id ?? "unknown"}`,
        item_id: dataIndex.tapeItemId(tape),
        status: unreadable || attention.length > 0 ? "warning" : tape.flags?.readable === true ? "ok" : "unknown",
        location: values.healthLocation(applianceLocation, dataIndex.poolName(dataIndex.poolReferenceForTape(tape))),
        data: detail || (tape.flags?.readable === true ? "readable" : "readability not reported"),
      };
    });

    return virtualTapeStatuses;
  }
}
