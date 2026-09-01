
import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LdapGroupBase } from '@xormon/common/groupsResponse.dto';
import { LdapBase, LdapSave } from '@xormon/common/ldap.dto';
import { SettingsItem } from '@xormon/common/settings.dto';
import { uniqueArrayFilterFce } from '@xormon/common/util/util';
import { Group } from '@xormon/entity/group.entity';
import { GroupLdapGroup } from '@xormon/entity/groupLdapGroup.entity';
import { Ldap } from '@xormon/entity/ldap.entity';
import { LdapGroup } from '@xormon/entity/ldapGroup.entity';
import * as fs from 'node:fs';
import { Client, Entry, EqualityFilter, SearchOptions } from 'ldapts';
import { ConnectionOptions, rootCertificates } from 'node:tls';
import { In, Repository } from 'typeorm';
import { Settings } from '../configuration/Settings';
import { LoggerFactory } from '../log/WinstonLogger';
import { LdapCertService } from './ldap.cert.service';
import { LdapUtil } from './ldap.util';
import { chunk, uniq } from 'lodash';
import { XormonException } from "../../exception/xormon.exception";

const BASE_ATTRIBUTES = ['dn', 'cn'] as const;

type EntryValue = Entry['cn'];

interface LdapWithUserGroups {
  ldap_id: string;
  groups: string[];
  readonly: boolean;
  email?: string;
}

const CHUNK_SIZE = 1000;

@Injectable()
export class LdapService {
  static readonly logger = LoggerFactory('ldap');
  private readonly log = LdapService.logger;

  private settings: SettingsItem = {};

  constructor(
    private readonly ldapCertService: LdapCertService,
    @InjectRepository(Ldap) private readonly ldapRepository: Repository<Ldap>,
    @InjectRepository(LdapGroup) private readonly ldapGroupsRepository: Repository<LdapGroup>,
    @InjectRepository(GroupLdapGroup) private readonly groupLdapGroupsRepository: Repository<GroupLdapGroup>,
  ) {
  }

  async getLdaps(): Promise<Ldap[]> {
    return await this.ldapRepository.find({
      relations: {
        _groups: true
      }
    });
  }

  async getLdap(ldap_id: string): Promise<Ldap> {
    return await this.ldapRepository.findOne({
      where: {
        ldap_id: ldap_id
      },
      relations: {
        _groups: true
      }
    });
  }

  async saveLdap(ldapOrSave: LdapSave | Ldap): Promise<Ldap> {
    const ldap = ldapOrSave as Ldap;
    if (ldap._groups) {
      this.log.debug('Upserting LDAP groups', ldap._groups.length);
      // PostgreSQL parameter limitation and no chunk option in TypeORM
      for (const groupChunk of chunk(ldap._groups, CHUNK_SIZE)) {
        // ldap save fails to update nested collection with composite PK, so upserting groups separately
        await this.ldapGroupsRepository.upsert(groupChunk, ['ldap_group', 'ldap_id']);
      }
      delete ldap._groups;
    }
    this.log.debug('Saving LDAP configuration', ldap.label);
    const saved = await this.ldapRepository.upsert(ldap, ['ldap_id']);
    const result = saved?.generatedMaps?.[0] as Ldap;
    if (result?.ldap_id) {
      return result;
    } else {
      return null;
    }
  }

  async deleteLdap(ldap_id: string): Promise<boolean> {
    const deleted = await this.ldapRepository.delete({ ldap_id: ldap_id });
    return deleted.affected === 1;
  }

  async getLdapGroups(): Promise<LdapGroup[]> {
    return await this.ldapGroupsRepository.find({
      relations: {
        _ldap: true
      }
    });
  }

  async getGroupsByLdapGroups(ldap_id: string, ldap_groups: string[]): Promise<Group[]> {
    return (await this.groupLdapGroupsRepository.find({
      where: {
        ldap_id: ldap_id,
        ldap_group: In(ldap_groups)
      },
      relations: {
        _group: true
      }
    })).map(ldap_group => {
      return ldap_group._group;
    });
  }

  async updateGroupLdapGroups(group_id: number, ldap_groups: LdapGroupBase[]) {
    await this.groupLdapGroupsRepository.delete({ group_id: group_id });
    return await this.groupLdapGroupsRepository.save(ldap_groups.map(ldap_group => {
      return {
        group_id: group_id,
        ldap_id: ldap_group.ldap_id,
        ldap_group: ldap_group.ldap_group
      };
    }));
  }

  async saveLdapGroups(ldapGroups: Partial<LdapGroup>[]): Promise<boolean> {
    return (await this.ldapGroupsRepository.save(ldapGroups, { chunk: CHUNK_SIZE })).length === ldapGroups.length;
  }

  async deleteLdapGroups(ldap_id: string): Promise<void> {
    await this.groupLdapGroupsRepository.delete({
      ldap_id: ldap_id
    });
    await this.ldapGroupsRepository.delete({
      ldap_id: ldap_id
    });
  }

