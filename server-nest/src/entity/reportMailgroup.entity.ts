import { Entity, PrimaryColumn } from "typeorm";


@Entity({ name: 'reports_mail_groups', synchronize: false })
export class ReportMailGroup {
  @PrimaryColumn()
  report_id: string;

  @PrimaryColumn()
  mail_group_id: string;
}