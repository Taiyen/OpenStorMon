import { TapeArchitectureItem, TapeLibraryData } from "../../tape-core/interfaces/TapeTypes";
import { ConfigurationOutput, CyberneticsVtlDataContext } from "../helpers/CyberneticsVtlDataContext";
import { CyberneticsVtlComponentHandler, CyberneticsVtlComponentType, CyberneticsVtlHealthStatus } from "./CyberneticsVtlComponentHandler";

export class CyberneticsVtlVirtualTapeQuotaHandler implements CyberneticsVtlComponentHandler {
  readonly componentType: CyberneticsVtlComponentType = "virtual_tape_quota";

  constructor(private readonly context: CyberneticsVtlDataContext) {}

  validateData(data: TapeLibraryData): boolean {
    return data !== null && data !== undefined;
  }

  processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): ConfigurationOutput {
    return {};
  }

  getArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[] {
    const { index: dataIndex } = this.context;
    const items: TapeArchitectureItem[] = [];

    for (const quota of this.context.virtualTapeQuotaStatuses()) {
      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: dataIndex.virtualTapeQuotaItemId(quota.eui),
        label: `Virtual Tape Capacity Quota - ${quota.name}`,
        parents: [hostcfgId],
        subsystem: "virtual_tape_quota",
      });
    }

    return items;
  }

  generateHealthStatus(data: TapeLibraryData, hostcfgId: string): CyberneticsVtlHealthStatus[] {
    const { values, index: dataIndex } = this.context;
    const virtualTapeQuotaStatuses = this.context.virtualTapeQuotaStatuses().map(quota => ({
      name: `Virtual Tape Capacity Quota - ${quota.name}`,
      item_id: dataIndex.virtualTapeQuotaItemId(quota.eui),
      status: quota.status,
      location: `EUI ${quota.eui}`,
      data: [
        quota.used === undefined ? "usage not reported" : `used ${values.formatCapacity(quota.used)}`,
        quota.soft === undefined ? null : `soft ${values.formatCapacity(quota.soft)}`,
        quota.hard === undefined ? null : `hard ${values.formatCapacity(quota.hard)}`,
      ]
        .filter(Boolean)
        .join(" • "),
    }));

    return virtualTapeQuotaStatuses;
  }
}
