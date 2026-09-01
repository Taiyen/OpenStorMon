import { HttpException, HttpStatus, Module, UnauthorizedException } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Group } from '@xormon/common/groupsResponse.dto';
import { RegisterUserDTO, UpdateLoggedUserDTO, UpdateUserDTO } from '@xormon/common/usersResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { Dashboard } from '@xormon/entity/dashboard.entity';
import { Group as GroupEntity } from '@xormon/entity/group.entity';
import { GroupLdapGroup } from '@xormon/entity/groupLdapGroup.entity';
import { User as UserEntity } from '@xormon/entity/user.entity';
import { Request } from 'express';
import { In, IsNull, LessThan, LessThanOrEqual } from 'typeorm';
import { App } from '../configuration/App';
import { ApiKey } from '../public/ApiKey';
import { RecentlySearchedWrapper } from '../search/RecentlySearchedWrapper';
import { Settings } from '../configuration/Settings';
import { Version } from '@xormon/entity/version.entity';
import { auditEventId } from '@xormon/entity/auditEvent.entity';
import { Audit as AuditEntity} from '@xormon/entity/audit.entity';
import { Audit} from '@xormon/service/configuration/Audit';
import { XormonException } from '@xormon/exception/xormon.exception';
import { StatusCodeParser } from 'ldapts';
import { PasswordUtil } from "@xormon/common/util/PasswordUtil";
import { SettingKey } from "@dto/settings.dto";
import { Session } from '@xormon/entity/session.entity';
import { AlertingGroup } from "../../entity/alertingGroup.entity";
import { Report } from '@xormon/entity/report.entity';
import { UserPasswordHistory } from '@xormon/entity/userPasswordHistory.entity';

@Module({
  imports: [TypeOrmModule.forFeature([UserEntity])],
})
export class User {
  static bcrypt = require('bcryptjs');
  private static readonly MAX_STORED_PASSWORD_HISTORY = 10;

  /**
   * Number of latest passwords that cannot be reused.
   * Includes current password.
   */
  static async getPasswordHistoryCount(): Promise<number> {
    const settings = await Settings.get({ keys: ['PASSWORD_HISTORY_COUNT'] });
    const parsed = Number(settings.PASSWORD_HISTORY_COUNT);

    if (!Number.isFinite(parsed)) {
      return 1;
    }

    return Math.max(0, Math.min(this.MAX_STORED_PASSWORD_HISTORY, Math.floor(parsed)));
  }

  private static async getCurrentPasswordHash(userId: number): Promise<string | null> {
    const userWithPassword = await getDataSource()
      .getRepository(UserEntity)
      .findOne({
        where: { user_id: userId },
        select: {
          password: true,
        },
      });

    return userWithPassword?.password ?? null;
  }

  /**
   * Returns disallowed password hashes for reuse validation.
   * First item is always current user password hash (if available),
   * remaining items are latest historical hashes.
   */
  private static async getDisallowedPasswordHashes(userId: number, historyCount: number): Promise<string[]> {
    if (historyCount <= 0) {
      return [];
    }

    const currentPasswordHash = await this.getCurrentPasswordHash(userId);
    if (!currentPasswordHash) {
      return [];
    }

    if (historyCount === 1) {
      return [currentPasswordHash];
    }

    const historyHashes = await getDataSource().getRepository(UserPasswordHistory).find({
      where: { user_id: userId },
      order: { createdAt: 'DESC' },
      take: historyCount - 1,
    });

    return [
      currentPasswordHash,
      ...historyHashes.map(item => item.password_hash),
    ];
  }

  /**
   * Persists previous current hash into history and trims old records.
   */
  private static async addPasswordHashToHistory(userId: number, previousHash: string): Promise<void> {
    const repository = getDataSource().getRepository(UserPasswordHistory);

    await repository.save({
      user_id: userId,
      password_hash: previousHash,
    });

    const idsToDelete = await repository
      .createQueryBuilder('uph')
      .select('uph.user_password_history_id', 'id')
      .where('uph.user_id = :userId', { userId })
      .orderBy('uph.created_at', 'DESC')
      .addOrderBy('uph.user_password_history_id', 'DESC')
      .offset(this.MAX_STORED_PASSWORD_HISTORY)
      .getRawMany();

    if (idsToDelete.length > 0) {
      await repository.delete(idsToDelete.map(row => row.id));
    }
  }

