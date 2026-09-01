import { Entity, JoinColumn, OneToOne, PrimaryColumn } from 'typeorm';
import { MailGroup } from './mailGroup.entity';

@Entity({ name: 'alerting_hw_emails', synchronize: false })
export class AlertingHwEmail {

  @OneToOne(() => MailGroup, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'mail_group_id' })
  _mail_group: MailGroup

  @PrimaryColumn()
  mail_group_id: number;
}
