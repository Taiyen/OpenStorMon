import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { ClassConfigFolder, HwTypeConfigItem } from '@dto/adminGroups.dto';
import { RULE_TYPE } from '@const/adminGroups.constants';
import { AdminFeatures, AdminRoles, Group, GroupDTO } from '@dto/groupsResponse.dto';
import { SettingKey } from '@dto/settings.dto';
import { UserBase } from '@dto/usersResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { AdminGroup } from '@entity/adminGroup.entity';
import { AlertingGroup } from '@entity/alertingGroup.entity';
import { CustomGroup } from '@entity/customGroup.entity';
import { CustomGroupFolder } from '@entity/customGroupFolder.entity';
import { Dashboard } from '@entity/dashboard.entity';
import { DashboardFolder } from '@entity/dashboardFolder.entity';
import { Group as GroupEntity } from '@entity/group.entity';
import { Report } from '@entity/report.entity';
import { StorageGroup } from '@entity/storageGroup.entity';
import { User as UserEntity } from '@entity/user.entity';
import { UserApiKey } from '@entity/userApiKey.entity';
import { UserLdapGroup } from '@entity/userLdapGroup.entity';
import { ACLService } from '@xormon/service/acl/acl.service';
import { Architecture } from '@xormon/service/architecture/Architecture';
import { In, IsNull, Not, Repository } from 'typeorm';
import { Settings } from '../configuration/Settings';
import { LdapService } from '../ldap/ldap.service';
import { AlertingIntegration } from "@entity/alertingIntegrations.entity";
import { MailGroup } from "@entity/mailGroup.entity";
import { ZabbixIntegration } from "@entity/zabbixIntegration.entity";

@Injectable()
export class UsersService {
  private logger = new Logger(UsersService.name);

  constructor(
    private configService: ConfigService,
    private readonly aclService: ACLService,
    private readonly ldapService: LdapService,
    @InjectRepository(UserApiKey) private userApiKeyRepository: Repository<UserApiKey>,
    @InjectRepository(UserEntity) private usersRepository: Repository<UserEntity>,
    @InjectRepository(GroupEntity) private groupsRepository: Repository<GroupEntity>,
    @InjectRepository(AdminGroup) private adminGroupsRepository: Repository<AdminGroup>,
    @InjectRepository(UserLdapGroup) private userLdapGroupsRepository: Repository<UserLdapGroup>,
  ) { }

  async getUsers(): Promise<UserEntity[]> {
    return await this.usersRepository.find({ relations: { groups: true }, where: { ldap_id: IsNull(), sso_server: IsNull() } });
  }

  async getApiKeys(user_id: number): Promise<UserApiKey[]> {
    return await this.userApiKeyRepository.findBy({ user_id: user_id, isTemporary: false });
  }

  async getApiKey(api_key: string): Promise<UserApiKey> {
    return await this.userApiKeyRepository.findOneBy({ api_key: api_key });
  }

  async deleteApiKey(api_key: string) {
    return await this.userApiKeyRepository.delete({ api_key: api_key });
  }

  async getUser(user_id: number) {
    return await this.usersRepository.findOne({ where: { user_id: user_id }, relations: { groups: true } });
  }

  async saveSsoUser(username: string, email: string, readonly: boolean) {
    const ssoServer = (await Settings.get({ keys: [SettingKey.SSO.get('SERVER')] })).SSO_SERVER;
    const check = await this.usersRepository.findOneBy({ username: username, sso_server: ssoServer });

    if (check) {
      if (check.readonly !== readonly) {
        check.readonly = readonly;
        this.usersRepository.save(check);
      }
      return check;
    }

    return this.saveExternalUser(username, email, null, ssoServer, readonly);
  }

