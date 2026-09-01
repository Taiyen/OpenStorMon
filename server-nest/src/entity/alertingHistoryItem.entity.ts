import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from "typeorm";
import { AlertingHistory } from "./alertingHistory.entity";
import { ObjectItem } from "./objectItem.entity";

@Entity({ name: 'alerting_history_items', synchronize: false })
export class AlertingHistoryItem {
  @ManyToOne(() => AlertingHistory, (alertingHistory) => alertingHistory._items, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'alerting_history_id' })
  _alerting_history?: AlertingHistory;

  @PrimaryColumn()
  alerting_history_id: string;

  @ManyToOne(() => ObjectItem, (objectItem) => objectItem._alerting_history_items, { cascade: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  _item?: ObjectItem;

  @PrimaryColumn()
  item_id: string;

  @Column({ type: 'varchar', length: 255, default: '' })
  overlimit: string;
}