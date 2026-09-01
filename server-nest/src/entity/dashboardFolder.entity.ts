import { DashboardType } from '../common/dashboard.dto';
import { Entity, Column, PrimaryGeneratedColumn, ManyToOne, JoinColumn, OneToMany, TreeParent, TreeChildren, Tree } from 'typeorm';
import { Dashboard } from './dashboard.entity';
import { DASHBOARD_TYPE } from '@xormon/common/constants/dashboard.constants';
import { User } from './user.entity';
import { Group } from './group.entity';

const enumsVersion = 'v' + 1;

@Entity({ name: 'dashboard_folders', synchronize: false })
@Tree('materialized-path')
export class DashboardFolder {
  @PrimaryGeneratedColumn('uuid')
  dashboard_folder_id: string;

  @Column()
  label: string;

  @TreeParent({
    onDelete: 'CASCADE',
  })
  parent: DashboardFolder;

  @TreeChildren({
    cascade: true,
  })
  children: DashboardFolder[];

  @Column({
    type: 'enum',
    enum: DASHBOARD_TYPE,
    default: DASHBOARD_TYPE.personal,
    enumName: `dashboard_type_${enumsVersion}`,
  })
  type: DashboardType;

  @OneToMany(() => Dashboard, (dashboard) => dashboard.parent)
  dashboards: Dashboard[];

  @Column({nullable: true})
  user_id: number;

  @ManyToOne(() => User, (user) => user.created_dashboard_folders, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  created_by?: User;

  @Column({ nullable: true })
  group_id: number;

  @ManyToOne(() => Group, (group) => group.group_id, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'group_id' })
  group?: Group;
}
