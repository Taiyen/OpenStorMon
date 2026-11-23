import { Entity, Column, PrimaryGeneratedColumn, ManyToMany, JoinTable, OneToMany, UpdateDateColumn, CreateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Audit } from './audit.entity';
import { Group } from './group.entity';
import { Ldap } from './ldap.entity';
import { CustomGroup } from './customGroup.entity';
import { CustomGroupFolder } from './customGroupFolder.entity';
import { Export } from './export.entity';
import { OtelDestination } from './otelDestination.entity';
import { Dashboard } from './dashboard.entity';
import { DashboardFolder } from './dashboardFolder.entity';
import { UserApiKey } from './userApiKey.entity';
import { Report } from './report.entity';
import { StorageGroup } from './storageGroup.entity';
import { MailGroup } from './mailGroup.entity';
import { RecentlySearched } from './recentlySearched.entity';
import { ServerGroup } from './serverGroup.entity';
import { AlertingGroup } from './alertingGroup.entity';
import { Tag } from './tag.entity';
import { CustomGroupFavorite } from './customGroupFavorite.entity';
import { ItemPropertyChangeFilter } from './itemPropertyChangeFilter.entity';
import { LLMHistory } from './llmHistory.entity';
import { GroupFolder } from './groupFolder.entity';
import { UserPasswordHistory } from './userPasswordHistory.entity';
import { DashboardCustomGraph } from "./dashboardCustomGraph.entity";
import { UserLdapGroup } from './userLdapGroup.entity';

export interface UserConfiguration {
  top?: number;
  searchHistoryLimit?: number;
  decimalSeparator?: string;
  csvSeparator?: string;
  showReleaseNotes?: boolean;
  hideGroupedItems?: boolean;
}

/*
DO NOT USE name: anything in the decorators,
use snake_case and just dont rename it using the decorator please, it fucks up conf import cos i need to map these stupid columns
DO NOT USE name: anything in the decorators,
use snake_case
DO NOT USE name: anything in the decorators,
use snake_case
DO NOT USE name: anything in the decorators,
use snake_case
DO NOT USE name: anything in the decorators,
use snake_case
DO NOT USE name: anything in the decorators,
use snake_case
DO NOT USE name: anything in the decorators,
use snake_case
DO NOT USE name: anything in the decorators,
use snake_case
*/

@Entity({ name: 'users', synchronize: false })
export class User {
  @PrimaryGeneratedColumn()
  user_id: number;

  @Column()
  username: string;

  @Column({
    nullable: true
  })
  email: string;

  @Column({ select: false })
  password: string;

  @Column()
  active: boolean;

  @Column({
    default: false
  })
  locked: boolean;

  @Column({
    default: 0
  })
  failed_login_attempts: number;

  @Column({
    default: false
  })
  readonly: boolean;

  @Column({
    name: 'last_logged_version',
    nullable: true,
    default: null,
  })
  lastLoggedVersion: string

  @ManyToOne(() => Ldap, (ldap) => ldap._users, { cascade: true, onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'ldap_id' })
  _ldap?: Ldap;

  @Column({
    nullable: true
  })
  ldap_id: string;

  @Column({ nullable: true })
  sso_server: string;

  @ManyToMany(() => Group)
  @JoinTable({
    name: 'users_groups',
    joinColumn: {
      name: 'user_id',
      referencedColumnName: 'user_id',
    },
    inverseJoinColumn: {
      name: 'group_id',
      referencedColumnName: 'group_id',
    },
  })
  groups: Group[];

  @Column({ default: 'Etc/UTC' })
  timezone: string;

  @CreateDateColumn({ type: 'timestamp with time zone', name: 'created_at' })
  created?: string;

  @UpdateDateColumn({ type: 'timestamp with time zone', name: 'updated_at' })
  updated?: string;

  @Column({ type: 'timestamp with time zone', nullable: true, name: 'logged_at' })
  logged: string;

  @Column({ type: 'jsonb', nullable: true })
  configuration: UserConfiguration;

  @OneToMany(() => AlertingGroup, (ag) => ag.created_by)
  created_alerts: AlertingGroup[];

  @Column({
    nullable: true
  })
  dashboard_id: string; // default dashboard

  @Column({ name: 'password_updated_at', nullable: false, type: 'timestamp with time zone', default: () => 'now()' })
  passwordUpdatedAt: Date;

  @Column({ name: 'password_never_expires', nullable: false, type: 'boolean', default: false })
  passwordNeverExpires: boolean;

  @ManyToOne(() => Dashboard, (dashboard) => dashboard.users, { cascade: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'dashboard_id' })
  dashboard: Dashboard;

  @OneToMany(() => CustomGroup, (customGroup) => customGroup.created_by)
  created_custom_groups: CustomGroup[];

  @OneToMany(() => CustomGroupFolder, (customGroupFolder) => customGroupFolder.created_by)
  created_custom_group_folders: CustomGroupFolder[];

  @OneToMany(() => Export, (exporter) => exporter.created_by)
  created_exports: Export[];

  @OneToMany(() => OtelDestination, (destination) => destination.created_by)
  created_otel_destinations: OtelDestination[];

  @OneToMany(() => Report, (report) => report.created_by)
  created_reports: Report[];

  @OneToMany(() => Dashboard, (dashboard) => dashboard.created_by)
  created_dashboards: Dashboard[];

  @OneToMany(() => DashboardFolder, (dashboardFolder) => dashboardFolder.created_by)
  created_dashboard_folders: DashboardFolder[];

  @OneToMany(() => StorageGroup, (storageGroup) => storageGroup.created_by)
  created_storage_groups: StorageGroup[];

  @OneToMany(() => GroupFolder, (customGroupFolder) => customGroupFolder.created_by)
  created_storage_group_folders: GroupFolder[];

  @OneToMany(() => ServerGroup, (serverGroup) => serverGroup.created_by)
  created_server_groups: StorageGroup[];

  @OneToMany(() => Tag, (tag) => tag.created_by)
  created_tags: Tag[];

  @OneToMany(() => RecentlySearched, (recentlySearched) => recentlySearched.created_by)
  recently_searched: RecentlySearched[];

  @OneToMany(() => Audit, (audit) => audit.user)
  audits: Audit[];

  @OneToMany(() => UserApiKey, (userApiKey) => userApiKey._user)
  apiKeys: UserApiKey[];

  @OneToMany(() => MailGroup, (mailGroup) => mailGroup.created_by)
  mailGroups: MailGroup[];

  @OneToMany(() => CustomGroupFavorite, (customGroupFavorite) => customGroupFavorite._user)
  favoriteCustomGroups: CustomGroupFavorite[];

  @OneToMany(() => ItemPropertyChangeFilter, (itemPropertyChangeFilter) => itemPropertyChangeFilter._user)
  itemPropertyChangeFilters?: ItemPropertyChangeFilter[];

  @OneToMany(() => LLMHistory, (llmHistory) => llmHistory._user)
  llmHistory?: LLMHistory[];

  @OneToMany(() => UserPasswordHistory, (passwordHistory) => passwordHistory._user)
  password_history?: UserPasswordHistory[];

  @OneToMany(() => DashboardCustomGraph, (customGraph) => customGraph.created_by)
  custom_graphs?: DashboardCustomGraph[];

  @OneToMany(() => UserLdapGroup, (userLdapGroup) => userLdapGroup._user)
  ldap_groups?: UserLdapGroup[];
}