  private async saveExternalUser(username: string, email: string, ldapId: string, ssoServer: string, readonly: boolean) {
    const settings = await Settings.get({ keys: [SettingKey.GLOB.get('DEFAULT_TIMEZONE')] });

    const user = await this.usersRepository.save({
      username: username,
      email: email,
      password: '',
      ldap_id: ldapId,
      sso_server: ssoServer,
      readonly,
      locale: 'en-US',
      configuration: {},
      active: true,
      timezone: settings.GLOB_DEFAULT_TIMEZONE
        ? settings.GLOB_DEFAULT_TIMEZONE
        : undefined
    } as Partial<UserEntity>)

    // create default dashboard
    await getDataSource().getRepository(Dashboard).save({
      label: 'DefaultDashboard',
      parent: null,
      type: 'personal',
      default: true,
      user_id: user.user_id
    })

    return user;
  }

  async saveLdapUser(ldap_id: string, username: string, email: string, readonly: boolean) {
    const check = await this.usersRepository.findOneBy({ ldap_id: ldap_id, username: username });
    if (check) {
      if (check.readonly !== readonly || check.email !== email) {
        check.readonly = readonly;
        check.email = email;
        this.usersRepository.save(check);
      }
      return check;
    }

    return this.saveExternalUser(username, email, ldap_id, null, readonly);
  }

  /**
   * Replaces the stored LDAP groups of the user with the ones from the current login.
   */
  async saveUserLdapGroups(user_id: number, ldap_groups: string[]) {
    await this.userLdapGroupsRepository.manager.transaction(async manager => {
      await manager.delete(UserLdapGroup, { user_id: user_id });
      const rows = [...new Set(ldap_groups ?? [])].map(ldap_group => ({ user_id: user_id, ldap_group: ldap_group }));
      // PostgreSQL parameter limitation
      for (let i = 0; i < rows.length; i += 1000) {
        await manager.insert(UserLdapGroup, rows.slice(i, i + 1000));
      }
    });
  }

  async findUser(username: string) {
    return await this.usersRepository.findOne({ where: { username: username } });
  }

  async deleteUser(user_id: number): Promise<boolean> {
    const deleted = await this.usersRepository.delete({ user_id: user_id });
    await getDataSource().query(`DELETE FROM sessions WHERE sess->>'userId' = $1`, [String(user_id)]);
    return deleted.affected === 1 ? true : false;
  }

  async getGroups(): Promise<GroupEntity[]> {
    return await this.groupsRepository.find({ relations: { _users: true, _groupLdapGroups: true } });
  }

  async findGroup(name: string) {
    return await this.groupsRepository.findOne({ where: [{ name: name }] });
  }

  async getGroup(group_id: number): Promise<GroupEntity> {
    return await this.groupsRepository.findOne({
      where: {
        group_id: group_id
      }, relations: {
        _groupLdapGroups: true,
        _users: true
      }
    });
  }

  async saveGroup(group: GroupDTO): Promise<GroupEntity> {
    let groupToSave = new Group();
    groupToSave.name = group.name;
    groupToSave.description = group.description;

    const insert = await this.groupsRepository.save(groupToSave);
    if (insert.group_id) {
      if (group.manages) {
        await this.updateAdminRoles(insert.group_id, group.manages);
      }
      if (group.ldapGroups) {
        await this.ldapService.updateGroupLdapGroups(insert.group_id, group.ldapGroups);
        insert.ldapGroups = group.ldapGroups;
      }
      return insert;
    } else {
      return null;
    }
  }

  async deleteGroup(group_id: number): Promise<boolean> {
    await this.deleteAdminRoles(group_id);
    const deleted = await this.groupsRepository.delete({ group_id: group_id });
    return deleted.affected === 1 ? true : false;
  }

