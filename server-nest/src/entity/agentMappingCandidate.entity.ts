import { Entity, PrimaryColumn, OneToOne, JoinColumn, Column, Index } from 'typeorm';
import { ObjectItem } from './objectItem.entity';

@Entity({ name: 'agent_mapping_candidates', synchronize: false })
@Index(['value'])
export class AgentMappingCandidate {
  @OneToOne(() => ObjectItem, (objectItem) => objectItem.mapping_candidate, { cascade: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  _item?: ObjectItem;

  @PrimaryColumn()
  item_id: string;

  @Column()
  value: string;

  @Column({ name: 'created_at', type: 'timestamp with time zone' })
  createdAt?: Date;

  @Column({ name: 'updated_at', type: 'timestamp with time zone' })
  updatedAt?: Date;
}
