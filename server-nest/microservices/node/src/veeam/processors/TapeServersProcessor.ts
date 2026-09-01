import { BaseProcessor } from "./BaseProcessor";
import { ITapeServerInfo } from "../Types";
import { HealthCalculator, HealthState } from "./HealthCalculator";
import { ServiceLogger } from "ts-modules/ServiceLogger";

export class TapeServersProcessor extends BaseProcessor {

  constructor(hostcfgId: string, logger: ServiceLogger) {
    super(hostcfgId, logger);
  }

  getProcessorKey(): string {
    return "tapeservers";
  }

  supportsOperation(operationId: string): boolean {
    return operationId ? operationId.startsWith("Vbr_GetBackupTapeServers") : false;
  }

  generateConf(tapeServers: ITapeServerInfo[]): Record<string, any> {
    return {
      [this.hostcfgId]: {
        conf: {
          tapeServers: tapeServers.map((tape: ITapeServerInfo) => ({
            id: `${tape.tapeServerUidInVbr}.tapeservers`,
            name: tape.name,
            version: tape.version,
            upgradeRequired: tape.upgradeRequired
          })),
        },
      },
    };
  }

  public generateArchitecture(tapeServers: ITapeServerInfo[], modelName: string): any[] {
    return [];
  }

  generatePerf(tapeServers: ITapeServerInfo[], timestamp: number, modelName: string): Record<string, any> {
    return {};
  }

  generateHealthStatus(tapeServers: ITapeServerInfo[]): { state: HealthState } {
    return { state: HealthCalculator.calculateTapeServersHealth(tapeServers) };
  }


}