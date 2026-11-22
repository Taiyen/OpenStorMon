import { TapeArchitectureItem, TapeLibraryData } from "../../tape-core/interfaces/TapeTypes";
import { ConfigurationOutput, CyberneticsVtlDataContext, MetricItems } from "../helpers/CyberneticsVtlDataContext";
import {
  CyberneticsVtlComponentHandler,
  CyberneticsVtlComponentType,
  CyberneticsVtlHealthStatus,
  CyberneticsVtlPerformanceSubsystem,
} from "./CyberneticsVtlComponentHandler";

export class CyberneticsVtlPhysicalTapeHandler implements CyberneticsVtlComponentHandler {
  readonly componentType: CyberneticsVtlComponentType = "physical_tapes";
  readonly performanceSubsystem: CyberneticsVtlPerformanceSubsystem = "physical_tape";

  constructor(private readonly context: CyberneticsVtlDataContext) {}

  validateData(data: TapeLibraryData): boolean {
    return data !== null && data !== undefined;
  }

  processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): ConfigurationOutput {
    const { rawData, values, index: dataIndex } = this.context;
    const isoTimestamp = new Date(timestamp * 1000).toISOString();
    const result: ConfigurationOutput = {};

    for (const physicalTape of rawData.physicalTapes) {
      const health = this.context.physicalTapeHealth(physicalTape);
      const physicalLibrary = dataIndex.physicalLibraryForTape(physicalTape);
      const physicalDrive = dataIndex.physicalTapeDriveForTape(physicalTape);
      const virtualTape = dataIndex.virtualTapeForPhysicalTape(physicalTape);
      const libraryKnown = dataIndex.relationshipKnown(physicalTape.library?.id, physicalLibrary, "/devices/physical/libraries");
      const driveKnown = dataIndex.relationshipKnown(physicalTape.indexes?.physicalDrive, physicalDrive, "/devices/physical/tape/drives");
      const virtualTapeKnown = dataIndex.relationshipKnown(physicalTape.vtId, virtualTape, "/devices/virtual/tapes");
      result[dataIndex.physicalTapeItemId(physicalTape)] = {
        timestamp: isoTimestamp,
        type: "physical_tape",
        id: physicalTape.id,
        name: dataIndex.physicalTapeLabel(physicalTape),
        volumeTag: physicalTape.volumeTag,
        serialNumber: physicalTape.medium?.serialNumber,
        manufacturer: physicalTape.medium?.manufacturer,
        cleaningTape: values.optionalBoolean(physicalTape.medium?.cleaningTape) ?? null,
        status: health.status,
        statusDetail: health.detail,
        inSync: values.optionalBoolean(physicalTape.inSync) ?? null,
        writeProtected: values.optionalBoolean(physicalTape.writeProtected) ?? null,
        accessible: values.optionalBoolean(physicalTape.accessible?.status) ?? null,
        waitForWrite: values.optionalBoolean(physicalTape.waitForWrite) ?? null,
        compressionAlgorithm: values.toOptionalNumber(physicalTape.compressionAlgorithm),
        encryptionKeyBits: values.toOptionalNumber(physicalTape.encryptionKeyBits),
        homeElementType: values.toOptionalNumber(physicalTape.homeElement?.etype),
        homeElementIndex: values.toOptionalNumber(physicalTape.homeElement?.idx),
        returnElementType: values.toOptionalNumber(physicalTape.returnElement?.etype),
        returnElementIndex: values.toOptionalNumber(physicalTape.returnElement?.idx),
        loadCount: values.nonNegativeNumber(physicalTape.loadCount) ?? null,
        mediumError: values.optionalBoolean(physicalTape.error?.medium) ?? null,
        otherError: values.optionalBoolean(physicalTape.error?.other) ?? null,
        physicalLibrary: dataIndex.relationshipValue(
          physicalLibrary
            ? dataIndex.physicalLibraryLabel(physicalLibrary)
            : values.toOptionalNumber(physicalTape.library?.id) < 0
              ? undefined
              : (physicalTape.library?.name ?? undefined),
          libraryKnown
        ),
        physicalDrive: dataIndex.relationshipValue(physicalDrive && dataIndex.physicalTapeDriveLabel(physicalDrive), driveKnown),
        virtualTape: dataIndex.relationshipValue(
          virtualTape && (virtualTape.volumeTag || virtualTape.name || `Virtual Tape ${virtualTape.id}`),
          virtualTapeKnown
        ),
        lastOffloadVirtualTape: physicalTape.lastOffload?.vtName,
        lastOffloadVirtualBytes: values.toOptionalNumber(physicalTape.lastOffload?.vtUserBytes),
        lastOffloadPhysicalBytes: values.toOptionalNumber(physicalTape.lastOffload?.ptUserBytes),
        capacityTotal: values.toOptionalNumber(physicalTape.capacity?.max),
        capacityUsed: values.toOptionalNumber(physicalTape.capacity?.used),
        capacityFree: values.toOptionalNumber(physicalTape.capacity?.free),
        physicalLibraryItemId: dataIndex.relationshipValue(
          physicalLibrary && dataIndex.physicalLibraryItemId(physicalLibrary),
          libraryKnown
        ),
        physicalDriveItemId: dataIndex.relationshipValue(physicalDrive && dataIndex.physicalTapeDriveItemId(physicalDrive), driveKnown),
        virtualTapeItemId: dataIndex.relationshipValue(virtualTape && dataIndex.tapeItemId(virtualTape), virtualTapeKnown),
        physicalLibraryRelationCurrent: libraryKnown,
        physicalDriveRelationCurrent: driveKnown,
        virtualTapeRelationCurrent: virtualTapeKnown,
      };
    }

    return result;
  }

  getArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[] {
    const { rawData, index: dataIndex } = this.context;
    const physicalLibrariesGroupId = `physical_libraries_${hostcfgId}_id`;
    const items: TapeArchitectureItem[] = [];

    if (rawData.physicalTapes.length > 0) {
      const physicalTapesGroupId = `physical_tapes_${hostcfgId}_id`;
      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: physicalTapesGroupId,
        label: `Physical Tapes (${rawData.physicalTapes.length})`,
        parents: [hostcfgId],
        subsystem: "physical_tapes",
      });
      for (const tape of rawData.physicalTapes) {
        const library = dataIndex.physicalLibraryForTape(tape);
        items.push({
          hostcfg_id: hostcfgId,
          hw_type: hwType,
          item_id: dataIndex.physicalTapeItemId(tape),
          label: dataIndex.physicalTapeLabel(tape),
          parents: [
            hostcfgId,
            physicalTapesGroupId,
            ...(library ? [physicalLibrariesGroupId, dataIndex.physicalLibraryItemId(library)] : []),
          ],
          subsystem: "physical_tape",
        });
      }
    }

    return items;
  }

  generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): MetricItems {
    const { rawData, index: dataIndex } = this.context;
    const result: MetricItems = {};

    for (const physicalTape of rawData.physicalTapes) {
      const metrics = this.context.physicalTapeMetrics(physicalTape);
      if (Object.keys(metrics).length > 0) {
        result[dataIndex.physicalTapeItemId(physicalTape)] = {
          [timestamp]: metrics,
        };
      }
    }

    return result;
  }

  generateHealthStatus(data: TapeLibraryData, hostcfgId: string): CyberneticsVtlHealthStatus[] {
    const { rawData, values, index: dataIndex } = this.context;
    const applianceLocation = "Virtual Tape Library";
    return rawData.physicalTapes.map(tape => {
      const health = this.context.physicalTapeHealth(tape);
      const physicalLibrary = dataIndex.physicalLibraryForTape(tape);
      const physicalDrive = dataIndex.physicalTapeDriveForTape(tape);
      return {
        name: dataIndex.physicalTapeLabel(tape),
        item_id: dataIndex.physicalTapeItemId(tape),
        status: health.status,
        location: values.healthLocation(
          applianceLocation,
          tape.location,
          tape.library?.location,
          physicalLibrary?.location,
          physicalLibrary && dataIndex.physicalLibraryLabel(physicalLibrary),
          physicalDrive?.location,
          physicalDrive && dataIndex.physicalTapeDriveLabel(physicalDrive)
        ),
        data: health.detail,
      };
    });
  }
}
