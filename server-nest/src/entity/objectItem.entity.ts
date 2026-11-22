import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { AlertingGroup } from './alertingGroup.entity';
import { AlertingLaunch } from './alertingLaunch.entity';
import { ItemGroupItem } from './itemGroupItem.entity';
import { ItemGroupParent } from './itemGroupParent.entity';
import { HealthStatus } from './healthStatus.entity';
import { HealthStatusHistory } from './healthStatusHistory.entity';
import { Heatmap } from './heatmap.entity';
import { HeatmapTierItem } from './heatmapTierItem.entity';
import { HostcfgRelation } from './hostcfgRelation.entity';
import { HwType } from './hwType.entity';
import { ItemProperty } from './itemProperty.entity';
import { ItemRelation } from './itemRelation.entity';
import { StorageGroupDevice } from './storageGroupDevice.entity';
import { StorageMapping } from './storageMapping.entity';
import { Top } from './top.entity';
import { HealthStatusMirror } from './healthStatusMirror.entity';
import { AgentMapping } from './agentMapping.entity';
import { ServerGroupItems } from './serverGroupItems.entity';
import { TagValueItem } from './tagValueItem.entity';
import { AlertingHistoryItem } from './alertingHistoryItem.entity';
import { ItemPropertyChange } from './itemPropertyChange.entity';
import { PingStatus } from './pingStatus.entity';
import { LogAix } from './logAix.entity';
import { CustomTable } from './customTable.entity';
import { CustomLink } from './customLink.entity';
import { Log } from './log.entity';
import { MenuFavorites } from './menuFavorites.entity';
import { SnapshotEntity } from './snapshot.entity';
import { ItemInterface } from './itemInterface.entity';
import { ItemIp } from './itemIp.entity';
import { Event } from './event.entity';
import { ProcessSnapshot } from './processSnapshot.entity';
import { AgentMappingCandidate } from "./agentMappingCandidate.entity";

@Entity({ name: 'object_items', synchronize: false })
@Index(['hw_type', 'subsystem'])
export class ObjectItem {
  @PrimaryColumn()
  item_id: string;

  @Column()
  label: string;

  @Column({
    nullable: true,
  })
  alias?: string;

  @Column()
  object_id: string;

  @ManyToOne(() => HwType, (hwType) => hwType.object_items, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'hw_type' })
  hw_type_entity?: HwType;

  @Column()
  hw_type: string;

  @Column()
  subsystem: string;

  @Column('boolean', { default: false, name: 'has_agent' })
  hasAgent?: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
  readonly createdAt?: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp with time zone' })
  updatedAt?: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamp with time zone', nullable: true })
  deletedAt?: Date;

  @OneToMany(() => StorageGroupDevice, (storageGroupDevice) => storageGroupDevice._item)
  storage_group_devices?: StorageGroupDevice[];

  @OneToMany(() => ServerGroupItems, (serverGroupItem) => serverGroupItem._item)
  server_group_items?: ServerGroupItems[];

  @OneToMany(() => StorageMapping, (storageMapping) => storageMapping._item)
  mappings?: StorageMapping[];

  @OneToMany(() => MenuFavorites, (menuFavorites) => menuFavorites._item)
  favorites?: MenuFavorites[];

  @OneToMany(() => Top, (top) => top._item)
  top?: Top[];

  @OneToMany(() => ItemProperty, (itemProperties) => itemProperties._item)
  properties?: ItemProperty[];

  @OneToMany(() => ItemRelation, (itemRelations) => itemRelations._parent)
  children?: ItemRelation[];

  @OneToMany(() => ItemRelation, (itemRelations) => itemRelations._child)
  parents?: ItemRelation[];

  @OneToOne(() => AgentMapping, (agentMappings) => agentMappings._item)
  agent?: AgentMapping;

  @OneToOne(() => AgentMapping, (agentMappings) => agentMappings._agent)
  agent_host?: AgentMapping;

  @OneToOne(() => AgentMappingCandidate, (agentMappingCandidate) => agentMappingCandidate._item)
  mapping_candidate?: AgentMappingCandidate;

  @OneToMany(() => HostcfgRelation, (hostcfgRelations) => hostcfgRelations._item)
  hostcfg_relations?: HostcfgRelation[];

  @OneToMany(() => HealthStatus, (healthStatus) => healthStatus._item) // specify inverse side as a second parameter
  health_status?: HealthStatus[];

  @OneToMany(() => HealthStatusHistory, (healthStatusHistory) => healthStatusHistory._item)
  health_status_history?: HealthStatusHistory[];

  @OneToMany(() => Heatmap, (heatmap) => heatmap._item)
  heatmaps?: Heatmap[];

  @OneToMany(() => AlertingGroup, (alerting_group) => alerting_group._item_group)
  alerting_group_children?: AlertingGroup[];

  @OneToOne(() => HeatmapTierItem, (heatmapTierItem) => heatmapTierItem._item) // specify inverse side as a second parameter
  heatmap_tier_item?: HeatmapTierItem;

  @OneToMany(() => AlertingLaunch, (alertingLaunch) => alertingLaunch._item)
  alerting_launches?: AlertingLaunch[];

  @OneToMany(() => ItemGroupItem, (itemGroupItem) => itemGroupItem._item)
  item_group_items?: ItemGroupItem[];

  @OneToMany(() => ItemGroupParent, (itemGroupParent) => itemGroupParent._item)
  item_group_parents?: ItemGroupParent[];

  @OneToMany(() => TagValueItem, (tagValueItem) => tagValueItem._item)
  tag_value_items?: TagValueItem[];

  @OneToMany(() => HealthStatusMirror, (mirror) => mirror._item)
  _mirrorItems?: HealthStatusMirror[];

  @OneToMany(() => AlertingHistoryItem, (alertingHistoryItem) => alertingHistoryItem._item)
  _alerting_history_items?: AlertingHistoryItem[];

  @OneToMany(() => ItemPropertyChange, (itemPropertyChange) => itemPropertyChange._item)
  property_changes?: ItemPropertyChange[];

  @OneToMany(() => LogAix, (logAix) => logAix._item)
  log_aix?: LogAix[];

  @OneToMany(() => CustomTable, (customTable) => customTable._item)
  custom_tables?: CustomTable[];

  @OneToMany(() => CustomLink, (customLink) => customLink._item)
  custom_links?: CustomLink[];

  @OneToMany(() => PingStatus, (pingStatus) => pingStatus._item)
  ping_status?: PingStatus[];

  @OneToMany(() => Log, (log) => log._item)
  log?: Log[];

  @OneToMany(() => SnapshotEntity, (snapshot) => snapshot._source_item)
  _source_snapshots?: SnapshotEntity[];

  @OneToMany(() => SnapshotEntity, (snapshot) => snapshot._target_item)
  _target_snapshots?: SnapshotEntity[];

  @OneToMany(() => ItemInterface, (itemInterface) => itemInterface._item)
  _interfaces?: ItemInterface[];

  @OneToMany(() => ItemInterface, (itemInterface) => itemInterface._interface_item)
  _item_interface?: ItemInterface[];

  @OneToMany(() => ItemIp, (itemIp) => itemIp._item)
  _ips?: ItemIp[];

  @OneToMany(() => Event, (event) => event._item)
  _events?: Event[];

  @OneToMany(() => ProcessSnapshot, (processSnapshot) => processSnapshot._item)
  process_snapshots?: ProcessSnapshot[];
}
