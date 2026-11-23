import { TapeArchitectureItem, TapeLibraryData } from "../../tape-core/interfaces/TapeTypes";
import { ConfigurationOutput, CyberneticsVtlDataContext, MetricItems } from "../helpers/CyberneticsVtlDataContext";
import {
  CyberneticsVtlComponentHandler,
  CyberneticsVtlComponentType,
  CyberneticsVtlHealthStatus,
  CyberneticsVtlPerformanceSubsystem,
} from "./CyberneticsVtlComponentHandler";

export class CyberneticsVtlLogicalLibraryHandler implements CyberneticsVtlComponentHandler {
  readonly componentType: CyberneticsVtlComponentType = "logicallibraries";
  readonly performanceSubsystem: CyberneticsVtlPerformanceSubsystem = "logicallibrary";

  constructor(private readonly context: CyberneticsVtlDataContext) {}

  validateData(data: TapeLibraryData): boolean {
    return data !== null && data !== undefined;
  }

  processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): ConfigurationOutput {
    const { rawData, values, index: dataIndex } = this.context;
    const isoTimestamp = new Date(timestamp * 1000).toISOString();
    const result: ConfigurationOutput = {};

    for (const library of rawData.libraries) {
      const libraryDrives = dataIndex.drivesForVirtualLibrary(library);
      const normalSlots = values.nonNegativeNumber(library.slots?.normal?.qty);
      const importExportSlots = values.nonNegativeNumber(library.slots?.importExport?.qty);
      result[dataIndex.libraryItemId(library)] = {
        timestamp: isoTimestamp,
        type: "logical_library",
        id: library.id,
        uuid: library.uuid,
        name: library.name,
        serialNumber: library.serialNumber,
        totalSlots: normalSlots !== undefined && importExportSlots !== undefined ? normalSlots + importExportSlots : null,
        normalSlots: normalSlots ?? null,
        importExportSlots: importExportSlots ?? null,
        totalDrives: values.hasLibraryDriveInfo(library) ? libraryDrives.length || values.asArray(library.drives?.info).length : null,
        totalTapes: values.nonNegativeNumber(library.tapes?.qty) ?? null,
        physicalTapes: values.nonNegativeNumber(library.tapes?.physical?.qty) ?? null,
      };
    }

    return result;
  }

  getArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[] {
    const { rawData, index: dataIndex } = this.context;
    const logicalLibrariesGroupId = `logicallibraries_${hostcfgId}_id`;
    const items: TapeArchitectureItem[] = [];

    items.push({
      hostcfg_id: hostcfgId,
      hw_type: hwType,
      item_id: logicalLibrariesGroupId,
      label: `Logical Libraries (${rawData.libraries.length})`,
      parents: [hostcfgId],
      subsystem: "logicallibraries",
    });

    for (const library of rawData.libraries) {
      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: dataIndex.libraryItemId(library),
        label: library.name || `Library ${library.id}`,
        parents: [hostcfgId, logicalLibrariesGroupId],
        subsystem: "logicallibrary",
      });
    }

    return items;
  }

  generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): MetricItems {
    const { rawData, values, logger, index: dataIndex } = this.context;
    const completeDriveMounts = dataIndex.hasCompleteVirtualDriveMounts();
    const result: MetricItems = {};

    for (const library of rawData.libraries) {
      const libraryDrives = dataIndex.drivesForVirtualLibrary(library);
      const libraryTapes = dataIndex.tapesForVirtualLibrary(library);
      const libraryMetrics: Record<string, number> = {};
      const reportedTapes = values.nonNegativeNumber(library.tapes?.qty);
      if (reportedTapes !== undefined) libraryMetrics.tapes_total = reportedTapes;

      // An empty drive list is valid; an omitted list is unknown.
      if (values.hasLibraryDriveInfo(library)) {
        libraryMetrics.drives_total = libraryDrives.length || values.asArray(library.drives?.info).length;
        if (completeDriveMounts && libraryDrives.every(drive => values.driveHasCartridge(drive) !== undefined)) {
          libraryMetrics.drives_with_cartridge = libraryDrives.filter(drive => values.driveHasCartridge(drive)).length;
        }
      }

      const libraryRead = values.speedBytes(library.drives?.stats?.all?.read);
      const libraryWrite = values.speedBytes(library.drives?.stats?.all?.write);
      if (libraryRead !== undefined) libraryMetrics.read = libraryRead;
      if (libraryWrite !== undefined) libraryMetrics.write = libraryWrite;
      if (libraryRead !== undefined && libraryWrite !== undefined) {
        libraryMetrics.data_rate = libraryRead + libraryWrite;
      } else {
        logger.debug(`Combined library throughput omitted because read/write stats are incomplete for ${library.id}`, 1);
      }

      // Missing tape membership is unknown; an empty list is a valid zero.
      if (libraryTapes !== undefined) {
        const capacityTotal = values.sumIfComplete(libraryTapes.map(tape => values.toOptionalNumber(tape.capacity?.max)));
        const capacityUsed = values.sumIfComplete(libraryTapes.map(tape => values.toOptionalNumber(tape.capacity?.used)));
        const capacityFree = values.sumIfComplete(libraryTapes.map(tape => values.toOptionalNumber(tape.capacity?.free)));
        const capacityPreallocated = values.sumIfComplete(libraryTapes.map(tape => values.toOptionalNumber(tape.capacity?.preallocated)));
        if (capacityTotal !== undefined) libraryMetrics.capacity_total = capacityTotal;
        if (capacityUsed !== undefined) libraryMetrics.capacity_used = capacityUsed;
        if (capacityFree !== undefined) libraryMetrics.capacity_free = capacityFree;
        if (capacityPreallocated !== undefined) libraryMetrics.capacity_preallocated = capacityPreallocated;
        const usedPercent = values.capacityUsedPercentIfKnown(capacityUsed, capacityTotal);
        if (usedPercent !== undefined) libraryMetrics.capacity_used_percent = usedPercent;
        libraryMetrics.tapes_total = libraryTapes.length;
      }

      if (Object.keys(libraryMetrics).length > 0) {
        result[dataIndex.libraryItemId(library)] = {
          [timestamp]: libraryMetrics,
        };
      }
    }

    return result;
  }

  generateHealthStatus(data: TapeLibraryData, hostcfgId: string): CyberneticsVtlHealthStatus[] {
    const { rawData, index: dataIndex } = this.context;
    const applianceLocation = "Virtual Tape Library";

    // Virtual libraries have no operational status in the API.
    return rawData.libraries.map(library => ({
      name: library.name || `Library ${library.id}`,
      item_id: dataIndex.libraryItemId(library),
      status: "unknown",
      location: applianceLocation,
      data: "Operational health is not reported by the API",
    }));
  }
}
