import { ServiceLogger } from "../../ts-modules/ServiceLogger";
import { CyberneticsVtlConfig, CyberneticsVtlRawData } from "../CyberneticsVtlTypes";
import { CyberneticsVtlCounterState } from "../helpers/CyberneticsVtlCounterState";
import { TapeLibraryData } from "../../tape-core/interfaces/TapeTypes";
import { CyberneticsVtlDataContext, HealthTableSection } from "../helpers/CyberneticsVtlDataContext";
import { createCyberneticsVtlComponentHandlers } from "../handlers";
import { CyberneticsVtlComponentHandler, CyberneticsVtlComponentType } from "../handlers/CyberneticsVtlComponentHandler";

export class CyberneticsVtlHealthManager {
  private readonly context: CyberneticsVtlDataContext;
  private readonly componentHandlers: Map<CyberneticsVtlComponentType, CyberneticsVtlComponentHandler>;

  constructor(
    rawData: CyberneticsVtlRawData,
    config: CyberneticsVtlConfig,
    logger: ServiceLogger,
    counterState: CyberneticsVtlCounterState
  ) {
    this.context = new CyberneticsVtlDataContext(rawData, config, logger, counterState);
    this.componentHandlers = createCyberneticsVtlComponentHandlers(this.context);
  }
  generate(data: TapeLibraryData): Record<string, unknown> {
    const { config, values, index: dataIndex } = this.context;
    const timestamp = Math.floor(Date.now() / 1000);
    const hostcfgId = config.hostcfg_id;
    const applianceLocation = "Virtual Tape Library";
    const componentStatuses = (type: CyberneticsVtlComponentType) =>
      this.componentHandlers.get(type)!.generateHealthStatus(data, hostcfgId);
    const deviceStatus = componentStatuses("library")[0];
    const libraryStatuses = componentStatuses("logicallibraries");
    const driveStatuses = componentStatuses("drives");
    const poolStatuses = componentStatuses("pools");
    const evaluatedPoolStatuses = poolStatuses.filter(status => values.isKnownHealthStatus(status.status));
    const storageStatuses = componentStatuses("storage_disks");
    const raidStatuses = componentStatuses("raids");
    const physicalLibraryStatuses = componentStatuses("physical_libraries");
    const physicalTapeDriveStatuses = componentStatuses("physical_tape_drives");
    const physicalTapeStatuses = componentStatuses("physical_tapes");
    const virtualTapeStatuses = componentStatuses("data_cartridges");
    const virtualTapesRequiringAttention = virtualTapeStatuses.filter(tape => tape.status === "warning");
    const replicationStatuses = componentStatuses("replication");
    const virtualTapeQuotaStatuses = componentStatuses("virtual_tape_quota");

    const dataCollectionStatuses = dataIndex.optionalEndpointFailures().map(failure => ({
      name: values.optionalEndpointLabel(failure.endpoint),
      status: "warning",
      location: applianceLocation,
      data: `Latest data is unavailable or may be stale: ${values.optionalEndpointFailureSummary(failure)}`,
    }));

    const statuses = [
      deviceStatus,
      ...libraryStatuses,
      ...driveStatuses,
      ...poolStatuses,
      ...storageStatuses,
      ...raidStatuses,
      ...physicalLibraryStatuses,
      ...physicalTapeDriveStatuses,
      ...physicalTapeStatuses,
      ...virtualTapeStatuses,
      ...replicationStatuses,
      ...virtualTapeQuotaStatuses,
    ];

    // The device page omits configuration-only virtual objects.
    const healthPageStatuses = [
      deviceStatus,
      ...evaluatedPoolStatuses,
      ...storageStatuses,
      ...raidStatuses,
      ...physicalLibraryStatuses,
      ...physicalTapeDriveStatuses,
      ...physicalTapeStatuses,
      ...virtualTapesRequiringAttention,
      ...replicationStatuses,
      ...virtualTapeQuotaStatuses,
      ...dataCollectionStatuses,
    ];

    const healthPageStatusNames = healthPageStatuses.map(status => status.status);

    const overallStatus = deviceStatus.status;

    const withoutItemId = <T extends { item_id?: string }>(rows: T[]) => rows.map(({ item_id, ...rest }) => rest);

    const tableData: Record<string, HealthTableSection> = {
      device: { label: "Device", data: [deviceStatus] },
    };

    if (evaluatedPoolStatuses.length > 0) {
      tableData.pools = { label: "Virtual Tape Pools - Capacity Quota", data: withoutItemId(evaluatedPoolStatuses) };
    }

    if (storageStatuses.length > 0) {
      tableData.storage = { label: "Physical Disk Storage", data: storageStatuses };
    }

    if (raidStatuses.length > 0) {
      tableData.raids = { label: "CYRAID Arrays", data: raidStatuses };
    }

    if (physicalLibraryStatuses.length > 0) {
      tableData.physicalLibraries = { label: "Physical Tape Libraries", data: physicalLibraryStatuses };
    }

    if (physicalTapeDriveStatuses.length > 0) {
      tableData.physicalTapeDrives = { label: "Physical Tape Drives", data: physicalTapeDriveStatuses };
    }

    if (physicalTapeStatuses.length > 0) {
      tableData.physicalTapes = { label: "Physical Tapes", data: physicalTapeStatuses };
    }

    if (virtualTapesRequiringAttention.length > 0) {
      tableData.virtualTapes = { label: "Virtual Tapes Requiring Attention", data: virtualTapesRequiringAttention };
    }

    if (replicationStatuses.length > 0) {
      tableData.replication = { label: "Replication", data: withoutItemId(replicationStatuses) };
    }

    if (virtualTapeQuotaStatuses.length > 0) {
      tableData.capacityquota = { label: "Virtual Tape Capacity Quota", data: withoutItemId(virtualTapeQuotaStatuses) };
    }

    if (dataCollectionStatuses.length > 0) {
      tableData.dataCollection = { label: "Data Collection", data: dataCollectionStatuses };
    }

    return {
      statuses,
      data: {
        [hostcfgId]: {
          health_status_data: {
            overview: {
              totalComponents: healthPageStatuses.length,
              okCount: healthPageStatusNames.filter(status => status === "ok").length,
              warningCount: healthPageStatusNames.filter(status => status === "warning").length,
              errorCount: healthPageStatusNames.filter(status => status === "error").length,
              unknownCount: healthPageStatusNames.filter(status => status === "unknown").length,
            },
            tableData: [tableData],
            timestamp,
            overallStatus,
            recentCriticalEvents: 0,
          },
        },
      },
    };
  }
}
