import { Entity, PrimaryColumn } from "typeorm";


@Entity({ name: 'alerting_mail_groups', synchronize: false })
export class AlertingMailGroup {
  @PrimaryColumn()
  alerting_id: string;

  @PrimaryColumn()
  mail_group_id: string;
}