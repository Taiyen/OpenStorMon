import { TapeArchitectureItem, TapeLibraryData } from "../../tape-core/interfaces/TapeTypes";
import { ConfigurationOutput, CyberneticsVtlDataContext, MetricItems } from "../helpers/CyberneticsVtlDataContext";
import {
  CyberneticsVtlComponentHandler,
  CyberneticsVtlComponentType,
  CyberneticsVtlHealthStatus,
  CyberneticsVtlPerformanceSubsystem,
} from "./CyberneticsVtlComponentHandler";

export class CyberneticsVtlRaidHandler implements CyberneticsVtlComponentHandler {
  readonly componentType: CyberneticsVtlComponentType = "raids";
  readonly performanceSubsystem: CyberneticsVtlPerformanceSubsystem = "raid";

  constructor(private readonly context: CyberneticsVtlDataContext) {}

  validateData(data: TapeLibraryData): boolean {
    return data !== null && data !== undefined;
  }

  processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): ConfigurationOutput {
    const { rawData, values, index: dataIndex } = this.context;
    const isoTimestamp = new Date(timestamp * 1000).toISOString();
    const result: ConfigurationOutput = {};

    for (const raid of rawData.raids) {
      const health = this.context.raidHealth(raid);
      const actionProgress = values.raidActionProgressPercent(raid);
      const action = raid.cyraidArray?.action;
      const actionTypeReported = Boolean(action && Object.prototype.hasOwnProperty.call(action, "type"));
      const actionLabel = values.raidActionLabel(raid);
      result[dataIndex.raidItemId(raid)] = {
        timestamp: isoTimestamp,
        type: "cyraid_array",
        id: raid.id,
        name: dataIndex.raidLabel(raid),
        model: raid.model,
        firmwareVersion: raid.firmwareVersion,
        location: raid.location,
        status: values.raidStatusLabel(raid) || "unknown",
        health: health.status,
        state: values.raidStateLabel(raid),
        raidLevel: values.toOptionalNumber(raid.cyraidArray?.properties?.level),
        blockSize: values.toOptionalNumber(raid.cyraidArray?.properties?.blockSize),
        action: actionLabel ?? null,
        actionProgressPercent:
          actionTypeReported && actionLabel === undefined
            ? null
            : (actionProgress ?? null),
        memberDisks: dataIndex.raidMemberCount(raid) ?? null,
      };
    }

    return result;
  }

  getArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[] {
    const { rawData, index: dataIndex } = this.context;
    const storageDisksGroupId = `storage_disks_${hostcfgId}_id`;
    const items: TapeArchitectureItem[] = [];

    // RAID membership is dynamic and belongs to topology/configuration.
    if (rawData.raids.length > 0) {
      const raidsGroupId = `raids_${hostcfgId}_id`;
      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: raidsGroupId,
        label: `CYRAID Arrays (${rawData.raids.length})`,
        parents: [hostcfgId],
        subsystem: "raids",
      });

      for (const raid of rawData.raids) {
        items.push({
          hostcfg_id: hostcfgId,
          hw_type: hwType,
          item_id: dataIndex.raidItemId(raid),
          label: dataIndex.raidLabel(raid),
          parents: [hostcfgId, storageDisksGroupId, raidsGroupId],
          subsystem: "raid",
        });
      }
    }

    return items;
  }

  generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): MetricItems {
    const { rawData, values, index: dataIndex } = this.context;
    const result: MetricItems = {};

    for (const raid of rawData.raids) {
      const metrics = this.context.physicalStorageMetrics(raid, dataIndex.raidItemId(raid));
      const actionProgress = values.raidActionProgressPercent(raid);
      if (actionProgress !== undefined) {
        metrics.action_progress_percent = actionProgress;
      }

      if (Object.keys(metrics).length > 0) {
        result[dataIndex.raidItemId(raid)] = {
          [timestamp]: metrics,
        };
      }
    }

    return result;
  }

  generateHealthStatus(data: TapeLibraryData, hostcfgId: string): CyberneticsVtlHealthStatus[] {
    const { rawData, values, index: dataIndex } = this.context;
    const applianceLocation = "Virtual Tape Library";
    return rawData.raids.map(raid => {
      const health = this.context.raidHealth(raid);
      return {
        name: dataIndex.raidLabel(raid),
        item_id: dataIndex.raidItemId(raid),
        status: health.status,
        location: values.healthLocation(applianceLocation, raid.location),
        data: health.detail,
      };
    });
  }
}
