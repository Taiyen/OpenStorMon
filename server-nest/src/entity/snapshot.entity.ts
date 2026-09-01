import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryColumn, UpdateDateColumn } from "typeorm";
import { ObjectItem } from "./objectItem.entity";
import { HostCfg } from "./hostcfg.entity";

@Entity({ name: 'snapshots', synchronize: false })
export class SnapshotEntity {
  /*
  'source_vol_id' => '00:00:05',
  'group' => 'HDIDF5G19JA1LUUJQdca3f28550d54a2',
  'name' => 'HDIDF5G19JA1LUUJQdca3f28550d54a2',
  'progress' => 99,
  'target_vol_name' => '00:20:D5 Snap_00:00:05_202109280011',
  'source_vol_name' => '00:00:05 srdbg3cl1_lun_05_noREPL',
  'severity' => 'ok',
  'target_vol_id' => '00:20:D5',
  'source_item_id' => '83dac5bbed', // primary
  'target_item_id' => 'f4b8c3f0d4' // primary
  */

  @PrimaryColumn()
  source_item_id: string;

  @PrimaryColumn()
  target_item_id: string;

  @Column()
  source_hostcfg_id: string;

  @Column()
  source_vol_id: string;

  @Column()
  target_vol_id: string;

  @Column({ nullable: true })
  group?: string;

  @Column()
  name?: string;

  @Column({ nullable: true })
  progress?: number;

  @Column()
  severity: string;

  @Column({ nullable: true })
  start_time?: Date;

  @Column({ nullable: true })
  state_before?: string;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  readonly created_at?: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  readonly updated_at?: Date;

  @ManyToOne(() => ObjectItem, (oi) => oi._source_snapshots, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'source_item_id', referencedColumnName: 'item_id' })
  _source_item?: ObjectItem;

  @ManyToOne(() => ObjectItem, (oi) => oi._target_snapshots, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'target_item_id', referencedColumnName: 'item_id' })
  _target_item?: ObjectItem;

  @ManyToOne(() => HostCfg, (hc) => hc._snapshots, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'source_hostcfg_id', referencedColumnName: 'hostcfg_id' })
  _source_hostcfg?: HostCfg;
}