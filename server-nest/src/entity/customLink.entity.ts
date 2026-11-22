import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { ObjectItem } from './objectItem.entity';
import { HostCfg } from './hostcfg.entity';

@Entity({ name: 'custom_links', synchronize: false })
export class CustomLink {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ManyToOne(() => ObjectItem, (objectItem) => objectItem.custom_links, { cascade: false, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  _item?: ObjectItem;

  @Column({ name: 'item_id', nullable: true })
  item_id?: string;

  @ManyToOne(() => HostCfg, (hostcfg) => hostcfg.custom_links, { cascade: false, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'hostcfg_id' })
  _hostcfg?: HostCfg;

  @Column({ name: 'hostcfg_id', nullable: true })
  hostcfg_id?: string;

  @Column()
  label!: string;

  @Column('text')
  url!: string;

  @Column()
  color!: string;

  @Column('boolean', { default: false, name: 'new_tab' })
  newTab?: boolean;

  @Column('boolean', { default: false })
  target?: boolean;
}