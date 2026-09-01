import { Column, Entity, JoinColumn, ManyToOne, OneToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Report } from './report.entity';
import { REPORT_ITEM_FORMAT, REPORT_ITEM_TYPE, ReportItemFormat, ReportItemType } from '@xormon/common/constants/reportItem.constants';
import { ReportItemDataElement } from '@xormon/common/elements/reportItem.elements';
import { Class } from './class.entity';
import { HwType } from './hwType.entity';
import { ItemGroup } from './itemGroup.entity';
import { CustomGroup } from './customGroup.entity';


@Entity({ name: 'report_items', synchronize: false })
export class ReportItem {
  @PrimaryGeneratedColumn('uuid')
  report_item_id: string;

  @ManyToOne(() => Report, (report) => report.report_items, { cascade: true, onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'report_id' })
  report?: Report;

  @Column()
  report_id: string;

  @Column({
    type: 'enum',
    enum: REPORT_ITEM_FORMAT,
  })
  format: ReportItemFormat;

  @Column({
    type: 'enum',
    enum: REPORT_ITEM_TYPE,
  })
  type: ReportItemType;

  @Column({
    type: 'jsonb',
    default: '{}',
  })
  data: ReportItemDataElement;

  @Column({ nullable: true })
  item_index: number;

  // item group section 

  @ManyToOne(() => Class, (_class) => _class.report_items, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'class' })
  _class?: Class;

  @Column({
    nullable: true
  })
  class: string;

  @ManyToOne(() => HwType, (hwType) => hwType.report_items, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'hw_type' })
  _hw_type?: HwType;

  @Column({
    nullable: true
  })
  hw_type: string;

  @Column({
    nullable: true
  })
  subsystem: string;

  @OneToOne(() => ItemGroup, (itemGroup) => itemGroup.report_item, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'item_group_id' })
  _item_group?: ItemGroup;

  @Column({
    nullable: true
  })
  item_group_id: string;

  @ManyToOne(() => CustomGroup, (customGroup) => customGroup.report_items, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'custom_group_id' })
  _custom_group?: CustomGroup;

  @Column({
    nullable: true
  })
  custom_group_id: string;
}