  async deleteGroups(groups: LdapGroup[]) {
    this.log.debug('Deleting LDAP groups', groups.length);
    for (const groupChunk of chunk(groups, CHUNK_SIZE)) {
      await this.ldapGroupsRepository.createQueryBuilder().delete().whereInIds(groupChunk.map(({ ldap_group, ldap_id }) => ({ ldap_group, ldap_id }))).execute();
    }
    return true;
  }

  async testLdapAllGroups(ldapData: LdapSave) {
    const client = await this.createClient(ldapData);
    try {
      await this.handleLogin(client, ldapData);

      const groupBaseDN = (ldapData.group_base?.trim() ? (ldapData.group_base + ',') : '') + ldapData.base_dn;

      const allGroups = await this.search({
        ...ldapData,
        base_dn: groupBaseDN
      }, {
        filter: '(objectClass=' + ldapData.group_object_class + ')',
        scope: 'sub'
      }, client);

      return allGroups.filter(uniqueArrayFilterFce((a, b) => a.dn === b.dn));
    } finally {
      client.unbind();
    }
  }

  private search(ldapData: LdapBase, opts: SearchOptions, client: Client, attrs?: string[]) {

    this.log.info(`[Search]: ${ldapData.base_dn}\n\t${JSON.stringify(opts)}`);

    const attributes: string[] = [...BASE_ATTRIBUTES];
    if (attrs)
      attributes.push(...attrs);
    const options: SearchOptions = {
      paged: { pageSize: +this.settings.LDAP_PAGE_SIZE || 500 }, timeLimit: +this.settings.LDAP_TIMEOUT_SEC || 3600,
      attributes: attributes.filter(Boolean), ...opts
    };
    this.log.debug('Search opts', options);

    return new Promise<Entry[]>((resolve, reject) => (async () => {
      try {
        const paginator = client.searchPaginated(ldapData.base_dn, options);
        const data: Entry[] = [];
        let page = 0;
        for await (const searchPage of paginator) {
          this.log.debug(`[Search results][page ${++page}]:`, searchPage.searchEntries);
          for (const entry of searchPage.searchEntries) {
            data.push({ ...entry, dn: LdapUtil.trimDN(entry.dn).toLowerCase() });
          }
        }
        this.log.info('[Total search results]: ' + data.length);
        resolve(data);
      } catch (e) {
        reject(e);
      }
    })());
  }

  private async createClient(ldapData: LdapBase) {
    Settings.get({ keys: ['LDAP_PAGE_SIZE', 'LDAP_TIMEOUT_SEC'] }).then(values => {
      this.settings = values;
    }, reason => this.log.error('Failed to get settings', reason));

    this.log.info(`[Client]: url: ${ldapData.url.map(url => ldapData.protocol + '://' + url)}, cfg: ${ldapData.label}`);

    const certs = await this.ldapCertService.getLdapCertificates();

    return new Client({
      // array of ldap url
      url: ldapData.url.map(url => ldapData.protocol + '://' + url)[0],
      //reconnect: true,
      //idleTimeout: 3600000,
      tlsOptions: ldapData.protocol === 'ldaps' && {
        ca: [...rootCertificates, ...(certs?.length ? certs.map(lc => fs.readFileSync(lc.path)) : [])],
        checkServerIdentity: () => undefined,
        //rejectUnauthorized: false
      } as ConnectionOptions
    });
  }

  private getBindDN(ldapData: LdapSave) {
    let bindDN: string;
    const fullLogin = (ldapData.user_prefix || '') + ldapData.login + (ldapData.user_postfix || '');
    if (ldapData.technical) {
      bindDN = ldapData.login;
    }
    else if (ldapData.full_dn_auth) {
      bindDN = `${ldapData.user_filter_attribute}=${fullLogin},`;
      if (ldapData.user_base) {
        bindDN += ldapData.user_base + ',';
      }
      bindDN += ldapData.base_dn;
    } else
      bindDN = fullLogin;
    this.log.info(`[Bind]: ${bindDN}`);
    return bindDN;
  }

  private async getUserProps(ldapData: LdapBase, client: Client, bindDN: string) {
    const attributes = [...BASE_ATTRIBUTES, ldapData.group_filter_attribute, ldapData.group_filter_match, ldapData.user_email_attribute,
    ldapData.primary_group_user_attr, ldapData.primary_group_group_attr];
    let result: Entry[];
    if (ldapData.full_dn_auth) {
      result = await this.search({ ...ldapData, base_dn: bindDN }, { filter: '(objectClass=*)', scope: 'base' },
        client, attributes);
    } else {
      const usernameNormalized = bindDN.substring(bindDN.lastIndexOf('\\') + 1).toLowerCase();
      result = await this.search(ldapData,
        { filter: `(&(objectClass=${ldapData.user_object_class})(${ldapData.user_filter_attribute}=${usernameNormalized}))`, scope: 'sub' },
        client, attributes);
    }

    if (result.length != 1) {
      throw new Error(`${result.length} objects found for user ${bindDN}\nUser props: ` + JSON.stringify(result));
    };

    return result[0];
  }

