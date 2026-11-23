import { Entity, Column, PrimaryGeneratedColumn, OneToMany, ManyToOne, JoinColumn } from 'typeorm';
import { CustomGroupFolder } from './customGroupFolder.entity';
import { User } from './user.entity';
import { HwType } from './hwType.entity';
import { Class } from './class.entity';
import { ItemGroup } from './itemGroup.entity';
import { Export } from './export.entity';
import { OtelExportSelection } from './otelExportSelection.entity';
import { AlertingGroup } from './alertingGroup.entity';
import { ReportItem } from './reportItem.entity';
import { Group } from './group.entity';
import { CustomGroupFavorite } from './customGroupFavorite.entity';

@Entity({ name: 'custom_groups', synchronize: false })
export class CustomGroup {
  @PrimaryGeneratedColumn('uuid')
  custom_group_id: string;

  @Column({
    default: false
  })
  internal: boolean;

  @Column()
  label: string;

  @ManyToOne(() => Class, (_class) => _class.customGroups, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'class' })
  _class?: Class;

  @Column()
  class: string;

  @ManyToOne(() => HwType, (hwType) => hwType.customGroups, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'hw_type' })
  _hw_type?: HwType;

  @Column({
    nullable: true
  })
  hw_type: string;

  @Column()
  subsystem: string;

  @ManyToOne(() => CustomGroupFolder, (custom_group_folder) => custom_group_folder.custom_groups, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'custom_group_folder_id' })
  custom_group_folder?: CustomGroupFolder;

  @Column({ nullable: true })
  custom_group_folder_id: string;

  @Column({ nullable: true })
  user_id: number;

  @ManyToOne(() => User, (user) => user.created_custom_groups, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  created_by?: User;

  @Column({ nullable: true })
  group_id: number;

  @ManyToOne(() => Group, (group) => group._custom_groups, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'group_id' })
  _group?: Group;

  @OneToMany(() => ItemGroup, (itemGroupItems) => itemGroupItems._custom_group)
  groups?: ItemGroup[];

  @OneToMany(() => Export, (exporter) => exporter._custom_group)
  exports?: Export[];

  @OneToMany(() => AlertingGroup, (alertingGroup) => alertingGroup._custom_group)
  alertingGroups?: AlertingGroup[];

  @OneToMany(() => ReportItem, (reportItem) => reportItem._custom_group)
  report_items?: ReportItem[];

  @OneToMany(() => CustomGroupFavorite, (customGroupFavorite) => customGroupFavorite._custom_group)
  favorites?: CustomGroupFavorite[];

  @OneToMany(() => OtelExportSelection, (selection) => selection._custom_group)
  otel_selections?: OtelExportSelection[];
}
