import { Column, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryColumn } from 'typeorm';
import { Class } from './class.entity';
import { HostCfg } from './hostcfg.entity';
import { Microservice } from './microservice.entity';
import { ObjectItem } from './objectItem.entity';
import { Subsystem } from './subsystem.entity';
import { CustomGroup } from './customGroup.entity';
import { MicroserviceVariables } from './microserviceVariables.entity';
import { Export } from './export.entity';
import { OtelExportSelection } from './otelExportSelection.entity';
import { AlertingGroup } from './alertingGroup.entity';
import { ReportItem } from './reportItem.entity';
import { ItemPropertyChangeFilterRule } from './itemPropertyChangeFilterRule.entity';
import { DashboardCustomGraph } from "./dashboardCustomGraph.entity";
import { GroupFolder } from './groupFolder.entity';

@Entity({ name: 'hw_types', synchronize: false })
export class HwType {
  @PrimaryColumn()
  hw_type: string;

  @Column()
  label: string;

  @ManyToOne(() => Class, (_class) => _class.hw_types, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'class' })
  _class?: Class;

  @Column()
  class: string;

  @Column({ nullable: true, default: null })
  hw_type_order?: number;

  @OneToMany(() => Microservice, (microservice) => microservice.hw_type_entity)
  microservices?: Microservice[];

  @OneToMany(() => HostCfg, (hostcfg) => hostcfg.hw_type_entity)
  hostcfgs?: HostCfg[];

  @OneToMany(() => ObjectItem, (objectItem) => objectItem.hw_type_entity)
  object_items?: ObjectItem[];

  @OneToMany(() => Subsystem, (subsystem) => subsystem.hw_type_entity)
  subsystems?: Subsystem[];

  @OneToMany(() => CustomGroup, (customGroup) => customGroup._hw_type)
  customGroups?: CustomGroup[];

  @OneToMany(() => MicroserviceVariables, (microserviceVariable) => microserviceVariable._hw_type)
  microserviceVariables?: MicroserviceVariables[];

  @OneToMany(() => Export, (exporter) => exporter._hw_type)
  exports?: Export[];

  @OneToMany(() => AlertingGroup, (alertingGroup) => alertingGroup._hw_type)
  alertingGroups?: AlertingGroup[];

  @OneToMany(() => ReportItem, (reportItem) => reportItem._hw_type)
  report_items?: ReportItem[];

  @OneToMany(() => ItemPropertyChangeFilterRule, (itemPropertyChangeFilterRule) => itemPropertyChangeFilterRule._hw_type)
  itemPropertyChangeFilterRules?: ItemPropertyChangeFilterRule[];

  @OneToMany(() => DashboardCustomGraph, (dashboardCustomGraph) => dashboardCustomGraph._hw_type)
  dashboardCustomGraphs?: DashboardCustomGraph[];

  @OneToMany(() => GroupFolder, (groupFolder) => groupFolder._hw_type)
  group_folders?: GroupFolder[];

  @OneToMany(() => OtelExportSelection, (selection) => selection._hw_type)
  otel_selections?: OtelExportSelection[];
}
