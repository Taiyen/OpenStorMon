import { TapeArchitectureItem, TapeLibraryData } from "../../tape-core/interfaces/TapeTypes";
import { ConfigurationOutput, CyberneticsVtlDataContext, MetricItems } from "../helpers/CyberneticsVtlDataContext";
import {
  CyberneticsVtlComponentHandler,
  CyberneticsVtlComponentType,
  CyberneticsVtlHealthStatus,
  CyberneticsVtlPerformanceSubsystem,
} from "./CyberneticsVtlComponentHandler";

export class CyberneticsVtlPoolHandler implements CyberneticsVtlComponentHandler {
  readonly componentType: CyberneticsVtlComponentType = "pools";
  readonly performanceSubsystem: CyberneticsVtlPerformanceSubsystem = "pool";

  constructor(private readonly context: CyberneticsVtlDataContext) {}

  validateData(data: TapeLibraryData): boolean {
    return data !== null && data !== undefined;
  }

  processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): ConfigurationOutput {
    const { rawData, values, index: dataIndex } = this.context;
    const isoTimestamp = new Date(timestamp * 1000).toISOString();
    const result: ConfigurationOutput = {};

    for (const pool of rawData.pools) {
      const quotaPercent = pool.quota?.pct;
      result[dataIndex.poolItemId(pool)] = {
        timestamp: isoTimestamp,
        type: "tape_pool",
        name: dataIndex.poolLabel(pool),
        members: values.nonNegativeNumber(pool.members?.qty?.current) ?? null,
        membersDatabase: values.nonNegativeNumber(pool.members?.qty?.database) ?? null,
        quotaSoftPercent: values.optionalPropertyNumber(quotaPercent, "soft"),
        quotaHardPercent: values.optionalPropertyNumber(quotaPercent, "hard"),
      };
    }

    return result;
  }

  getArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[] {
    const { rawData, index: dataIndex } = this.context;
    const poolsGroupId = `pools_${hostcfgId}_id`;
    const items: TapeArchitectureItem[] = [];

    if (rawData.pools.length > 0) {
      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: poolsGroupId,
        label: `Pools (${rawData.pools.length})`,
        parents: [hostcfgId],
        subsystem: "pools",
      });

      for (const pool of rawData.pools) {
        items.push({
          hostcfg_id: hostcfgId,
          hw_type: hwType,
          item_id: dataIndex.poolItemId(pool),
          label: dataIndex.poolLabel(pool),
          parents: [hostcfgId, poolsGroupId],
          subsystem: "pool",
        });
      }
    }

    return items;
  }

  generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): MetricItems {
    const { rawData, values, index: dataIndex } = this.context;
    const result: MetricItems = {};

    for (const pool of rawData.pools) {
      const quota = this.context.poolQuotaStatus(pool);
      const total = values.toOptionalNumber(pool.usage?.disk?.max);
      const used = values.toOptionalNumber(pool.usage?.disk?.used);
      const preallocated = values.toOptionalNumber(pool.usage?.disk?.pre);
      const poolMetrics: Record<string, number> = {};

      // Pool free capacity is derived only from a complete valid pair.
      if (total !== undefined) poolMetrics.capacity_total = total;
      if (used !== undefined) poolMetrics.capacity_used = used;
      if (quota.usedPct !== undefined) poolMetrics.capacity_used_percent = quota.usedPct;
      if (total !== undefined && used !== undefined && total >= 0 && used >= 0 && used <= total) {
        poolMetrics.capacity_free = total - used;
      }
      if (preallocated !== undefined) poolMetrics.capacity_preallocated = preallocated;
      // `members.qty.current` counts virtual tapes existing in the pool (OpenAPI),
      // so it shares the library-level metric name.
      const tapesTotal = values.nonNegativeNumber(pool.members?.qty?.current);
      if (tapesTotal !== undefined) poolMetrics.tapes_total = tapesTotal;

      if (Object.keys(poolMetrics).length > 0) {
        result[dataIndex.poolItemId(pool)] = {
          [timestamp]: poolMetrics,
        };
      }
    }

    return result;
  }

  generateHealthStatus(data: TapeLibraryData, hostcfgId: string): CyberneticsVtlHealthStatus[] {
    const { rawData, values, index: dataIndex } = this.context;
    const applianceLocation = "Virtual Tape Library";
    return rawData.pools.map(pool => {
      const quota = this.context.poolQuotaStatus(pool);
      return {
        name: dataIndex.poolLabel(pool),
        item_id: dataIndex.poolItemId(pool),
        status: quota.status,
        location: values.healthLocation(applianceLocation, pool.location),
        data: this.context.poolQuotaDetail(quota),
      };
    });
  }
}
