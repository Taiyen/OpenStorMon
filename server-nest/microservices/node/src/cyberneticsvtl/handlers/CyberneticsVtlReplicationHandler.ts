import { TapeArchitectureItem, TapeLibraryData } from "../../tape-core/interfaces/TapeTypes";
import { ConfigurationOutput, CyberneticsVtlDataContext } from "../helpers/CyberneticsVtlDataContext";
import { CyberneticsVtlComponentHandler, CyberneticsVtlComponentType, CyberneticsVtlHealthStatus } from "./CyberneticsVtlComponentHandler";

export class CyberneticsVtlReplicationHandler implements CyberneticsVtlComponentHandler {
  readonly componentType: CyberneticsVtlComponentType = "replication";

  constructor(private readonly context: CyberneticsVtlDataContext) {}

  validateData(data: TapeLibraryData): boolean {
    return data !== null && data !== undefined;
  }

  processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): ConfigurationOutput {
    return {};
  }

  getArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[] {
    const { rawData, index: dataIndex } = this.context;
    const items: TapeArchitectureItem[] = [];

    // Health rows require matching ObjectItem records.
    for (const remote of rawData.replication) {
      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: dataIndex.replicationItemId(remote),
        label: dataIndex.replicationLabel(remote),
        parents: [hostcfgId],
        subsystem: "replication",
      });
    }

    return items;
  }

  generateHealthStatus(data: TapeLibraryData, hostcfgId: string): CyberneticsVtlHealthStatus[] {
    const { rawData, values, index: dataIndex } = this.context;
    return rawData.replication.map(remote => {
      const label = values.replicationStateLabel(remote);
      const status = values.replicationHealthStatus(remote);
      return {
        name: dataIndex.replicationLabel(remote),
        item_id: dataIndex.replicationItemId(remote),
        status,
        location: values.healthLocation("Remote VTL", remote.remote?.ip?.address, remote.unit?.hostname),
        data: `${label} • jobs ok ${values.toNumber(remote.jobs?.qty?.ok)} / fail ${values.toNumber(remote.jobs?.qty?.fail)}`,
      };
    });
  }
}
