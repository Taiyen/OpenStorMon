import { AlarmAssignment, AlarmStatus, ITriggeredAlarmInfo, Remediation } from "../../../Types";


export class TriggeredAlarms implements ITriggeredAlarmInfo {
  /** ID assigned to a triggered alarm. */
  triggeredAlarmId: number;
  /** Name of an alarm template. */
  name?: string | undefined;
  /** ID assigned to an alarm template. */
  alarmTemplateId: number;
  /** Internal ID assigned to a predefined alarm template. */
  predefinedAlarmId?: number;
  /** Date and time when an alarm triggered. */
  triggeredTime?: Date;
  /** Status of a triggered alarm. */
  status: AlarmStatus = AlarmStatus.Unknown;
  /** Message containing alarm details. */
  description?: string;
  /** Comment on a triggered alarm. */
  comment?: string;
  /** Number of times an alarm was triggered. */
  repeatCount: number = 0;
  /** Object for which an alarm was triggered. */
  alarmAssignment?: AlarmAssignment;
  /** Number of alarm child objects. */
  childAlarmsCount: number = 0;
  /** Array of the remediation actions. */
  remediation?: Remediation[];
  /** Reference to the server that triggered this alarm */
  backupServerId?: string;

  constructor(data: Partial<TriggeredAlarms>) {
    this.triggeredAlarmId = data.triggeredAlarmId || 0;
    this.alarmTemplateId = data.alarmTemplateId || 0;
    this.predefinedAlarmId = data.predefinedAlarmId;
    this.triggeredTime = data.triggeredTime;
    this.status = data.status || AlarmStatus.Unknown;
    this.description = data.description;
    this.comment = data.comment;
    this.repeatCount = data.repeatCount || 0;
    this.alarmAssignment = data.alarmAssignment;
    this.childAlarmsCount = data.childAlarmsCount || 0;
    this.remediation = data.remediation;
    this.backupServerId = data.backupServerId;

    // The name property comes from BaseBackupInfrastructureObject
    this.name = data.name || '';
  }

  getId(): number {
    return this.triggeredAlarmId;
  }

  getUId(): string {
    // We don't have a natural unique ID in the data model, so creating a composite one
    return `alarm-${this.triggeredAlarmId}-${this.alarmTemplateId}`;
  }

  getAlarmId(): string {
    return `${this.triggeredAlarmId}`;
  }
}