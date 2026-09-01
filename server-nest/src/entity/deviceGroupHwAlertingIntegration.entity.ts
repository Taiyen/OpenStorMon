import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn, PrimaryGeneratedColumn } from "typeorm";
import { AlertingIntegration } from "./alertingIntegrations.entity";
import { Alerting } from "./alerting.entity";
import { HwEventDeviceGroup } from "./deviceGroupHwAlerting.entity";

@Entity({ name: 'device_group_hw_alerting_integrations', synchronize: false })
export class HwEventDeviceGroupIntegration {
  @ManyToOne(() => AlertingIntegration, (alertingIntegration) => alertingIntegration._alerting_integration_alerts, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'alerting_integration_id' })
  _alerting_integration?: AlertingIntegration;

  @PrimaryColumn()
  alerting_integration_id: string;

  @ManyToOne(() => HwEventDeviceGroup, (alerting) => alerting._alerting_integrations, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'device_group_id' })
  _device_group?: HwEventDeviceGroup;

  @PrimaryColumn()
  device_group_id: string;
}