import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn, PrimaryGeneratedColumn } from "typeorm";
import { AlertingIntegration } from "./alertingIntegrations.entity";
import { Alerting } from "./alerting.entity";

@Entity({ name: 'alerting_integration_alerts', synchronize: false })
export class AlertingIntegrationAlert {
  @ManyToOne(() => AlertingIntegration, (alertingIntegration) => alertingIntegration._alerting_integration_alerts, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'alerting_integration_id' })
  _alerting_integration?: AlertingIntegration;

  @PrimaryColumn()
  alerting_integration_id: string;

  @ManyToOne(() => Alerting, (alerting) => alerting._alerting_integrations, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'alerting_id' })
  _alerting?: Alerting;

  @PrimaryColumn()
  alerting_id: string;
}