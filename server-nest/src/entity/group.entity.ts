import { Column, Entity, JoinTable, ManyToMany, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { AlertingGroup } from './alertingGroup.entity';
import { CustomGroup } from './customGroup.entity';
import { CustomGroupFolder } from './customGroupFolder.entity';
import { Dashboard } from './dashboard.entity';
import { HwEventDeviceGroup } from './deviceGroupHwAlerting.entity';
import { GroupFolder } from './groupFolder.entity';
import { GroupLdapGroup } from './groupLdapGroup.entity';
import { GroupSsoRole } from './groupSsoRole.entity';
import { ItemPropertyChangeFilter } from './itemPropertyChangeFilter.entity';
import { MailGroup } from './mailGroup.entity';
import { Report } from './report.entity';
import { ServerGroup } from "./serverGroup.entity";
import { StorageGroup } from './storageGroup.entity';
import { User } from './user.entity';

@Entity({ name: 'groups', synchronize: false })
export class Group {
  @PrimaryGeneratedColumn()
  group_id: number;

  @Column()
  name: string;

  @Column({
    nullable: true
  })
  description: string;

  @ManyToMany(() => User)
  @JoinTable({
    name: 'users_groups',
    inverseJoinColumn: {
      name: 'user_id',
      referencedColumnName: 'user_id',
    },
    joinColumn: {
      name: 'group_id',
      referencedColumnName: 'group_id',
    },
  })
  _users?: User[];

  @OneToMany(() => GroupLdapGroup, (ldapGroup) => ldapGroup._group)
  _groupLdapGroups?: GroupLdapGroup[];

  @OneToMany(() => GroupSsoRole, (groupSsoRole) => groupSsoRole._group)
  _groupSsoRoles?: GroupSsoRole[];

  @OneToMany(() => Dashboard, (dashboard) => dashboard._group)
  _dashboards?: Dashboard[];

  @OneToMany(() => CustomGroup, (customGroup) => customGroup._group)
  _custom_groups?: CustomGroup[];

  @OneToMany(() => CustomGroupFolder, (customGroupFolder) => customGroupFolder._group)
  _custom_group_folders?: CustomGroupFolder[];

  @OneToMany(() => AlertingGroup, (ag) => ag._group)
  _alerting_groups?: AlertingGroup[];

  @OneToMany(() => StorageGroup, (sg) => sg._group)
  _storage_groups?: StorageGroup[];

  @OneToMany(() => GroupFolder, (storageGroupFolder) => storageGroupFolder._group)
  _storage_group_folders?: GroupFolder[];

  @OneToMany(() => Report, (report) => report._group)
  _reports?: Report[];

  @OneToMany(() => ItemPropertyChangeFilter, (itemPropertyChangeFilter) => itemPropertyChangeFilter._group)
  itemPropertyChangeFilters?: ItemPropertyChangeFilter[];

  @OneToMany(() => MailGroup, (mailGroup) => mailGroup._group)
  _mail_groups?: MailGroup[];

  @OneToMany(() => HwEventDeviceGroup, (hwEvent) => hwEvent._group)
  _hw_event_device_groups?: HwEventDeviceGroup[];
  @OneToMany(() => ServerGroup, (serverGroup) => serverGroup._group)
  _server_groups?: ServerGroup[];
}