  private getLdapValueAsString(entry: EntryValue) {
    if (!entry) return null;
    const single = Array.isArray(entry) ? entry[0] : entry;
    return single?.toString();
  }

  private getLdapValueAsArray(entry: EntryValue): string[] {
    if (!entry) return [];
    return Array.isArray(entry) ? entry.map(e => e.toString()) : [entry.toString()];
  }

  private async getPrimaryGroups(ldapData: LdapBase, client: Client, userProps: Entry): Promise<string[]> {
    const primaryGroups: Entry[] = [];
    if (ldapData.primary_group_group_attr && ldapData.primary_group_user_attr && userProps[ldapData.primary_group_user_attr]) {
      try {
        if (ldapData.primary_group_user_attr.trim().toLowerCase() === 'primarygroupid' && ldapData.primary_group_group_attr.trim().toLowerCase() === 'objectsid') { // MS AD
          const primarGroupID = userProps[ldapData.primary_group_user_attr];
          const userSid = LdapUtil.sidBufferToString(userProps[ldapData.primary_group_group_attr] as Buffer);
          const pgSid = userSid.substring(0, userSid.lastIndexOf('-') + 1) + primarGroupID;
          primaryGroups.push(...await this.search(ldapData, { filter: `(&(objectSid=${pgSid}))` }, client));
        } else {
          const gid = userProps[ldapData.primary_group_user_attr];
          primaryGroups.push(...await this.search(ldapData, { filter: `(&(${ldapData.primary_group_group_attr}=${gid})(objectClass=${ldapData.group_object_class}))` }, client));
        }
      }
      catch (e) {
        this.log.error('Failed to get primary groups', e);
      }
    }
    const primaryGroupsDNs = primaryGroups.map(e => e.dn);
    this.log.debug('Primary groups', primaryGroupsDNs);
    return primaryGroupsDNs;
  }

  private async getUserGroups(ldapData: LdapBase, client: Client, bindDN: string, userProps: Entry): Promise<string[]> {
    let matchValue = bindDN;
    if (!ldapData.full_dn_auth) {
      if (ldapData.group_filter_type === 'user') {
        const groups = userProps[ldapData.group_filter_attribute];
        return this.getLdapValueAsArray(groups);
      }
      matchValue = this.getLdapValueAsString(userProps[ldapData.group_filter_match]);
      if (Array.isArray(matchValue)) matchValue = matchValue[0];
    } else if (ldapData.group_filter_type === 'user') {
      return this.getLdapValueAsArray(userProps[ldapData.group_filter_attribute]);
    } else { // group filter with match
      matchValue = this.getLdapValueAsString(userProps[ldapData.group_filter_match]);
    }

    matchValue = LdapUtil.escapeFilter(matchValue);

    return (await this.search(ldapData, {
      filter: `(&(objectClass=${ldapData.group_object_class})(${ldapData.group_filter_attribute}=${matchValue}))`,
      scope: 'sub'
    }, client)).map(group => group.dn);
  }

  async login(username: string, password: string): Promise<LdapWithUserGroups> {
    const ldaps = await this.getLdaps();

    const errors = [];

    for (const ldapData of ldaps) {
      if (ldapData.disabled) continue;

      const client = await this.createClient(ldapData);

      try {
        return await this.handleLogin(client, { ...ldapData, login: username, password });
      } catch (e) {
        errors.push(e);
      } finally {
        await client.unbind();
      }
    }
    this.log.error(errors);
    return null;
  }

  private async handleLogin(client: Client, ldapData: LdapSave): Promise<LdapWithUserGroups> {
    const bindDN = this.getBindDN(ldapData);

    await new Promise<void>((resolve, reject) => {
      client.bind(bindDN, ldapData.password).then(() => resolve(), reason => reject(reason));
    });

    if (ldapData.technical) {
      return {
        ldap_id: ldapData.ldap_id,
        groups: [],
        readonly: true
      };
    }
    const userProps = await this.getUserProps(ldapData, client, bindDN);
    const primary = await this.getPrimaryGroups(ldapData, client, userProps);
    const groups = uniq([...primary, ...(await this.getUserGroups({ ...ldapData }, client, bindDN, userProps))].map(s => s.toLocaleLowerCase()));
    if (ldapData.required_user_group && !ldapData.technical) {
      if (!this.containsGroup(ldapData.required_user_group, groups)) {
        this.log.warn(`User ${bindDN} authenticated but doesn't have required group ${ldapData.required_user_group}`);
        throw new XormonException('login failed', HttpStatus.BAD_REQUEST, 'group required');
      }
    }

    return {
      ldap_id: ldapData.ldap_id,
      groups,
      readonly: ldapData.readonly_user_group?.some(rg => this.containsGroup(rg, groups)),
      email: this.getLdapValueAsString(userProps[ldapData.user_email_attribute])
    };
  }

  private containsGroup(group: string, groups: string[]) {
    const normalizedGroup = LdapUtil.trimDN(group).toLowerCase();
    return groups.includes(normalizedGroup);
  }
}