  // please refactor me in the future
  async updateGroup(group_id: number, group: GroupDTO): Promise<boolean> {
    let updated = false;
    let groupToSave = new Group();
    groupToSave.group_id = group_id;
    groupToSave.name = group.name;
    groupToSave.description = group.description;

    if (group.user_ids) {
      const beforeSave = await this.groupsRepository.findOne({
        where: {
          group_id: group_id
        }, relations: {
          _users: true
        }
      });
      const beforeSaveUserIds = beforeSave._users.map(u => u.user_id);
      updated = (await this.groupsRepository.save({
        name: group.name,
        description: group.description,
        _users: group.user_ids.map(user => {
          return {
            user_id: user,
            group_id: group_id
          }
        }),
        group_id: +group_id
      })).group_id !== undefined;

      // check shared default dashboard groups
      const users = await this.usersRepository.find({
        where: {
          user_id: In(beforeSaveUserIds.filter(u => !group.user_ids.includes(u)))
        },
        relations: {
          dashboard: true,
          groups: true
        }
      });

      const userIdsToRemoveDashboard: number[] = [];
      for (const user of users) {
        if (user.dashboard.group_id && !(user.groups.map(g => g.group_id).includes(user.dashboard.group_id))) {
          userIdsToRemoveDashboard.push(user.user_id);
        }
      }
      if (userIdsToRemoveDashboard.length >= 1) {
        await this.usersRepository.update({ user_id: In(userIdsToRemoveDashboard) }, { dashboard: null });
      }

    }
    else {
      updated = (await this.groupsRepository.update(group_id, groupToSave)).affected !== 0;
    }

    if (group.manages) {
      await this.updateAdminRoles(group_id, group.manages);
    }

    return updated;
  }

  async updateAdminRoles(group_id: number, manages: AdminRoles) {
    /* clear old rules first */
    await this.deleteAdminRoles(group_id);

    /* save new rules and mirror them to acl */
    let aclRules = [];
    for (let item of manages.class) {
      await this.adminGroupsRepository.save({ group: { group_id: group_id }, type: RULE_TYPE.CLASS, value: item });
      aclRules.push({
        type: RULE_TYPE.CLASS,
        _class: item
      });
    }
    for (let item of manages.hwType) {
      await this.adminGroupsRepository.save({ group: { group_id: group_id }, type: RULE_TYPE.HWTYPE, value: item });
      aclRules.push({
        type: RULE_TYPE.HWTYPE,
        hwType: item
      });
    }

    await this.aclService.saveRules(group_id, { statusCode: HttpStatus.OK, data: aclRules });
  }

  async deleteAdminRoles(group_id: number) {
    const rules = await this.adminGroupsRepository.find({ relations: { group: true }, where: { group: { group_id: group_id } } });;
    rules.forEach(
      async (rule) => await this.adminGroupsRepository.delete({ rule_id: rule.rule_id })
    );
  }

  async getUserAdminFeatures(user: UserEntity): Promise<[boolean, AdminFeatures]> {
    let deviceConfig = false;
    let heatmapTiers = false;
    let isManager = false;

    if (user) {
      const groupIds = user.groups.map((group) => group.group_id);
      if (groupIds.includes(1)) {
        return [
          false,
          {
            deviceConfig: true,
            heatmapTiers: true
          }
        ]
      }
      else {
        const rulesRepository = getDataSource().getRepository(AdminGroup);
        for (let groupId of groupIds) {
          const classRules = await rulesRepository.find({ relations: { group: true }, where: { group: { group_id: groupId }, type: RULE_TYPE.CLASS } });
          const hwTypeRules = await rulesRepository.find({ relations: { group: true }, where: { group: { group_id: groupId }, type: RULE_TYPE.HWTYPE } });

          if ((classRules && classRules.length > 0) || (hwTypeRules && hwTypeRules.length > 0)) {
            deviceConfig = true;
            isManager = true;

            for (let rule of classRules) {
              if (rule.value && (rule.value == 'storage')) {
                heatmapTiers = true;
                break;
              }
            }
            if (deviceConfig && heatmapTiers) {
              break;
            }
          }
        }
      }
    }

    return [
      isManager,
      {
        deviceConfig: deviceConfig,
        heatmapTiers: heatmapTiers
      }
    ]
  }

