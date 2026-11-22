import { TapeArchitectureItem, TapeLibraryData } from "../../tape-core/interfaces/TapeTypes";
import { ConfigurationOutput, CyberneticsVtlDataContext, MetricItems } from "../helpers/CyberneticsVtlDataContext";
import {
  CyberneticsVtlComponentHandler,
  CyberneticsVtlComponentType,
  CyberneticsVtlHealthStatus,
  CyberneticsVtlPerformanceSubsystem,
} from "./CyberneticsVtlComponentHandler";

export class CyberneticsVtlPhysicalTapeDriveHandler implements CyberneticsVtlComponentHandler {
  readonly componentType: CyberneticsVtlComponentType = "physical_tape_drives";
  readonly performanceSubsystem: CyberneticsVtlPerformanceSubsystem = "physical_tape_drive";

  constructor(private readonly context: CyberneticsVtlDataContext) {}

  validateData(data: TapeLibraryData): boolean {
    return data !== null && data !== undefined;
  }

  processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): ConfigurationOutput {
    const { rawData, values, index: dataIndex } = this.context;
    const isoTimestamp = new Date(timestamp * 1000).toISOString();
    const result: ConfigurationOutput = {};

    for (const physicalDrive of rawData.physicalDrives) {
      const health = this.context.physicalTapeDriveHealth(physicalDrive);
      const physicalLibrary = dataIndex.physicalLibraryForTapeDrive(physicalDrive);
      const physicalTape = dataIndex.physicalTapeForTapeDrive(physicalDrive);
      const virtualDrive = dataIndex.virtualDriveForPhysicalTapeDrive(physicalDrive);
      const virtualLibraryId = values.toOptionalNumber(physicalDrive?.indexes?.virtualLibrary);
      const virtualLibrary =
        virtualLibraryId !== undefined && virtualLibraryId >= 0
          ? rawData.libraries.find(library => String(library?.id) === String(virtualLibraryId))
          : undefined;
      const physicalLibraryKnown =
        dataIndex.relationshipKnown(physicalDrive.indexes?.physicalLibrary, physicalLibrary, "/devices/physical/libraries") ||
        physicalDrive.standaloneDrive === true;
      const logicalLibraryKnown = dataIndex.relationshipKnown(virtualLibraryId, virtualLibrary, "/devices/virtual/libraries");
      const virtualDriveKnown = dataIndex.relationshipKnown(
        physicalDrive.indexes?.virtualTapeDrive,
        virtualDrive,
        "/devices/virtual/tape/drives",
        "/devices/virtual/libraries"
      );
      const physicalTapeKnown = dataIndex.relationshipKnown(physicalDrive.indexes?.physicalTape, physicalTape, "/devices/physical/tapes");

      result[dataIndex.physicalTapeDriveItemId(physicalDrive)] = {
        timestamp: isoTimestamp,
        type: "physical_tape_drive",
        id: physicalDrive.id,
        name: dataIndex.physicalTapeDriveLabel(physicalDrive),
        model: physicalDrive.model,
        firmwareVersion: physicalDrive.firmwareVersion,
        serialNumber: physicalDrive.serialNumber,
        standalone: values.optionalBoolean(physicalDrive.standaloneDrive) ?? null,
        status: health.status,
        statusDetail: health.detail,
        action: physicalDrive.status?.action ?? null,
        ready: values.formatOptionalStatus(physicalDrive.status?.ready) ?? null,
        responding: values.optionalBoolean(physicalDrive.status?.responding) ?? null,
        hardwareError: values.optionalBoolean(physicalDrive.status?.hardwareError) ?? null,
        mediumError: values.optionalBoolean(physicalDrive.status?.mediumError) ?? null,
        needsCleaning: values.optionalBoolean(physicalDrive.status?.needsCleaning) ?? null,
        writeProtected: values.optionalBoolean(physicalDrive.status?.writeProtected) ?? null,
        activeJobId: values.toOptionalNumber(physicalDrive.status?.activeJobId) ?? null,
        physicalLibrary: dataIndex.relationshipValue(
          physicalLibrary && dataIndex.physicalLibraryLabel(physicalLibrary),
          physicalLibraryKnown
        ),
        logicalLibrary: dataIndex.relationshipValue(
          virtualLibrary && (virtualLibrary.name || `Logical Library ${virtualLibrary.id}`),
          logicalLibraryKnown
        ),
        virtualDrive: dataIndex.relationshipValue(virtualDrive && (virtualDrive.name || `Drive ${virtualDrive.id}`), virtualDriveKnown),
        mountedPhysicalTape: dataIndex.relationshipValue(physicalTape && dataIndex.physicalTapeLabel(physicalTape), physicalTapeKnown),
        physicalLibraryItemId: dataIndex.relationshipValue(
          physicalLibrary && dataIndex.physicalLibraryItemId(physicalLibrary),
          physicalLibraryKnown
        ),
        logicalLibraryItemId: dataIndex.relationshipValue(virtualLibrary && dataIndex.libraryItemId(virtualLibrary), logicalLibraryKnown),
        virtualDriveItemId: dataIndex.relationshipValue(virtualDrive && dataIndex.driveItemId(virtualDrive), virtualDriveKnown),
        physicalTapeItemId: dataIndex.relationshipValue(physicalTape && dataIndex.physicalTapeItemId(physicalTape), physicalTapeKnown),
        physicalLibraryRelationCurrent: physicalLibraryKnown,
        logicalLibraryRelationCurrent: logicalLibraryKnown,
        virtualDriveRelationCurrent: virtualDriveKnown,
        physicalTapeRelationCurrent: physicalTapeKnown,
      };
    }

    return result;
  }

  getArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[] {
    const { rawData, index: dataIndex } = this.context;
    const physicalLibrariesGroupId = `physical_libraries_${hostcfgId}_id`;
    const items: TapeArchitectureItem[] = [];

    if (rawData.physicalDrives.length > 0) {
      const physicalTapeDrivesGroupId = `physical_tape_drives_${hostcfgId}_id`;
      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: physicalTapeDrivesGroupId,
        label: `Physical Tape Drives (${rawData.physicalDrives.length})`,
        parents: [hostcfgId],
        subsystem: "physical_tape_drives",
      });
      for (const drive of rawData.physicalDrives) {
        const library = dataIndex.physicalLibraryForTapeDrive(drive);
        items.push({
          hostcfg_id: hostcfgId,
          hw_type: hwType,
          item_id: dataIndex.physicalTapeDriveItemId(drive),
          label: dataIndex.physicalTapeDriveLabel(drive),
          parents: [
            hostcfgId,
            physicalTapeDrivesGroupId,
            ...(library ? [physicalLibrariesGroupId, dataIndex.physicalLibraryItemId(library)] : []),
          ],
          subsystem: "physical_tape_drive",
        });
      }
    }

    return items;
  }

  generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): MetricItems {
    const { rawData, index: dataIndex } = this.context;
    const result: MetricItems = {};

    for (const physicalDrive of rawData.physicalDrives) {
      const metrics = this.context.physicalTapeDriveMetrics(physicalDrive);
      if (Object.keys(metrics).length > 0) {
        result[dataIndex.physicalTapeDriveItemId(physicalDrive)] = {
          [timestamp]: metrics,
        };
      }
    }

    return result;
  }

  generateHealthStatus(data: TapeLibraryData, hostcfgId: string): CyberneticsVtlHealthStatus[] {
    const { rawData, values, index: dataIndex } = this.context;
    const applianceLocation = "Virtual Tape Library";
    return rawData.physicalDrives.map(drive => {
      const health = this.context.physicalTapeDriveHealth(drive);
      const physicalLibrary = dataIndex.physicalLibraryForTapeDrive(drive);
      const virtualDrive = dataIndex.virtualDriveForPhysicalTapeDrive(drive);
      const virtualLibrary = virtualDrive ? dataIndex.findVirtualLibraryForDrive(virtualDrive) : undefined;
      return {
        name: dataIndex.physicalTapeDriveLabel(drive),
        item_id: dataIndex.physicalTapeDriveItemId(drive),
        status: health.status,
        location: values.healthLocation(
          applianceLocation,
          drive.location,
          physicalLibrary?.location,
          physicalLibrary && dataIndex.physicalLibraryLabel(physicalLibrary),
          virtualLibrary?.name
        ),
        data: health.detail,
      };
    });
  }
}
