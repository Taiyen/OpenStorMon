import { TapeArchitectureItem, TapeLibraryData } from "../../tape-core/interfaces/TapeTypes";
import { ConfigurationOutput, CyberneticsVtlDataContext, MetricItems } from "../helpers/CyberneticsVtlDataContext";
import {
  CyberneticsVtlComponentHandler,
  CyberneticsVtlComponentType,
  CyberneticsVtlHealthStatus,
  CyberneticsVtlPerformanceSubsystem,
} from "./CyberneticsVtlComponentHandler";

export class CyberneticsVtlDeviceHandler implements CyberneticsVtlComponentHandler {
  readonly componentType: CyberneticsVtlComponentType = "library";
  readonly performanceSubsystem: CyberneticsVtlPerformanceSubsystem = "device";

  constructor(private readonly context: CyberneticsVtlDataContext) {}

  validateData(data: TapeLibraryData): boolean {
    return data !== null && data !== undefined;
  }

  processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): ConfigurationOutput {
    const { rawData, config, values, index: dataIndex } = this.context;
    const isoTimestamp = new Date(timestamp * 1000).toISOString();
    const localEui = dataIndex.unitEuiDecimal();
    const virtualTapeQuota = this.context.virtualTapeQuotaStatuses().find(quota => quota.eui === localEui);
    const license = rawData.unitLicense?.hstc || {};
    const apiFeatures = rawData.unitLicense?.api?.features || {};
    const lockdown = rawData.lockdownStatus || {};
    const optionalEndpointFailures = dataIndex.optionalEndpointFailures();
    const driveMountsKnown = dataIndex.hasCompleteVirtualDriveMounts();

    // Relationship counts use API indexes, never labels.
    const mountedPhysicalTapes = rawData.physicalTapes.filter(tape => dataIndex.physicalTapeDriveForTape(tape)).length;
    const physicalMountsKnown =
      dataIndex.endpointsAvailable("/devices/physical/tapes", "/devices/physical/tape/drives") &&
      rawData.physicalTapes.every(tape =>
        dataIndex.relationshipKnown(tape.indexes?.physicalDrive, dataIndex.physicalTapeDriveForTape(tape), "/devices/physical/tape/drives")
      );
    const physicalMappingsKnown =
      dataIndex.endpointsAvailable("/devices/physical/tape/drives", "/devices/virtual/tape/drives", "/devices/virtual/libraries") &&
      rawData.physicalDrives.every(drive =>
        dataIndex.relationshipKnown(
          drive.indexes?.virtualTapeDrive,
          dataIndex.virtualDriveForPhysicalTapeDrive(drive),
          "/devices/virtual/tape/drives",
          "/devices/virtual/libraries"
        )
      );
    const mappedVirtualDrives = new Set(
      rawData.physicalDrives
        .map(physicalDrive => dataIndex.virtualDriveForPhysicalTapeDrive(physicalDrive)?.id)
        .filter(driveId => driveId !== undefined)
        .map(driveId => String(driveId))
    ).size;
    const result: ConfigurationOutput = {
      [hostcfgId]: {
        timestamp: isoTimestamp,
        type: "cybernetics_vtl",
        name: data.library.name || config.hostalias,
        hostname: dataIndex.unitFqdn(),
        serialNumber: data.library.serialNumber,
        firmwareVersion: data.library.firmwareVersion,
        model: data.library.model,
        status: data.library.status,
        eui: dataIndex.unitEuiFull(),
        totalSlots: data.library.totalSlots ?? null,
        usedSlots: data.library.usedSlots ?? null,
        totalDrives: data.library.totalDrives ?? null,
        drivesWithCartridge:
          driveMountsKnown && rawData.drives.every(drive => values.driveHasCartridge(drive) !== undefined)
            ? data.drives.filter(drive => drive.cartridgeLoaded).length
            : null,
        totalCartridges: data.library.totalCartridges ?? null,
        physicalLibrariesTotal: dataIndex.endpointsAvailable("/devices/physical/libraries") ? rawData.physicalLibraries.length : null,
        physicalTapeDrivesTotal: dataIndex.endpointsAvailable("/devices/physical/tape/drives") ? rawData.physicalDrives.length : null,
        physicalTapesTotal: dataIndex.endpointsAvailable("/devices/physical/tapes") ? rawData.physicalTapes.length : null,
        mountedPhysicalTapes: physicalMountsKnown ? mountedPhysicalTapes : null,
        mappedVirtualDrives: physicalMappingsKnown ? mappedVirtualDrives : null,
        compressionAlgorithm: rawData.virtualStatus?.compression?.algorithm?.default?.formatted,
        needsRestart: values.optionalBoolean(rawData.unitStatus?.needsRestart) ?? null,
        sharedDiskPrimary: values.optionalBoolean(rawData.unitStatus?.sharedDisk?.primary) ?? null,
        sharedDiskHotSpare: values.optionalBoolean(rawData.unitStatus?.sharedDisk?.hotSpare) ?? null,
        virtualProcessorEnabled: values.optionalBoolean(rawData.virtualStatus?.processor?.enabled) ?? null,
        virtualTapesCreating: values.optionalBoolean(rawData.virtualStatus?.tapes?.creating) ?? null,
        optionalDataStatus: optionalEndpointFailures.length > 0 ? "warning" : "ok",
        optionalDataDetails:
          optionalEndpointFailures.length > 0
            ? optionalEndpointFailures.map(failure => values.optionalEndpointFailureSummary(failure)).join("; ")
            : "All optional VTL endpoints responded in the latest collection",
        virtualTapeQuotaUsed: virtualTapeQuota?.used ?? null,
        virtualTapeQuotaSoft: virtualTapeQuota?.soft ?? null,
        virtualTapeQuotaHard: virtualTapeQuota?.hard ?? null,
        lockdownEnabled: values.optionalBoolean(lockdown.enabled) ?? null,
        lockdownMode: values.formatOptionalStatus(lockdown.cfg?.mode ?? lockdown.mode) ?? null,
        lockdownApprovers: values.toOptionalNumber(lockdown.cfg?.n_approvers) ?? null,
        lockdownForceReadOnly: values.optionalBoolean(lockdown.cfg?.flags?.gui_force_read_only) ?? null,
        licenseBackupMax: values.toOptionalNumber(license.backup?.size?.max) ?? null,
        licenseBackupCurrent: values.toOptionalNumber(license.backup?.size?.current) ?? null,
        licenseBackupLimitExceeded: values.optionalBoolean(license.backup?.size?.limitExceeded) ?? null,
        licenseVirtualLibraries: values.toOptionalNumber(license.devices?.virtual?.libraries) ?? null,
        licenseVirtualDrives: values.toOptionalNumber(license.devices?.virtual?.drives) ?? null,
        licenseVirtualTapes: values.toOptionalNumber(license.devices?.virtual?.tapes?.qty) ?? null,
        licenseVirtualTapeCapacity: values.toOptionalNumber(license.devices?.virtual?.tapes?.capacity) ?? null,
        licenseDedupe: values.optionalBoolean(license.dedupe) ?? null,
        licenseCompression: values.optionalBoolean(license.compression?.enabled) ?? null,
        licenseReplication: values.optionalBoolean(license.replication?.enabled) ?? null,
        licenseReplicationPeers: values.toOptionalNumber(license.replication?.maxPeers) ?? null,
        licenseCyraid: values.optionalBoolean(license.storage?.cyraid) ?? null,
        licenseStoragePools: values.optionalBoolean(license.storage?.pools) ?? null,
        licenseIscsiStorage: values.optionalBoolean(license.storage?.iscsi) ?? null,
        licenseCloudOffload: values.optionalBoolean(apiFeatures.cloud?.offload?.enabled) ?? null,
        licenseVirtualTapePools: values.optionalBoolean(apiFeatures.pools?.virtual?.tapes?.enabled) ?? null,
        licenseStatistics: values.optionalBoolean(apiFeatures.statistics?.enabled) ?? null,
        licenseStatisticsEligible: values.optionalBoolean(apiFeatures.statistics?.eligible) ?? null,
        licenseVisibility: values.optionalBoolean(apiFeatures.visibility?.enabled) ?? null,
      },
    };

    return result;
  }

  getArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[] {
    const { config } = this.context;
    const items: TapeArchitectureItem[] = [
      {
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: hostcfgId,
        label: config.hostalias,
        parents: [],
        subsystem: "device",
      },
    ];

    return items;
  }

  generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): MetricItems {
    const { rawData, values, logger, index: dataIndex } = this.context;
    const capacity = rawData.capacityTotals;
    const deviceCapacityTotal = values.toOptionalNumber(capacity.max);
    const deviceCapacityUsed = values.toOptionalNumber(capacity.used);
    const deviceCapacityFree = values.toOptionalNumber(capacity.free);
    const driveInventoryAvailable = dataIndex.isVirtualDriveInventoryAvailable();
    const completeDriveMounts = dataIndex.hasCompleteVirtualDriveMounts();
    const reportedDriveCount = dataIndex.reportedVirtualDriveCount();
    const standaloneDrives = rawData.drives.filter(drive => drive.source === "standalone");
    const librariesWithDrives = rawData.libraries.filter(library => values.asArray(library.drives?.info).length > 0);
    const reportedLibraryDriveCount = values.toOptionalNumber(rawData.virtualStatus?.counts?.drives?.library);
    const reportedStandaloneDriveCount = values.toOptionalNumber(rawData.virtualStatus?.counts?.drives?.standalone);
    const assembledLibraryDriveCount = values.sum(rawData.libraries.map(library => values.asArray(library.drives?.info).length));
    const hasCompleteDeviceDriveInventory =
      driveInventoryAvailable &&
      dataIndex.hasCompleteVirtualLibraryDriveMembership() &&
      (reportedLibraryDriveCount === undefined || reportedLibraryDriveCount === assembledLibraryDriveCount) &&
      (reportedStandaloneDriveCount === undefined || reportedStandaloneDriveCount === standaloneDrives.length);
    const deviceMetrics: Record<string, number> = {};

    if (reportedDriveCount !== undefined) deviceMetrics.drives_total = reportedDriveCount;

    if (completeDriveMounts && rawData.drives.every(drive => values.driveHasCartridge(drive) !== undefined)) {
      deviceMetrics.drives_with_cartridge = data.drives.filter(drive => drive.cartridgeLoaded).length;
    }

    // Missing fields stay absent; reported zeroes are preserved.
    if (deviceCapacityTotal !== undefined) deviceMetrics.capacity_total = deviceCapacityTotal;

    if (deviceCapacityUsed !== undefined) deviceMetrics.capacity_used = deviceCapacityUsed;

    if (deviceCapacityFree !== undefined) deviceMetrics.capacity_free = deviceCapacityFree;
    const deviceUsedPercent = values.capacityUsedPercentIfKnown(deviceCapacityUsed, deviceCapacityTotal);

    if (deviceUsedPercent !== undefined) deviceMetrics.capacity_used_percent = deviceUsedPercent;

    // The API reports aggregate ratios, but no separate compressed-byte total.
    const compressionRatio = values.nonNegativeNumber(capacity.encoding?.compression?.ratio);

    if (compressionRatio !== undefined) deviceMetrics.compression_ratio = compressionRatio;
    const dedupeRatio = values.nonNegativeNumber(capacity.encoding?.dedupe?.ratio);

    if (dedupeRatio !== undefined) deviceMetrics.dedupe_ratio = dedupeRatio;

    // Library drives use the library aggregate; standalone drives use their
    // own stats. This includes every drive without double-counting internals.
    if (hasCompleteDeviceDriveInventory) {
      const readBps = values.sumIfComplete([
        ...librariesWithDrives.map(library => values.speedBytes(library.drives?.stats?.all?.read)),
        ...standaloneDrives.map(drive => values.speedBytes(drive.stats?.read)),
      ]);
      const writeBps = values.sumIfComplete([
        ...librariesWithDrives.map(library => values.speedBytes(library.drives?.stats?.all?.write)),
        ...standaloneDrives.map(drive => values.speedBytes(drive.stats?.write)),
      ]);
      if (readBps !== undefined) deviceMetrics.read = readBps;
      if (writeBps !== undefined) deviceMetrics.write = writeBps;
      if (readBps !== undefined && writeBps !== undefined) {
        deviceMetrics.data_rate = readBps + writeBps;
      } else {
        logger.debug("Combined device throughput omitted because read/write stats are incomplete", 1);
      }
    } else if (!driveInventoryAvailable) {
      logger.debug("Device throughput omitted because standalone Virtual Tape Drive inventory is unavailable", 1);
    } else {
      logger.debug("Device throughput omitted because drive inventory or library membership is incomplete", 1);
    }

    return { [hostcfgId]: { [timestamp]: deviceMetrics } };
  }

  generateHealthStatus(data: TapeLibraryData, hostcfgId: string): CyberneticsVtlHealthStatus[] {
    const { config, values } = this.context;
    const applianceLocation = "Virtual Tape Library";
    const deviceStatus = {
      name: config.hostalias,
      item_id: hostcfgId,
      status: values.applianceHealthStatus(data.library.status),
      location: values.healthLocation(
        applianceLocation,
        values.isObjectRecord(data.library) ? data.library.location : undefined,
        config.host
      ),
      data: data.library.status,
    };

    return [deviceStatus];
  }
}
