import { TapeArchitectureItem, TapeLibraryData } from "../../tape-core/interfaces/TapeTypes";
import {
  ConfigurationItem,
  ConfigurationOutput,
  CyberneticsVtlDataContext,
  MetricItems,
  MetricValues,
} from "../helpers/CyberneticsVtlDataContext";
import {
  CyberneticsVtlComponentHandler,
  CyberneticsVtlComponentType,
  CyberneticsVtlHealthStatus,
  CyberneticsVtlPerformanceSubsystem,
} from "./CyberneticsVtlComponentHandler";

export class CyberneticsVtlDriveHandler implements CyberneticsVtlComponentHandler {
  readonly componentType: CyberneticsVtlComponentType = "drives";
  readonly performanceSubsystem: CyberneticsVtlPerformanceSubsystem = "drive";

  constructor(private readonly context: CyberneticsVtlDataContext) {}

  validateData(data: TapeLibraryData): boolean {
    return data !== null && data !== undefined;
  }

  processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): ConfigurationOutput {
    const { rawData, values, index: dataIndex } = this.context;
    const isoTimestamp = new Date(timestamp * 1000).toISOString();
    // Only update membership when library details are complete.
    const hasCompleteDriveMembership = dataIndex.hasCompleteVirtualLibraryDriveMembership();
    const result: ConfigurationOutput = {};

    for (const drive of rawData.drives) {
      const mountedTape = rawData.tapes.find(tape => String(tape.id) === String(drive.mountedTapeId));
      const logicalLibrary = dataIndex.findVirtualLibraryForDrive(drive);
      const driveConfiguration: ConfigurationItem = {
        timestamp: isoTimestamp,
        type: "virtual_tape_drive",
        id: drive.id,
        uuid: drive.uuid,
        name: drive.name,
        serialNumber: drive.serialNumber,
        model: drive.emulation || "Virtual Tape Drive",
        emulation: drive.emulation,
        operation: values.driveOperationLabel(drive),
        assigned: values.optionalBoolean(drive.assigned) ?? null,
        autoload: values.optionalBoolean(drive.autoload) ?? null,
        mountedTapeId: drive.mountedTapeId ?? null,
        mountedVolumeTag: dataIndex.mountedCartridgeLabel(drive) || mountedTape?.volumeTag || null,
        loaded: values.driveHasCartridge(drive) ?? null,
        logicalLibrary: dataIndex.relationshipValue(logicalLibrary?.name, hasCompleteDriveMembership),
        logicalLibraryRelationCurrent: hasCompleteDriveMembership,
      };
      if (hasCompleteDriveMembership) {
        driveConfiguration.logicalLibraryItemId = logicalLibrary ? dataIndex.libraryItemId(logicalLibrary) : null;
      }
      result[dataIndex.driveItemId(drive)] = driveConfiguration;
    }

    return result;
  }

  getArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[] {
    const { rawData, index: dataIndex } = this.context;
    const logicalLibrariesGroupId = `logicallibraries_${hostcfgId}_id`;
    const items: TapeArchitectureItem[] = [];
    const drivesGroupId = `drives_${hostcfgId}_id`;
    const driveInventoryAvailable = dataIndex.isVirtualDriveInventoryAvailable();

    items.push({
      hostcfg_id: hostcfgId,
      hw_type: hwType,
      item_id: drivesGroupId,
      label: driveInventoryAvailable ? `Drives (${data.drives.length})` : "Drives (data unavailable)",
      parents: [hostcfgId],
      subsystem: "drives",
    });

    for (const drive of rawData.drives) {
      const library = dataIndex.findVirtualLibraryForDrive(drive);
      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: dataIndex.driveItemId(drive),
        label: drive.name || `Drive ${drive.id}`,
        // Search needs ancestors; menu membership still uses current configuration.
        parents: [hostcfgId, drivesGroupId, ...(library ? [logicalLibrariesGroupId, dataIndex.libraryItemId(library)] : [])],
        subsystem: "drive",
      });
    }

    return items;
  }

  generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): MetricItems {
    const { rawData, values, logger, index: dataIndex } = this.context;
    const result: MetricItems = {};

    for (const drive of rawData.drives) {
      const driveMetrics: MetricValues = { drive_operation: values.driveOperationCode(drive) };
      const loaded = values.driveHasCartridge(drive);
      if (loaded !== undefined) {
        driveMetrics.drive_cartridge_name = dataIndex.mountedCartridgeLabel(drive);
        driveMetrics.drive_has_cartridge = loaded ? 1 : 0;
      }

      const read = values.speedBytes(drive.stats?.read);
      const write = values.speedBytes(drive.stats?.write);
      if (read !== undefined) driveMetrics.read = read;
      if (write !== undefined) driveMetrics.write = write;
      if (read !== undefined && write !== undefined) {
        driveMetrics.data_rate = read + write;
      } else {
        logger.debug(`Combined drive throughput omitted because read/write stats are incomplete for ${drive.id}`, 1);
      }

      result[dataIndex.driveItemId(drive)] = {
        [timestamp]: driveMetrics,
      };
    }

    return result;
  }

  generateHealthStatus(data: TapeLibraryData, hostcfgId: string): CyberneticsVtlHealthStatus[] {
    const { rawData, values, index: dataIndex } = this.context;
    const applianceLocation = "Virtual Tape Library";

    // Drive assignment is configuration, not health.
    return rawData.drives.map(drive => {
      const library = dataIndex.findVirtualLibraryForDrive(drive);
      return {
        name: drive.name || `Drive ${drive.id}`,
        item_id: dataIndex.driveItemId(drive),
        status: values.normalizeStatus(values.driveStatus(drive)),
        location: values.healthLocation(applianceLocation, library?.name),
        data: values.driveHealthDetail(drive),
      };
    });
  }
}