  static async authByEmail(email: string, password: string): Promise<UserEntity> {
    const user = await getDataSource().getRepository(UserEntity)
      .createQueryBuilder('users')
      .addSelect('users.password')
      .where("email = '" + email + "'")
      .getOne();
    if (user) {
      const match = await this.bcrypt.compareSync(password, user.password);
      return match ? user : null;
    } else {
      return null;
    }
  }

  static async getUserById(userId: number, withGroups: boolean = false) {
    const user = await getDataSource().getRepository(UserEntity).findOne({
      where: {
        user_id: userId
      },
      relations: {
        groups: withGroups ? true : false
      }
    });

    if (user.ldap_id && withGroups) {
      user.groups = await getDataSource().getRepository(GroupEntity).find({
        relations: {
          _groupLdapGroups: true
        }, where: {
          _groupLdapGroups: {
            ldap_id: user.ldap_id
          }
        }
      });
    }

    return user;
  }

  static async getUserByToken(token: string) {
    token = token.replace('Bearer ', '');
    const jwt = require('jsonwebtoken');
    //const settings = new Settings();
    const secret = App.getSecret();

    const decoded = await jwt.verify(token, secret);

    return await getDataSource().getRepository(UserEntity).findOneBy({ username: decoded.username });
  }

  static async getLastLoggedVersion(user: UserEntity): Promise<string> {
    if (user.logged === null) {
      return null;
    }

    const splitVersion = (version: string) => {
      const versionSplit = version.split(".");
      return `${versionSplit[0]}.${versionSplit[1]}`;
    }

    if ((await getDataSource().getRepository(Version).find()).length == 0) {
      return splitVersion(App.getVersion());
    }

    const lastLogin = await getDataSource().getRepository(AuditEntity).find({
      where: {
        user_id: user.user_id,
        event: auditEventId.LOGIN
      },
      take: 2,
      order: {
        time: 'DESC'
      }
    });

    if (!lastLogin || !lastLogin[1]) {
      return splitVersion(App.getVersion());
    }

    const version = await getDataSource().getRepository(Version).findOne({
      where: {
        upgraded: LessThan(new Date(lastLogin[1].time))
      },
      order: {
        upgraded: 'DESC'
      }
    })

    if (version) {
      return splitVersion(version.version);
    }

    return null;
  }

  static async lastLoggedVersion(user: UserEntity) {
    let userLastLoggedVersion = await getDataSource().getRepository(UserEntity).findOne({
      where: {
        username: user.username
      }
    })
    return userLastLoggedVersion.lastLoggedVersion;
  }

  static async setLastLoggedVersion(user: UserEntity, lastLoggedVersion: string) {
    await getDataSource()
      .getRepository(UserEntity)
      .update({ username: user.username }, { lastLoggedVersion: lastLoggedVersion });
  }

  static getWsTokenByRequest(req: Request) {
    return req.session['wsToken'];
  }

  static async getUserIdByWsToken(wsToken: string) {
    const session = await getDataSource()
      .getRepository(Session)
      .createQueryBuilder('session')
      .select()
      .where('session.sess ::jsonb @> :sess', {
        sess: {
          wsToken: wsToken
        }
      })
      .getOne();

    if (session) {
      return session.sess['userId'];
    } else {
      return null;
    }
  }

  static async getUserByRequest(req: Request, withGroups: boolean = false): Promise<UserEntity> {
    if (req.session['userId']) {
      // User by session

      const user = withGroups
        ? await getDataSource().getRepository(UserEntity).findOne({
          where: {
            user_id: req.session['userId']
          }, relations: {
            groups: true,
            _ldap: true,
          }
        })
        : await getDataSource().getRepository(UserEntity).findOneBy({
          user_id: req.session['userId']
        });

      if ((user.ldap_id || user.sso_server) && withGroups && Array.isArray(req.session['groups'])) {
        // tmp solution
        user.groups = await getDataSource().getRepository(GroupEntity).findBy({
          group_id: In(req.session['groups'])
        });
      }

      if (user.configuration === null) {
        user.configuration = {};
      }

      return user;


    } else if (req.header('apiKey') || req.header('apikey')) {
      const user = await ApiKey.getUserByRequest(req, withGroups);

      if (!user) {
        return null;
      }

      if (user.ldap_id && withGroups) {
        const groups = await getDataSource().getRepository(GroupLdapGroup).find({
          where: {
            ldap_id: user.ldap_id,
          },
          relations: {
            _group: true,
          }
        });
        const groupMap: Record<number, any> = {};
        for (const group of groups) {
          const { group_id } = group;
          groupMap[group_id] = group._group;
        }
        user.groups = Object.values(groupMap);
      }

      return user;

    } else if (req.cookies['xormon-token'] || (req.header('authorization') && req.header('authorization').includes('Bearer'))) {
      // user by JWT token

      const codedToken = req.cookies['xormon-token'] ? req.cookies['xormon-token'] : req.header('authorization').replace('Bearer ', '');

      const jwt = require('jsonwebtoken');
      const secret = App.getSecret();
      const decoded = await jwt.verify(codedToken, secret);

      const user = withGroups
        ? await getDataSource().getRepository(UserEntity).findOne({
          where: {
            username: decoded.username
          }, relations: {
            groups: true
          }
        })
        : await getDataSource().getRepository(UserEntity).findOneBy({
          username: decoded.username
        });

      if (user.ldap_id && withGroups) {
        // tmp solution
        user.groups = await getDataSource().getRepository(GroupEntity).findBy({
          name: In(decoded.groupLabels)
        });
      }

      return user;
    } else {
      return null;
    }
  }

