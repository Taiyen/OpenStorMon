import { Entity, PrimaryColumn, OneToOne, JoinColumn, Column } from 'typeorm';
import { ObjectItem } from './objectItem.entity';

@Entity({ name: 'agent_mappings', synchronize: false })
export class AgentMapping {
  @OneToOne(() => ObjectItem, (objectItem) => objectItem.mappings, { cascade: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  _item?: ObjectItem;

  @PrimaryColumn()
  item_id: string;

  @OneToOne(() => ObjectItem, (objectItem) => objectItem.mappings, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'agent_id' })
  _agent?: ObjectItem;

  @PrimaryColumn()
  agent_id: string;

  @Column({ nullable: true })
  type?: string;

  @Column({ name: 'created_at', type: 'timestamp with time zone' })
  createdAt?: Date;

  @Column({ name: 'updated_at', type: 'timestamp with time zone' })
  updatedAt?: Date;

}
