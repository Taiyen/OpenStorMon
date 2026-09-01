import { Entity, JoinColumn, OneToOne, PrimaryColumn } from 'typeorm';
import { MailGroup } from './mailGroup.entity';

@Entity({ name: 'health_monitor_emails', synchronize: false })
export class HealthMonitorEmail {

  @OneToOne(() => MailGroup, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'mail_group_id' })
  _mail_group: MailGroup

  @PrimaryColumn()
  mail_group_id: number;
}
