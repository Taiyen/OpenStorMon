import { Entity, Column, PrimaryColumn, OneToMany } from 'typeorm';
import { HwType } from './hwType.entity';
import { CustomGroup } from './customGroup.entity';
import { Export } from './export.entity';
import { OtelExportSelection } from './otelExportSelection.entity';
import { AlertingGroup } from './alertingGroup.entity';
import { ReportItem } from './reportItem.entity';
import { ItemPropertyChangeFilterRule } from './itemPropertyChangeFilterRule.entity';
import { DashboardCustomGraph } from "./dashboardCustomGraph.entity";
import { GroupFolder } from './groupFolder.entity';

@Entity({ name: 'classes', synchronize: false })
export class Class {
  @PrimaryColumn({ name: 'class' })
  _class: string;

  @Column()
  label: string;

  @Column({ nullable: true, default: null })
  class_order?: number;

  @OneToMany(() => HwType, (hwType) => hwType._class)
  hw_types?: HwType[];

  @OneToMany(() => CustomGroup, (customGroup) => customGroup._class)
  customGroups?: CustomGroup[];

  @OneToMany(() => Export, (exporter) => exporter._class)
  exports?: Export[];

  @OneToMany(() => AlertingGroup, (alertingGroup) => alertingGroup._class)
  alertingGroups?: AlertingGroup[];

  @OneToMany(() => ReportItem, (reportItem) => reportItem._class)
  report_items?: ReportItem[];

  @OneToMany(() => ItemPropertyChangeFilterRule, (itemPropertyChangeFilterRule) => itemPropertyChangeFilterRule._class)
  itemPropertyChangeFilterRules?: ItemPropertyChangeFilterRule[];

  @OneToMany(() => DashboardCustomGraph, (dashboardCustomGraph) => dashboardCustomGraph._class)
  dashboardCustomGraphs?: DashboardCustomGraph[];

  @OneToMany(() => GroupFolder, (groupFolder) => groupFolder._class)
  group_folders?: GroupFolder[];

  @OneToMany(() => OtelExportSelection, (selection) => selection._class)
  otel_selections?: OtelExportSelection[];
}
