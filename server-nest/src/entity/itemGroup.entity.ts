import { Entity, Column, PrimaryGeneratedColumn, OneToMany, ManyToOne, JoinColumn, OneToOne } from 'typeorm';
import { ItemGroupItem } from './itemGroupItem.entity';
import { ItemGroupParent } from './itemGroupParent.entity';
import { ItemGroupRegexParent } from './itemGroupRegexParent.entity';
import { ItemGroupTag } from './itemGroupTag.entity';
import { CustomGroup } from './customGroup.entity';
import { ItemGroupParentTag } from './itemGroupParentTag.entity';
import { Export } from './export.entity';
import { AlertingGroup } from './alertingGroup.entity';
import { ReportItem } from './reportItem.entity';
import { HwEventDeviceGroup } from './deviceGroupHwAlerting.entity';
import { ItemPropertyChangeFilterRule } from './itemPropertyChangeFilterRule.entity';
import { DashboardCustomGraph } from "./dashboardCustomGraph.entity";
import { OtelExportSelection } from './otelExportSelection.entity';

@Entity({ name: 'item_groups', synchronize: false })
export class ItemGroup {
  @PrimaryGeneratedColumn('uuid')
  item_group_id: string;

  @ManyToOne(() => CustomGroup, (customGroup) => customGroup.groups, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'custom_group_id' })
  _custom_group?: CustomGroup;

  @Column({
    nullable: true
  })
  custom_group_id: string;

  @Column({ type: 'text', array: true, nullable: true })
  regex: string[];

  @Column({ type: 'text', array: true, nullable: true })
  exclude_regex: string[];

  @Column({
    default: false
  })
  intersection: boolean;

  @Column({
    default: false
  })
  withDeleted: boolean;

  @OneToMany(() => ItemGroupItem, (itemGroupItems) => itemGroupItems._item_group)
  items?: ItemGroupItem[];

  @OneToMany(() => ItemGroupParent, (itemGroupItems) => itemGroupItems._item_group)
  parents?: ItemGroupParent[];

  @OneToMany(() => ItemGroupRegexParent, (customGroupItems) => customGroupItems._item_group)
  regex_parents?: ItemGroupRegexParent[];

  @OneToMany(() => ItemGroupTag, (itemGroupTag) => itemGroupTag._item_group)
  tags?: ItemGroupTag[];

  @OneToMany(() => ItemGroupParentTag, (itemGroupParentTag) => itemGroupParentTag._item_group)
  parent_tags?: ItemGroupParentTag[];

  @OneToOne(() => Export, (exporter) => exporter._item_group)
  export?: Export;

  @OneToOne(() => AlertingGroup, (alertingGroup) => alertingGroup._item_group)
  alertingGroup?: AlertingGroup;

  @OneToOne(() => ReportItem, (reportItem) => reportItem._item_group)
  report_item?: ReportItem;

  @OneToOne(() => HwEventDeviceGroup, (deviceGroup) => deviceGroup._item_group, { cascade: true, onDelete: 'CASCADE' })
  deviceGroup?: HwEventDeviceGroup;

  @OneToOne(() => ItemPropertyChangeFilterRule, (itemPropertyChangeFilterRule) => itemPropertyChangeFilterRule._item_group, { cascade: true, onDelete: 'CASCADE' })
  itemPropertyChangeFilterRules?: ItemPropertyChangeFilterRule;

  @OneToOne(() => DashboardCustomGraph, (dashboardCustomGraph) => dashboardCustomGraph._item_group, { cascade: true, onDelete: 'CASCADE' })
  dashboardCustomGraph?: DashboardCustomGraph;

  @ManyToOne(() => OtelExportSelection, (selection) => selection.groups, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'otel_selection_id' })
  _otel_selection?: OtelExportSelection;

  @Column({
    nullable: true
  })
  otel_selection_id?: string;
}