import { BaseProcessor } from "./BaseProcessor";
import { UtilityFunctions } from "../../ts-modules/UtilityFunctions";
import { HealthStatusData, IObjectRelation, VbrObjectType } from "../Types";
import { HealthCalculator, HealthState } from "./HealthCalculator";
import { ServiceLogger } from "ts-modules/ServiceLogger";

export class BackupInfrastructureProcessor extends BaseProcessor {

  constructor(hostcfgId: string, logger: ServiceLogger) {
    super(hostcfgId, logger);
  }

  getProcessorKey(): string {
    return "backupinfrastructure";
  }

  supportsOperation(operationId: string): boolean {
    return [
      "Vbr_GetBackupAgents",
      "Vbr_GetBackupProxies",
      "Vbr_GetBackupTapeServers",
    ].includes(operationId);
  }

  generateConf(data: any[]): Record<string, any> {
    this.logger.debug(`Generating configuration for ${data.length} infrastructure items`, 1);

    if (!data || data.length === 0) {
      this.logger.debug("No data provided for infrastructure configuration", 1);
      return {
        [this.hostcfgId]: {
          conf: {
            infrastructure: [],
          },
        },
      };
    }

    // Determine the type of infrastructure objects based on the first item
    const firstItem = data[0];
    let infrastructureType = "unknown";

    if (firstItem.backupAgentId !== undefined) {
      infrastructureType = "backupAgent";
    } else if (firstItem.backupProxyId !== undefined) {
      infrastructureType = "backupProxy";
    } else if (firstItem.tapeServerId !== undefined) {
      infrastructureType = "tapeServer";
    }

    this.logger.debug(`Infrastructure type determined: ${infrastructureType}`, 1);

    const result = {
      [this.hostcfgId]: {
        conf: {
          infrastructure: data.map(obj => {
            const baseObj = {
              id: this.generateId(obj, infrastructureType),
              name: obj.name,
              type: infrastructureType,
              version: obj.version,
              state: obj.state,
              backupServerId: obj.backupServerId,
            };

            // Add type-specific properties
            switch (infrastructureType) {
              case "backupAgent":
                return {
                  ...baseObj,
                  platform: obj.platform,
                  operationMode: obj.operationMode,
                  status: obj.status,
                  ipAddresses: obj.ipAddresses,
                  lastProtectedDate: obj.lastProtectedDate,
                };
              case "backupProxy":
                return {
                  ...baseObj,
                  enabled: obj.enabled,
                  runningTasks: obj.runningTasks,
                  maxConcurrentTasks: obj.maxConcurrentTasks,
                  transportMode: obj.transportMode,
                  throttlingEnabled: obj.throttlingEnabled,
                };
              case "tapeServer":
                return {
                  ...baseObj,
                  upgradeRequired: obj.upgradeRequired,
                };
              default:
                return baseObj;
            }
          }),
        },
      },
    };

    this.logger.debug(`Generated infrastructure configuration: ${JSON.stringify(result, null, 2)}`, 2);
    return result;
  }

  private generateId(obj: any, type: string): string {
    switch (type) {
      case "backupAgent":
        return `${obj.backupAgentUidInVbr}.infrastructure.backupAgent`;
      case "backupProxy":
        return `${obj.proxyUidInVbr}.infrastructure.backupProxy`;
      case "tapeServer":
        return `${obj.tapeServerUidInVbr}.infrastructure.tapeServer`;
      default:
        return `${obj.objectId || "unknown"}.infrastructure.${obj.objectType || "unknown"}`;
    }
  }

  public generateArchitecture(data: any[], modelName: string): any[] {
    this.logger.debug(`Generating architecture for ${data.length} infrastructure items`, 1);
    return [];
  }

  generatePerf(): Record<string, any> {
    this.logger.debug("Infrastructure objects do not have performance data", 1);
    return {};
  }

  generateHealthStatus(data: any[]): { state: HealthState } {
    this.logger.debug(`Calculating health status for ${data.length} infrastructure items`, 1);

    if (!data?.length) {
      this.logger.debug("No data provided for health status calculation", 1);
      return { state: HealthState.UNKNOWN };
    }

    const states = data.map(item => item.state as HealthState || HealthState.UNKNOWN);
    const result = {
      state: states.includes(HealthState.ERROR) ? HealthState.ERROR :
        states.includes(HealthState.WARNING) ? HealthState.WARNING :
          states.every(s => s === HealthState.HEALTHY) ? HealthState.HEALTHY :
            HealthState.UNKNOWN
    };

    this.logger.debug(`Infrastructure health status: ${result.state}`, 2);
    return result;
  }
}
