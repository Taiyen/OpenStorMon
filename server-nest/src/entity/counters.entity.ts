import { Column, Entity, Index, PrimaryColumn} from 'typeorm';




@Entity({ name: 'counters', synchronize: false })
@Index(['item_id'])
export class Counters {
  @PrimaryColumn()
  item_id: string;

  @Column({
    type: 'jsonb',
  })
  counters: {}
  
  @Column({ name: 'updated_at', type: 'timestamp with time zone' })
  updatedAt: Date;
}