  static async authByUsername(username: string, password: string): Promise<UserEntity> {
    const user = await getDataSource().getRepository(UserEntity)
      .createQueryBuilder('users')
      .addSelect('users.password')
      .where("username = :username and sso_server IS NULL", { username: username })
      .getOne();
    if (user) {
      const match = await this.bcrypt.compareSync(password, user.password);
      return match ? user : null;
    } else {
      return null;
    }
  }

  static async setLastLogged(user_id): Promise<void> {
    await getDataSource().getRepository(UserEntity).update(user_id, { logged: new Date().toISOString() });
  }

  static async register(user: RegisterUserDTO): Promise<UserEntity> {
    const salt = await this.bcrypt.genSaltSync(10);

    const settings = await Settings.get({
      keys: ['GLOB_DEFAULT_TIMEZONE'],
      prefix: SettingKey.PASSWORD.PREFIX,
    });
    SettingKey.PASSWORD.reType(settings);

    if (!PasswordUtil.isStrong(user.password, settings)) {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'Password violates strength rules',
          error: 'User not created',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    let register = new UserEntity();
    register.username = user.username;
    register.email = user.email;
    register.timezone = user.timezone
      ? user.timezone
      : settings.GLOB_DEFAULT_TIMEZONE
        ? settings.GLOB_DEFAULT_TIMEZONE
        : undefined;
    register.configuration = user.configuration ? user.configuration : {};
    register.configuration.searchHistoryLimit = register.configuration.searchHistoryLimit ? register.configuration.searchHistoryLimit : RecentlySearchedWrapper.MAX_SIZE;
    register.password = await this.bcrypt.hashSync(user.password, salt);
    register.active = user.active ? user.active : true;
    register.readonly = (user.readonly === true);
    register.passwordNeverExpires = user.passwordNeverExpires;

    let groups: Group[] = [];
    const entityManager = getDataSource();
    for (let i = 0; i < user.groups_id.length; i++) {
      const group = await entityManager.getRepository(GroupEntity).findOneBy({ group_id: user.groups_id[i] });
      if (group) {
        groups.push(group);
      }
    }
    register.groups = groups;

    const registered = await entityManager.getRepository(UserEntity).save(register);

    if (registered.user_id) {

      // create default dashboard
      const dashboard = await getDataSource().getRepository(Dashboard).save({
        label: 'DefaultDashboard',
        parent: null,
        type: 'personal',
        user_id: registered.user_id
      });

      if (dashboard) {
        registered.dashboard_id = dashboard.dashboard_id;
        await entityManager.getRepository(UserEntity).save(registered);
      }

      return registered;
    } else {
      return null;
    }
  }

  static async update(user_id: number, update: Partial<UpdateUserDTO | UpdateLoggedUserDTO>, logged: boolean = false, sameUser?: boolean): Promise<UserEntity> {
    const salt = await this.bcrypt.genSaltSync(10);

    const entityManager = getDataSource();
    let groups: Group[] = [];

    let user = await entityManager.getRepository(UserEntity).findOneBy({ user_id: user_id });
    if (user === undefined) {
      return null;
    }

    for (const updateItem in update) {
      if (updateItem === 'username') {
        continue;
      }

      if (updateItem === 'configuration') {

        if (typeof update[updateItem] === 'object' && Object.keys(update[updateItem]).length >= 1) {
          for (const key in update[updateItem]) {
            user.configuration[key] = update[updateItem][key];
          }
        }

        if (user.configuration.searchHistoryLimit === undefined) {
          user.configuration.searchHistoryLimit = RecentlySearchedWrapper.MAX_SIZE;
        }

      } else if (updateItem === 'groups_id') {
        for (const element of update['groups_id']) {
          const group = await entityManager.getRepository(GroupEntity).findOneBy({ group_id: element });
          if (group) {
            groups.push(group);
          }
        }
        user.groups = groups;

        if (user.dashboard_id) {
          // delete the default dashboard if it is in a group where I am no longer a member
          const defaultDashboard = await getDataSource().getRepository(Dashboard).findOneBy({
            dashboard_id: user.dashboard_id
          });
          if (defaultDashboard.group_id && !user.groups.map(g => g.group_id).includes(defaultDashboard.group_id)) {
            user.dashboard_id = null;
          }
        }
      } else if (updateItem === 'password') {
        if (update[updateItem] === undefined || update[updateItem] === null) {
          continue;
        }
        const settings = await Settings.get({
          prefix: SettingKey.PASSWORD.PREFIX,
        });
        SettingKey.PASSWORD.reType(settings);
        if (!PasswordUtil.isStrong(update[updateItem], settings)) {
          throw new HttpException(
            {
              statusCode: HttpStatus.BAD_REQUEST,
              message: 'Password violates strength rules',
              error: 'User not updated',
            },
            HttpStatus.BAD_REQUEST
          );
        }
        if (logged) {
          if (!update['oldPassword'] || !await this.authByUsername(user.username, update['oldPassword'])) {
            throw new HttpException(
              {
                statusCode: HttpStatus.BAD_REQUEST,
                message: 'The actual password is incorrect',
                error: 'User not updated',
              },
              HttpStatus.BAD_REQUEST
            );
          }
        }

        const passwordHistoryCount = await this.getPasswordHistoryCount();
        const disallowedHashes = await this.getDisallowedPasswordHashes(user.user_id, passwordHistoryCount);

        for (const disallowedHash of disallowedHashes) {
          const isReuse = await this.bcrypt.compare(update['password'], disallowedHash);
          if (isReuse) {
            const message = passwordHistoryCount <= 1
              ? 'New password must be different from the current password'
              : `New password must be different from the current and last ${passwordHistoryCount - 1} previous passwords`;

            throw new HttpException(
              {
                statusCode: HttpStatus.BAD_REQUEST,
                message,
                error: 'User not updated',
              },
              HttpStatus.BAD_REQUEST
            );
          }
        }

        if (disallowedHashes[0]) {
          await this.addPasswordHashToHistory(user.user_id, disallowedHashes[0]);
        }

        user[updateItem] = await this.bcrypt.hashSync(update[updateItem], salt);
        user['passwordUpdatedAt'] = new Date();

      } else if (updateItem === 'active') {
        if (user.user_id !== 1) {
          user[updateItem] = update[updateItem];

          if (update[updateItem] === false) {
            await getDataSource().getRepository(Report).update({ user_id: user.user_id, group_id: IsNull() }, { disabled: true });
            await getDataSource().getRepository(AlertingGroup).update({ user_id: user.user_id, group_id: IsNull() }, { disabled: true });
          }
        }
      } else if (updateItem === 'locked') {
        if (sameUser) {
          const lockMessage = update.locked ? 'lock' : 'unlock';
          throw new HttpException(
            {
              statusCode: HttpStatus.BAD_REQUEST,
              message: `Cannot ${lockMessage} your account`,
              error: 'User not updated',
            },
            HttpStatus.BAD_REQUEST
          );
        } else {
          user.locked = update.locked;
          if (!user.locked) {
            user.failed_login_attempts = 0;
          }
        }

      } else if (['active', 'readonly'].includes(updateItem)) {
        if (user.user_id !== 1) {
          user[updateItem] = update[updateItem];
        }
      } else if (typeof update[updateItem] === "boolean") {
        user[updateItem] = update[updateItem];
      } else if (updateItem === "email") {
        if (update[updateItem] === '') {
          user[updateItem] = null;
        } else {
          user[updateItem] = update[updateItem] ? update[updateItem] : user[updateItem];
        }
      } else {
        user[updateItem] = update[updateItem] ? update[updateItem] : user[updateItem];
      }

    }

    const updated = await entityManager.getRepository(UserEntity).save(user);

    if (updated && updated.user_id == user_id) {
      return updated;
    } else {
      return null;
    }
  }

  static async incrementLoginAttempt(username: string) {
    const failedLoginAttempts = await getDataSource()
      .getRepository(UserEntity)
      .findOne({
        where: { username },
        select: ['failed_login_attempts']
      })
    try {
      if (!failedLoginAttempts) {
        throw new XormonException(`User with username "${username}" not found.`, HttpStatus.NOT_FOUND);
      }
      const settings = await Settings.get({
        keys: ['GLOB_FAILED_LOGIN_ATTEMPTS_LIMIT']
      })
      const failedLoginAttemptsLimitSettings = settings['GLOB_FAILED_LOGIN_ATTEMPTS_LIMIT'];

      // prevent integer overflow in db
      if (!(failedLoginAttempts.failed_login_attempts > (+failedLoginAttemptsLimitSettings) + 100)) {
        await getDataSource().getRepository(UserEntity).increment({ username }, 'failed_login_attempts', 1);
      }
    } catch (e) {
      console.error('Error', e);
    }
  }

  static async resetLoginAttempts(username: string) {
    return await getDataSource().getRepository(UserEntity).update({ username }, { failed_login_attempts: 0, locked: false });
  }

  // only admin can lock/unlock user
  static async lockUserByUsername(username: string) {
    await getDataSource().getRepository(UserEntity).update({ username }, { locked: true })
  }

  static async unlockUserByUsername(username: string) {
    await getDataSource().getRepository(UserEntity).update({ username }, { locked: false })
  }

  static async isUserLocked(username: string): Promise<boolean | null> {
    const user = await getDataSource()
      .getRepository(UserEntity)
      .findOne({
        where: { username },
        select: ['locked']
      });

    return user ? user.locked : null;
  }

  static async checkLoginAttemptsLimit(username: string) {
    const settings = await Settings.get({
      keys: ['GLOB_FAILED_LOGIN_ATTEMPTS_LIMIT']
    })
    const failedLoginAttemptsLimitSettings = settings['GLOB_FAILED_LOGIN_ATTEMPTS_LIMIT'];

    const failedLoginAttempts = await getDataSource()
      .getRepository(UserEntity)
      .findOne({
        where: { username },
        select: ['failed_login_attempts']
      })
    try {
      if (failedLoginAttempts.failed_login_attempts >= Number(failedLoginAttemptsLimitSettings) - 1) {
        await this.lockUserByUsername(username);
        throw new XormonException("Your account is locked due to failed login attempts", HttpStatus.FORBIDDEN)
      } else {
        await this.unlockUserByUsername(username)
      }
    } catch (e) {
      console.error('Error', e);
    }
  }

  static async logFailedLoginAttempt(req, username: string) {
    await Audit.log(req, auditEventId.LOGIN_FAILED,username);
  }

  static async findUserByUsername(username: string) {
    if (!username) {
      return null;
    }
    return await getDataSource()
      .getRepository(UserEntity)
      .findOne({
        where: { username }
      });
  }

  static async findUserByUsernameWithPassword(username: string) {
    return await getDataSource()
      .getRepository(UserEntity)
      .findOne({
        where: { username },
        select: {
          password: true,
        },
      });
  }

  static showReleaseNote(actualVersion: string, lastLoggedVersion: string | null): boolean {
    if (!lastLoggedVersion) {
      return false;
    }
    return actualVersion > lastLoggedVersion.split('.').slice(0, 2).join('.')
  }

  // Returns true if the user's password has expired based on password policy settings.

  // Priority:
  // 1. If password policy is disabled (PASSWORD_ENABLED = false) => never expires
  // 2. If user has passwordNeverExpires = true => never expires (per-user override)
  // 3. If PASSWORD_EXPIRATION_DAYS = 0 => never expires
  // 4. Otherwise, expires after PASSWORD_EXPIRATION_DAYS days since passwordUpdatedAt

  static async isPasswordExpired(passwordUpdatedAt: Date, passwordNeverExpires: boolean = false): Promise<boolean> {
    if (passwordNeverExpires) {
      return false;
    }
    const settings = await Settings.get({ keys: ['PASSWORD_ENABLED', 'PASSWORD_EXPIRATION_DAYS'], prefix: SettingKey.PASSWORD.PREFIX });
    SettingKey.PASSWORD.reType(settings);
    if (!settings.PASSWORD_ENABLED) {
      return false;
    }
    if (+settings.PASSWORD_EXPIRATION_DAYS === 0) {
      return false;
    }
    return (Date.now() - passwordUpdatedAt.getTime()) > +settings.PASSWORD_EXPIRATION_DAYS * 86400000;
  }
}
