import { BaseProcessor } from "./BaseProcessor";
import { ITriggeredAlarmInfo, AlarmStatus } from "../Types";
import { HealthCalculator, HealthState } from "./HealthCalculator";
import { ServiceLogger } from "ts-modules/ServiceLogger";


export class AlarmsProcessor extends BaseProcessor {
  constructor(hostcfgId: string, logger: ServiceLogger) {
    super(hostcfgId, logger);
  }

  getProcessorKey(): string {
    return "alarms";
  }

  supportsOperation(operationId: string): boolean {
    return operationId ? operationId.startsWith("VbrAlarms_") : false;
  }

  generateConf(alarms: any[]): Record<string, any> {
    this.logger.debug(`Generating configuration for ${alarms.length} alarms`, 1);
    const result = {
      [this.hostcfgId]: {
        conf: {
          alarms: alarms.map(alarm => ({
            id: `${alarm.triggeredAlarmId}.alarms`,
            status: alarm.status,
            name: alarm.name,
            triggeredTime: alarm.triggeredTime,
          }))
        }
      }
    };
    this.logger.debug(`Generated alarm configuration: ${JSON.stringify(result, null, 2)}`, 2);
    return result;
  }

  public generateArchitecture(alarms: ITriggeredAlarmInfo[], modelName: string): any[] {
    this.logger.debug(`Generating architecture for ${alarms.length} alarms`, 1);
    return [];
  }

  generatePerf(alarms: ITriggeredAlarmInfo[], timestamp: number, modelName: string): Record<string, any> {
    this.logger.debug(`Generating performance metrics for ${alarms.length} alarms`, 1);
    return {};
  }

  generateHealthStatus(alarms: ITriggeredAlarmInfo[]): { state: HealthState } {
    this.logger.debug(`Calculating health status for ${alarms.length} alarms`, 1);
    const result = { state: HealthCalculator.calculateAlarmsHealth(alarms) };
    this.logger.debug(`Alarm health status: ${result.state}`, 2);
    return result;
  }


}