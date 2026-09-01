import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn, PrimaryGeneratedColumn } from "typeorm";
import { ZabbixIntegration } from "./zabbixIntegration.entity";
import { HwEventDeviceGroup } from "./deviceGroupHwAlerting.entity";

@Entity({ name: 'device_group_hw_alerting_zabbix_integrations', synchronize: false })
export class HwEventDeviceGroupZabbixIntegration {
  @ManyToOne(() => ZabbixIntegration, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'zabbix_integration_id' })
  _zabbix_integration?: ZabbixIntegration;

  @PrimaryColumn()
  zabbix_integration_id: string;

  @ManyToOne(() => HwEventDeviceGroup, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'device_group_id' })
  _device_group?: HwEventDeviceGroup;

  @PrimaryColumn()
  device_group_id: string;
}
