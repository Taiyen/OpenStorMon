import { BaseProcessor } from "./BaseProcessor";
import { VbrObjectType } from "../Types";
import { HealthState } from "./HealthCalculator";
import { ServiceLogger } from "ts-modules/ServiceLogger";

/**
 * InfrastructureProcessor processes basic infrastructure elements, primarily BackupServers.
 * Other hierarchy is handled by specific processors (RepositoriesProcessor, JobsProcessor, etc.).
 */
export class InfrastructureProcessor extends BaseProcessor {

  /**
   * Constructs an InfrastructureProcessor.
   * @param hostcfgId - The host configuration ID.
   */
  constructor(hostcfgId: string, logger: ServiceLogger) {
    super(hostcfgId, logger);
  }

  /**
   * Returns the processor key for infrastructure.
   * @returns The processor key as a string.
   */
  getProcessorKey(): string {
    return "infrastructure";
  }

  /**
   * Checks if the processor supports a given operation.
   * Now only supports Vbr_GetBackupServers directly for its core function.
   * Vbr_GetObjectRelations is removed as we are moving away from it.
   * @param operationId - The ID of the operation to check.
   * @returns True if the operation is supported, false otherwise.
   */
  supportsOperation(operationId: string): boolean {
    return [
      "Vbr_GetBackupServers",
    ].includes(operationId);
  }

  /**
   * Generates configuration data based on the provided data array.
   * This method might be simplified or adjusted if its primary source (Vbr_GetBackupServers)
   * is mainly used for architecture generation.
   * @param data - An array of data to process (expected to be backup server data).
   * @returns A record containing the configuration data.
   */
  generateConf(data: any[], operationId: string): Record<string, any> {
    if (!data || data.length === 0) {
      return {
        [this.hostcfgId]: {
          conf: {
            backupServers: [],
          },
        },
      };
    }

    // Expecting data from Vbr_GetBackupServers
    if (operationId !== "Vbr_GetBackupServers") {
      this.logger.debug(`InfrastructureProcessor.generateConf received data for unhandled operationId: ${operationId}`, 1);
      return {};
    }

    return {
      [this.hostcfgId]: {
        conf: {
          backupServers: data.map(server => ({
            id: `${this.hostcfgId}_${server.backupServerId}`,
            name: server.name,
            type: "backupServer",
            version: server.version,
            connectionState: server.connectionState,
            connectionError: server.connectionError,
            isConfigurationBackupEnabled: server.isConfigurationBackupEnabled,
            isCloudConnect: server.isCloudConnect,
            intelligentDiagnosticsEnabled: server.intelligentDiagnosticsEnabled,
            remediationActionsEnabled: server.remediationActionsEnabled,
            lastBestPracticeCheckDate: server.lastBestPracticeCheckDate,
            bestPracticeCheckStatus: server.bestPracticeCheckStatus,
            enterpriseManagerId: server.enterpriseManagerId
          })),
        },
      },
    };
  }

  /**
   * Generates architecture data ONLY for BackupServer objects.
   * @param data - An array of data to process (expected to be from Vbr_GetBackupServers).
   * @param modelName - The name of the model (expected to be "BackupServerDto" or similar).
   * @returns An array of architecture data for backup servers.
   */
  public generateArchitecture(data: any[], modelName: string): any[] {
    this.logger.debug(`InfrastructureProcessor generating architecture for ${data.length} items, model: ${modelName}.`, 1);

    const architecture: any[] = [];

    data.forEach(server => {
      // Ensure it's a server object, e.g., by checking for backupServerId
      if (server.backupServerId === undefined) {
        this.logger.debug(`Skipping object without backupServerId: ${JSON.stringify(server)}`, 1);
        return;
      }

      const serverItemId = `${this.hostcfgId}_${server.backupServerId}`;
      architecture.push({
        hostcfg_id: this.hostcfgId,
        hw_type: "veeam",
        item_id: serverItemId,
        label: server.name || `Backup Server ${server.backupServerId}`,
        parents: [this.hostcfgId],
        subsystem: "device",
      });
      this.logger.debug(`Created architecture entry for backup server ${server.backupServerId}`, 1);
    });

    this.logger.debug(`InfrastructureProcessor final architecture contains ${architecture.length} backup server items.`, 1);
    return architecture;
  }

  /**
   * Generates performance data (not applicable for basic infrastructure objects like servers themselves).
   * @returns An empty record.
   */
  generatePerf(): Record<string, any> {
    return {};
  }

  /**
   * Generates health status based on the provided data array (backup servers).
   * @param data - An array of backup server data.
   * @returns An object containing the health state.
   */
  generateHealthStatus(data: any[]): { state: HealthState } {
    // This health status would be for the collection of backup servers if multiple are passed.
    // Individual server health is often part of its own data object.
    if (!data?.length) {
      return { state: HealthState.UNKNOWN };
    }

    // Example: if any server has an error state, the overall state is error.
    const states = data.map(server => {
      // Assuming server object has a 'connectionState' or similar property for health
      if (server.connectionState === "Error" || server.connectionState === "Unavailable") return HealthState.ERROR;
      if (server.connectionState === "Warning") return HealthState.WARNING;
      if (server.connectionState === "Connected" || server.connectionState === "Ok") return HealthState.HEALTHY;
      return HealthState.UNKNOWN;
    });

    if (states.includes(HealthState.ERROR)) return { state: HealthState.ERROR };
    if (states.includes(HealthState.WARNING)) return { state: HealthState.WARNING };
    if (states.every(s => s === HealthState.HEALTHY)) return { state: HealthState.HEALTHY };

    return { state: HealthState.UNKNOWN };
  }
}
