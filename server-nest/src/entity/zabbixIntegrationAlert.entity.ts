import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from "typeorm";
import { ZabbixIntegration } from "./zabbixIntegration.entity";
import { Alerting } from "./alerting.entity";

@Entity({ name: 'zabbix_integrations_alerts', synchronize: false })
export class ZabbixIntegrationAlert {
  @ManyToOne(() => ZabbixIntegration, (zabbixIntegration) => zabbixIntegration._zabbix_integration_alerts, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'zabbix_integration_id' })
  _zabbix_integration?: ZabbixIntegration;

  @PrimaryColumn()
  zabbix_integration_id: string;

  @ManyToOne(() => Alerting, (alerting) => alerting._zabbix_integrations, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'alerting_id' })
  _alerting?: Alerting;

  @PrimaryColumn()
  alerting_id: string;
}
