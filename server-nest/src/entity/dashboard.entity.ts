import { DASHBOARD_TYPE } from '@xormon/common/constants/dashboard.constants';
import { Column, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { DashboardType } from '../common/dashboard.dto';
import { DashboardFolder } from './dashboardFolder.entity';
import { DashboardGroup } from './dashboardGroup.entity';
import { User } from './user.entity';
import { Group } from './group.entity';

const enumsVersion = 'v' + 1;

@Entity({ name: 'dashboards', synchronize: false })
export class Dashboard {
  @PrimaryGeneratedColumn('uuid')
  dashboard_id: string;

  @Column()
  label: string;

  @Column()
  width: number;

  @ManyToOne(() => DashboardFolder, (folder) => folder.dashboards, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'parent' })
  parent: DashboardFolder;

  @Column({
    type: 'enum',
    enum: DASHBOARD_TYPE,
    default: DASHBOARD_TYPE.personal,
    enumName: `dashboard_type_${enumsVersion}`,
  })
  type: DashboardType;

  @OneToMany(() => DashboardGroup, (dashboard_folder) => dashboard_folder.dashboard)
  dashboard_groups: DashboardGroup[];

  @Column({ nullable: true })
  user_id: number;

  @ManyToOne(() => User, (user) => user.created_dashboards, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  created_by?: User;

  @Column({ nullable: true })
  group_id: number;

  @ManyToOne(() => Group, (group) => group._dashboards, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'group_id' })
  _group?: Group;

  @OneToMany(() => User, (user) => user.dashboard)
  users: User[]; // default dashboard
}
