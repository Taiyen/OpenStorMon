import { Entity, JoinColumn, ManyToOne, Column, PrimaryColumn } from 'typeorm';
import { Alerting } from './alerting.entity';
import { ObjectItem } from './objectItem.entity';

@Entity({ name: 'alerting_launches', synchronize: false })
export class AlertingLaunch {
  @PrimaryColumn()
  alerting_id: string

  @ManyToOne(() => Alerting, (alerting) => alerting.alerting_launches, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'alerting_id' })
  _alerting: Alerting

  @PrimaryColumn()
  item_id: string;

  @ManyToOne(() => ObjectItem, (objectItem) => objectItem.alerting_launches, { cascade: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  _item?: ObjectItem;

  @Column()
  value: string

  @Column({
    type: 'timestamp with time zone',
    nullable: false
  })
  last_triggered_at: Date

  @Column({
    type: 'timestamp with time zone',
    nullable: true
  })
  last_processed_at: Date;

  @Column({
    type: 'timestamp with time zone',
    nullable: true
  })
  last_checked_at: Date;
}
