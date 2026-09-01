import { Entity, Column, PrimaryColumn, ManyToOne, JoinColumn } from 'typeorm';
import { ObjectItem } from './objectItem.entity';

export interface ITableRow {
  [columnName: string]: string | number 
}

@Entity({ name: 'custom_table', synchronize: false })
export class CustomTable {
  @ManyToOne(() => ObjectItem, (objectItem) => objectItem.custom_tables, { cascade: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })  
  _item?: ObjectItem;

  @PrimaryColumn()
  item_id: string;

  @PrimaryColumn()
  table_name: string;

  @Column({
    type: 'jsonb',
    default: '{}',
  })
  table_contents: string //ITableRow[];
}