  async getAdminGroupTree(group_id?: number): Promise<ClassConfigFolder[]> {
    let folders = [];
    let classRules = [];
    let hwTypeRules = [];
    if (group_id) {
      const rulesRepository = getDataSource().getRepository(AdminGroup);
      classRules = await rulesRepository.find({ relations: { group: true }, where: { group: { group_id: group_id }, type: RULE_TYPE.CLASS } });
      hwTypeRules = await rulesRepository.find({ relations: { group: true }, where: { group: { group_id: group_id }, type: RULE_TYPE.HWTYPE } });
    }

    const classes = await Architecture.getClasses();
    for (let iClass of classes) {
      let isAllowed = false;
      for (let rule of classRules) {
        if (rule.value && rule.value == iClass.class) {
          isAllowed = true;
          break;
        }
      }
      let classFolder = new ClassConfigFolder(iClass.label, iClass.class, isAllowed);

      if (!['storage', 'san', 'lan', 'backup', 'tape'].includes(iClass.class)) {
        classFolder.children = [];
        const hwTypes = (await Architecture.getHwTypes(false, iClass.class)).filter(
          ht => (ht.class !== 'virtualization') || !['as400', 'linux', 'solaris', 'windows', 'cloudstack'].includes(ht.hw_type)
        );

        for (let hwType of hwTypes) {
          let isAllowed = false;
          for (let rule of hwTypeRules) {
            if (rule.value && rule.value == hwType.hw_type) {
              isAllowed = true;
              break;
            }
          }

          let hwTypeItem = new HwTypeConfigItem(hwType.label, hwType.hw_type, isAllowed);
          classFolder.children.push(hwTypeItem);
        }
      }

      folders.push(classFolder);
    }

    return folders;
  }

  async exportUsers(): Promise<UserEntity[]> {
    // query builder to include passwords
    return await this.usersRepository.createQueryBuilder("users").addSelect('users.password').getMany()
  }

  private tableList: { entity: any, groupKey: string, userIdKey: string }[] = [
    {
      entity: DashboardFolder,
      groupKey: 'group_id',
      userIdKey: 'user_id'
    },
    {
      entity: Dashboard,
      groupKey: 'group_id',
      userIdKey: 'user_id'
    },
    {
      entity: AlertingGroup,
      groupKey: 'group_id',
      userIdKey: 'user_id'
    },
    {
      entity: Report,
      groupKey: 'group_id',
      userIdKey: 'user_id'
    },
    {
      entity: StorageGroup,
      groupKey: 'group_id',
      userIdKey: 'user_id'
    },
    {
      entity: CustomGroupFolder,
      groupKey: 'group_id',
      userIdKey: 'user_id'
    },
    {
      entity: CustomGroup,
      groupKey: 'group_id',
      userIdKey: 'user_id'
    },
    {
      entity: AlertingIntegration,
      groupKey: 'group_id',
      userIdKey: 'user_id'
    },
    {
      entity: MailGroup,
      groupKey: 'group_id',
      userIdKey: 'user_id'
    },
    {
      entity: ZabbixIntegration,
      groupKey: 'group_id',
      userIdKey: 'user_id'
    }
  ];

  async deleteUserFromNonCascadeTables(user_id: number) {

    for (let table of this.tableList) {
      const repo = getDataSource().getRepository(table.entity);
      await repo.update({ [table.userIdKey]: user_id, [table.groupKey]: Not(IsNull()) }, { [table.userIdKey]: null });
      await repo.delete({ [table.userIdKey]: user_id, [table.groupKey]: IsNull() });
    }

  }

  async importUsers(users: UserBase[]): Promise<string[]> {
    let result: string[] = [];
    let existingUsernames: string[] = [];
    const existingUsers = await this.usersRepository.findBy({
      username: In(users.map(user => user.username))
    });
    if (existingUsers && existingUsers.length >= 1) {
      existingUsernames = existingUsers.map(user => user.username);
      for (const existingUser of existingUsers) {
        result.push(`${existingUser.username} already exists, skipped`);
      }
    }
    result.push("Users imported");
    await this.usersRepository.save(
      users.filter(user => !existingUsernames.includes(user.username))
    );

    return result;
  }
}
