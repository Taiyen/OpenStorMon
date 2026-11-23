import { TapeArchitectureItem, TapeLibraryData } from "../../tape-core/interfaces/TapeTypes";
import { ConfigurationOutput, CyberneticsVtlDataContext, MetricItems } from "../helpers/CyberneticsVtlDataContext";
import {
  CyberneticsVtlComponentHandler,
  CyberneticsVtlComponentType,
  CyberneticsVtlHealthStatus,
  CyberneticsVtlPerformanceSubsystem,
} from "./CyberneticsVtlComponentHandler";

export class CyberneticsVtlPhysicalLibraryHandler implements CyberneticsVtlComponentHandler {
  readonly componentType: CyberneticsVtlComponentType = "physical_libraries";
  readonly performanceSubsystem: CyberneticsVtlPerformanceSubsystem = "physical_library";

  constructor(private readonly context: CyberneticsVtlDataContext) {}

  validateData(data: TapeLibraryData): boolean {
    return data !== null && data !== undefined;
  }

  processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): ConfigurationOutput {
    const { rawData, values, index: dataIndex } = this.context;
    const isoTimestamp = new Date(timestamp * 1000).toISOString();
    const result: ConfigurationOutput = {};

    for (const library of rawData.physicalLibraries) {
      const health = this.context.physicalLibraryHealth(library);
      const virtualLibrary = dataIndex.virtualLibraryForPhysicalLibrary(library);
      const slotMetrics = this.context.physicalLibraryMetrics(library);

      result[dataIndex.physicalLibraryItemId(library)] = {
        timestamp: isoTimestamp,
        type: "physical_tape_library",
        id: library.id,
        name: dataIndex.physicalLibraryLabel(library),
        model: library.model,
        firmwareVersion: library.firmwareVersion,
        serialNumber: library.serialNumber,
        status: health.status,
        statusDetail: health.detail,
        mode: values.formatOptionalStatus(library.status?.mode) ?? null,
        totalTapes: slotMetrics.tapes_total ?? null,
        totalDrives: slotMetrics.drives_total ?? null,
        normalSlots: slotMetrics.slots_normal ?? null,
        importExportSlots: slotMetrics.slots_import_export ?? null,
        totalSlots: slotMetrics.slots_total ?? null,
        occupiedSlots: slotMetrics.slots_used ?? null,
        logicalLibrary: dataIndex.relationshipValue(
          virtualLibrary && (virtualLibrary.name || `Logical Library ${virtualLibrary.id}`),
          dataIndex.relationshipKnown(library.virtualLibraryIndex, virtualLibrary, "/devices/virtual/libraries")
        ),
        logicalLibraryItemId: dataIndex.relationshipValue(
          virtualLibrary && dataIndex.libraryItemId(virtualLibrary),
          dataIndex.relationshipKnown(library.virtualLibraryIndex, virtualLibrary, "/devices/virtual/libraries")
        ),
        logicalLibraryRelationCurrent: dataIndex.relationshipKnown(
          library.virtualLibraryIndex,
          virtualLibrary,
          "/devices/virtual/libraries"
        ),
        autoLoader: values.optionalBoolean(library.status?.flags?.autoloader) ?? null,
        autoCache: values.optionalBoolean(library.status?.flags?.autoCache) ?? null,
        mapEnabled: values.optionalBoolean(library.status?.flags?.mapEnabled) ?? null,
        offloadsEnabled: values.optionalBoolean(library.status?.flags?.offloadsEnabled) ?? null,
        responding: values.optionalBoolean(library.status?.flags?.responding) ?? null,
      };
    }

    return result;
  }

  getArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[] {
    const { rawData, index: dataIndex } = this.context;
    const physicalLibrariesGroupId = `physical_libraries_${hostcfgId}_id`;
    const items: TapeArchitectureItem[] = [];

    // Only library ancestry is indexed; mount relationships remain dynamic.
    if (rawData.physicalLibraries.length > 0) {
      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: physicalLibrariesGroupId,
        label: `Physical Tape Libraries (${rawData.physicalLibraries.length})`,
        parents: [hostcfgId],
        subsystem: "physical_libraries",
      });
      for (const library of rawData.physicalLibraries) {
        items.push({
          hostcfg_id: hostcfgId,
          hw_type: hwType,
          item_id: dataIndex.physicalLibraryItemId(library),
          label: dataIndex.physicalLibraryLabel(library),
          parents: [hostcfgId, physicalLibrariesGroupId],
          subsystem: "physical_library",
        });
      }
    }

    return items;
  }

  generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): MetricItems {
    const { rawData, index: dataIndex } = this.context;
    const result: MetricItems = {};

    for (const library of rawData.physicalLibraries) {
      const metrics = this.context.physicalLibraryMetrics(library);
      if (Object.keys(metrics).length > 0) {
        result[dataIndex.physicalLibraryItemId(library)] = {
          [timestamp]: metrics,
        };
      }
    }

    return result;
  }

  generateHealthStatus(data: TapeLibraryData, hostcfgId: string): CyberneticsVtlHealthStatus[] {
    const { rawData, values, index: dataIndex } = this.context;
    const applianceLocation = "Virtual Tape Library";
    return rawData.physicalLibraries.map(library => {
      const health = this.context.physicalLibraryHealth(library);
      const virtualLibrary = dataIndex.virtualLibraryForPhysicalLibrary(library);
      return {
        name: dataIndex.physicalLibraryLabel(library),
        item_id: dataIndex.physicalLibraryItemId(library),
        status: health.status,
        location: values.healthLocation(applianceLocation, library.location, virtualLibrary?.name),
        data: health.detail,
      };
    });
  }
}
