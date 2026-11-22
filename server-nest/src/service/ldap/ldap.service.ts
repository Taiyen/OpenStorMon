import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LDAP_GROUP_FILTER_TYPE } from '@const/ldap.constants';
import { LdapGroupBase } from '@dto/groupsResponse.dto';
import { LdapBase, LdapSave } from '@dto/ldap.dto';
import { SettingsItem } from '@dto/settings.dto';
import { uniqueArrayFilterFce } from '@common/util/util';
import { trustedCACertificates } from '@xormon/util/CertUtil';
import { Group } from '@entity/group.entity';
import { GroupLdapGroup } from '@entity/groupLdapGroup.entity';
import { Ldap } from '@entity/ldap.entity';
import { LdapGroup } from '@entity/ldapGroup.entity';
import * as fs from 'node:fs';
import { Client, Entry, SearchOptions } from 'ldapts';
import { ConnectionOptions } from 'node:tls';
import { In, Repository } from 'typeorm';
import { Transactional } from 'typeorm-transactional';
import { Crypto } from '../configuration/Crypto';
import { Settings } from '../configuration/Settings';
import { LoggerFactory } from '../log/WinstonLogger';
import { LdapCertService } from './ldap.cert.service';
import { LdapUtil } from './ldap.util';
import { chunk, uniq } from 'lodash';
import { XormonException } from '../../exception/xormon.exception';

const BASE_ATTRIBUTES = ['dn', 'cn'] as const;

type EntryValue = Entry['cn'];

interface LdapWithUserGroups {
  ldap_id: string;
  groups: string[];
  readonly: boolean;
  email?: string;
}

const CHUNK_SIZE = 1000;

/** How long a save may reuse the groups its test read. Long enough for an interrupted admin to come back. */
const TESTED_GROUPS_TTL_MS = 15 * 60 * 1000;
/** Only the DNs are held, so the worst case is roughly 10 MB per configuration of a 100k group directory. */
const TESTED_GROUPS_MAX = 8;

@Injectable()
export class LdapService {
  static readonly logger = LoggerFactory('ldap');
  private readonly log = LdapService.logger;

  private settings: SettingsItem = {};

  /** Group DNs read by a test, waiting for the save that follows it. Dropped on read or when the timer fires. */
  private readonly testedGroups = new Map<string, { dns: string[], expiry: NodeJS.Timeout; }>();

  constructor(
    private readonly ldapCertService: LdapCertService,
    @InjectRepository(Ldap) private readonly ldapRepository: Repository<Ldap>,
    @InjectRepository(LdapGroup) private readonly ldapGroupsRepository: Repository<LdapGroup>,
    @InjectRepository(GroupLdapGroup) private readonly groupLdapGroupsRepository: Repository<GroupLdapGroup>,
  ) {
  }

  async getLdaps(): Promise<Ldap[]> {
    return await this.ldapRepository.find({ relations: { _groups: true } });
  }

  async getLdap(ldap_id: string): Promise<Ldap> {
    return await this.ldapRepository.findOne({ where: { ldap_id }, relations: { _groups: true } });
  }

  /**
   * Returns the technical account password to store, encrypted.
   * A `null` incoming password means "keep the one already stored" - returning `undefined` leaves
   * the column out of the upsert, `undefined` incoming unsets it.
   */
  private async resolveTechnicalPassword(ldap: Ldap): Promise<string> {
    if (!ldap.technical_dn) {
      return null;
    }
    if (ldap.technical_password === null) {
      return undefined;
    }
    return ldap.technical_password ? await Crypto.encrypt(ldap.technical_password) : null;
  }

  private async getStoredTechnicalPassword(ldap_id: string): Promise<string> {
    const stored = await this.ldapRepository.findOne({ select: { ldap_id: true, technical_password: true }, where: { ldap_id } });
    return stored?.technical_password || null;
  }

  /**
   * Substitutes a `null` technical account password (= keep the stored one) with the stored password, decrypted,
   * so that testing an existing configuration doesn't require retyping it.
   */
  async withTechnicalPassword<T extends LdapSave>(ldapData: T): Promise<T> {
    if (!ldapData.technical_dn || ldapData.technical_password !== null || !ldapData.ldap_id) {
      return ldapData;
    }
    const encrypted = await this.getStoredTechnicalPassword(ldapData.ldap_id);
    return { ...ldapData, technical_password: encrypted ? await Crypto.decrypt(encrypted) : null };
  }

  /**
   * Persists a new configuration together with the groups read from the directory.
   * The read stays outside the transaction, it can take minutes on a large tree.
   */
  @Transactional()
  async createLdap(ldapSave: LdapSave, groupDns: string[]): Promise<Ldap> {
    const saved = await this.saveLdap(ldapSave);
    if (saved && groupDns.length) {
      await this.saveLdapGroups(groupDns.map(dn => ({
        ldap_id: saved.ldap_id,
        ldap_group: dn
      })));
    }
    return saved;
  }

  /**
   * Persists an edited configuration, dropping the stored groups the directory no longer reports.
   * The read stays outside the transaction, it can take minutes on a large tree.
   */
  @Transactional()
  async updateLdapWithGroups(ldap_id: string, ldapSave: LdapSave, groupDns: string[]): Promise<Ldap> {
    const old = await this.getLdap(ldap_id);
    const ldapGroups: LdapGroup[] = [];
    const ldap = { ...ldapSave, ldap_id, _groups: ldapGroups } as Ldap;

    // indexed both ways, a directory with 100k groups makes the nested scans quadratic
    const currentDns = new Set(groupDns);
    const storedByDn = new Map(old._groups.map(stored => [stored.ldap_group, stored]));

    await this.deleteGroups(old._groups.filter(stored => !currentDns.has(stored.ldap_group)));

    for (const dn of groupDns) {
      ldapGroups.push(storedByDn.get(dn) ?? { ldap_id, _ldap: ldap, ldap_group: dn });
    }

    return await this.saveLdap(ldap);
  }

  /** Reads the stored password before upserting, so the two must not be split by a concurrent write. */
  @Transactional()
  async saveLdap(ldapOrSave: LdapSave | Ldap): Promise<Ldap> {
    const ldap = ldapOrSave as Ldap;
    ldap.technical_password = await this.resolveTechnicalPassword(ldap);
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
    return result?.ldap_id ? result : null;
  }

  async deleteLdap(ldap_id: string): Promise<boolean> {
    const deleted = await this.ldapRepository.delete({ ldap_id });
    return deleted.affected === 1;
  }

  async getLdapGroups(): Promise<LdapGroup[]> {
    return await this.ldapGroupsRepository.find({ relations: { _ldap: true } });
  }

  async getGroupsByLdapGroups(ldap_id: string, ldap_groups: string[]): Promise<Group[]> {
    const links = await this.groupLdapGroupsRepository.find({
      where: { ldap_id, ldap_group: In(ldap_groups) },
      relations: { _group: true }
    });
    return links.map(link => link._group);
  }

  async updateGroupLdapGroups(group_id: number, ldap_groups: LdapGroupBase[]) {
    await this.groupLdapGroupsRepository.delete({ group_id });
    return await this.groupLdapGroupsRepository.save(ldap_groups.map(({ ldap_id, ldap_group }) => ({ group_id, ldap_id, ldap_group })));
  }

  async saveLdapGroups(ldapGroups: Partial<LdapGroup>[]): Promise<boolean> {
    return (await this.ldapGroupsRepository.save(ldapGroups, { chunk: CHUNK_SIZE })).length === ldapGroups.length;
  }

  async deleteLdapGroups(ldap_id: string): Promise<void> {
    await this.groupLdapGroupsRepository.delete({ ldap_id });
    await this.ldapGroupsRepository.delete({ ldap_id });
  }

  async deleteGroups(groups: LdapGroup[]): Promise<void> {
    this.log.debug('Deleting LDAP groups', groups.length);
    for (const groupChunk of chunk(groups, CHUNK_SIZE)) {
      const ids = groupChunk.map(({ ldap_group, ldap_id }) => ({ ldap_group, ldap_id }));
      await this.ldapGroupsRepository.createQueryBuilder().delete().whereInIds(ids).execute();
    }
  }

  /**
   * Enumerates the groups and remembers their DNs, so that the save which follows the test does not
   * have to read the whole directory a second time.
   */
  async testLdapAllGroups(ldapSave: LdapSave) {
    const groups = await this.enumerateGroups(ldapSave);
    this.rememberTestedGroups(ldapSave, groups.map(group => group.dn));
    return groups;
  }

  /**
   * Group DNs to store, reusing the ones the preceding test already read when the configuration still
   * matches. Falls back to reading the directory, so a save without a test is still correct.
   */
  async groupDnsForSave(ldapSave: LdapSave): Promise<string[]> {
    const tested = this.takeTestedGroups(ldapSave);
    if (tested) {
      this.log.debug(`Reusing ${tested.length} groups read by the preceding test`);
      return tested;
    }
    return (await this.enumerateGroups(ldapSave)).map(group => group.dn);
  }

  /** Identifies what the group query depends on. Passwords are left out, they cannot change what is visible. */
  private testedGroupsKey(ldapData: LdapSave) {
    return JSON.stringify([ldapData.protocol, ldapData.url, ldapData.base_dn, ldapData.group_base,
    ldapData.group_object_class, ldapData.technical_dn, ldapData.login, ldapData.login_is_dn]);
  }

  private rememberTestedGroups(ldapData: LdapSave, dns: string[]) {
    const key = this.testedGroupsKey(ldapData);
    this.forgetTestedGroups(key);
    while (this.testedGroups.size >= TESTED_GROUPS_MAX) { // Map iterates in insertion order, so this drops the oldest
      this.forgetTestedGroups(this.testedGroups.keys().next().value);
    }
    // a timer rather than a sweep on the next test, an abandoned test would otherwise hold its groups indefinitely.
    // unref'd so a pending entry never keeps the process alive
    const expiry = setTimeout(() => this.forgetTestedGroups(key), TESTED_GROUPS_TTL_MS).unref();
    this.testedGroups.set(key, { dns, expiry });
  }

  private forgetTestedGroups(key: string) {
    const entry = this.testedGroups.get(key);
    if (entry) {
      clearTimeout(entry.expiry);
      this.testedGroups.delete(key);
    }
  }

  /** Consumed on read - one save per test, and a retry after a failed save reads the directory again. */
  private takeTestedGroups(ldapData: LdapSave): string[] {
    const key = this.testedGroupsKey(ldapData);
    const dns = this.testedGroups.get(key)?.dns;
    this.forgetTestedGroups(key);
    return dns;
  }

  private async enumerateGroups(ldapSave: LdapSave) {
    const ldapData = await this.withTechnicalPassword(ldapSave);
    const client = await this.createClient(ldapData);
    try {
      if (ldapData.technical_dn) {
        await this.bindTechnicalAccount(client, ldapData);
      } else {
        await this.handleLogin(client, ldapData);
      }

      const allGroups = await this.search({ ...ldapData, base_dn: this.subtreeDN(ldapData.group_base, ldapData.base_dn) },
        { filter: `(objectClass=${ldapData.group_object_class})`, scope: 'sub' }, client);
      return allGroups.filter(uniqueArrayFilterFce((a, b) => a.dn === b.dn));
    } finally {
      await client.unbind();
    }
  }

  /** Base DN of a subtree: the optional relative base (entered already escaped) in front of the root DN. */
  private subtreeDN(base: string | undefined, rootDN: string) {
    return base?.trim() ? `${base},${rootDN}` : rootDN;
  }

  private async search(ldapData: LdapBase, opts: SearchOptions, client: Client, attrs: string[] = []): Promise<Entry[]> {
    this.log.info(`[Search]: ${ldapData.base_dn}\n\t${JSON.stringify(opts)}`);
    const options: SearchOptions = {
      paged: { pageSize: +this.settings.LDAP_PAGE_SIZE || 500 }, timeLimit: +this.settings.LDAP_TIMEOUT_SEC || 3600,
      attributes: [...BASE_ATTRIBUTES, ...attrs].filter(Boolean), ...opts
    };
    this.log.debug('Search opts', options);

    const data: Entry[] = [];
    let page = 0;
    for await (const searchPage of client.searchPaginated(ldapData.base_dn, options)) {
      this.log.debug(`[Search results][page ${++page}]:`, searchPage.searchEntries);
      data.push(...searchPage.searchEntries.map(entry => ({ ...entry, dn: LdapUtil.trimDN(entry.dn).toLowerCase() })));
    }
    this.log.info('[Total search results]: ' + data.length);
    return data;
  }

  private async createClient(ldapData: LdapBase) {
    try {
      this.settings = await Settings.get({ keys: ['LDAP_PAGE_SIZE', 'LDAP_TIMEOUT_SEC'] });
    } catch (e) {
      this.log.error('Failed to get settings', e);
    }

    const urls = ldapData.url.map(url => `${ldapData.protocol}://${url}`);
    this.log.info(`[Client]: url: ${urls}, cfg: ${ldapData.label}`);

    const certs = await this.ldapCertService.getLdapCertificates();

    return new Client({
      url: urls[0], // ldapts connects to a single URL
      tlsOptions: ldapData.protocol === 'ldaps' && {
        ca: [...trustedCACertificates(), ...(certs ?? []).map(lc => fs.readFileSync(lc.path, 'utf8'))],
        checkServerIdentity: () => undefined,
      } as ConnectionOptions
    });
  }

  private getBindDN(ldapData: LdapSave) {
    const prefix = ldapData.user_prefix || '', postfix = ldapData.user_postfix || '';
    let bindDN: string;
    if (ldapData.login_is_dn) {
      bindDN = ldapData.login;
    } else if (ldapData.full_dn_auth) {
      // prefix/postfix come from the config form already escaped, only the typed login is raw
      const rdn = `${ldapData.user_filter_attribute}=${prefix}${LdapUtil.escapeDN(ldapData.login)}${postfix}`;
      bindDN = `${rdn},${this.subtreeDN(ldapData.user_base, ldapData.base_dn)}`;
    } else {
      bindDN = prefix + ldapData.login + postfix;
    }
    this.log.info(`[Bind]: ${bindDN}`);
    return bindDN;
  }

  /** Only called when {@link LdapBase.technical_dn} is set, that is what selects this whole flow. */
  private async bindTechnicalAccount(client: Client, ldapData: LdapBase) {
    if (!ldapData.technical_password) { // an empty password means an unauthenticated bind, which LDAP servers accept
      throw new XormonException('Technical account password is not configured', HttpStatus.BAD_REQUEST);
    }
    this.log.info(`[Bind technical]: ${ldapData.technical_dn}`);
    await client.bind(ldapData.technical_dn, ldapData.technical_password);
  }

  private userFilter(ldapData: LdapBase, login: string) {
    return `(&(objectClass=${ldapData.user_object_class})(${ldapData.user_filter_attribute}=${LdapUtil.escapeFilter(login)}))`;
  }

  private userPropsAttributes(ldapData: LdapBase) {
    return [...BASE_ATTRIBUTES, ldapData.group_filter_attribute, ldapData.group_filter_match, ldapData.user_email_attribute,
    ldapData.primary_group_user_attr, ldapData.primary_group_group_attr];
  }

  /**
   * Looks the user up in the directory using the already bound (technical account) client.
   */
  private async findUser(ldapData: LdapSave, client: Client) {
    const fullLogin = ((ldapData.user_prefix || '') + ldapData.login + (ldapData.user_postfix || '')).toLowerCase();
    const userBaseDN = this.subtreeDN(ldapData.user_base, ldapData.base_dn);

    const result = await this.search({ ...ldapData, base_dn: userBaseDN }, { filter: this.userFilter(ldapData, fullLogin), scope: 'sub' },
      client, this.userPropsAttributes(ldapData));
    if (result.length !== 1) {
      throw new Error(`${result.length} objects found for user ${fullLogin} in ${userBaseDN}`);
    }
    return result[0];
  }

  private async getUserProps(ldapData: LdapBase, client: Client, bindDN: string) {
    const attributes = this.userPropsAttributes(ldapData);
    let result: Entry[];
    if (ldapData.full_dn_auth) {
      result = await this.search({ ...ldapData, base_dn: bindDN }, { filter: '(objectClass=*)', scope: 'base' },
        client, attributes);
    } else {
      const usernameNormalized = bindDN.substring(bindDN.lastIndexOf('\\') + 1).toLowerCase();
      result = await this.search(ldapData, { filter: this.userFilter(ldapData, usernameNormalized), scope: 'sub' }, client, attributes);
    }

    if (result.length !== 1) {
      throw new Error(`${result.length} objects found for user ${bindDN}\nUser props: ` + JSON.stringify(result));
    }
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
    const { primary_group_user_attr: userAttr, primary_group_group_attr: groupAttr } = ldapData;
    if (!userAttr || !groupAttr || !userProps[userAttr]) return [];
    let primaryGroups: Entry[] = [];
    try {
      const userValue = this.getLdapValueAsString(userProps[userAttr]);
      if (userAttr.trim().toLowerCase() === 'primarygroupid' && groupAttr.trim().toLowerCase() === 'objectsid') { // MS AD
        const userSid = LdapUtil.sidBufferToString(userProps[groupAttr] as Buffer);
        const groupSid = userSid.substring(0, userSid.lastIndexOf('-') + 1) + userValue;
        primaryGroups = await this.search(ldapData, { filter: `(objectSid=${groupSid})` }, client);
      } else {
        primaryGroups = await this.search(ldapData,
          { filter: `(&(${groupAttr}=${LdapUtil.escapeFilter(userValue)})(objectClass=${ldapData.group_object_class}))` }, client);
      }
    } catch (e) {
      this.log.error('Failed to get primary groups', e);
    }
    const dns = primaryGroups.map(group => group.dn);
    this.log.debug('Primary groups', dns);
    return dns;
  }

  private async getUserGroups(ldapData: LdapBase, client: Client, userProps: Entry): Promise<string[]> {
    if (ldapData.group_filter_type === LDAP_GROUP_FILTER_TYPE.user) {
      return this.getLdapValueAsArray(userProps[ldapData.group_filter_attribute]);
    }
    const matchValue = LdapUtil.escapeFilter(this.getLdapValueAsString(userProps[ldapData.group_filter_match]));
    const groups = await this.search(ldapData, {
      filter: `(&(objectClass=${ldapData.group_object_class})(${ldapData.group_filter_attribute}=${matchValue}))`, scope: 'sub'
    }, client);
    return groups.map(group => group.dn);
  }

  async login(username: string, password: string): Promise<LdapWithUserGroups> {
    const ldaps = await this.getLdaps();

    const errors: unknown[] = [];

    for (const ldapData of ldaps) {
      if (ldapData.disabled) continue;

      const client = await this.createClient(ldapData);

      try {
        const ldapSave: LdapSave = {
          ...ldapData, login: username, password,
          technical_password: ldapData.technical_dn ? await Crypto.decrypt(ldapData.technical_password) : null
        };
        return ldapData.technical_dn
          ? await this.handleTechnicalAccountLogin(client, ldapSave)
          : await this.handleLogin(client, ldapSave);
      } catch (e) {
        errors.push(e);
      } finally {
        await client.unbind();
      }
    }
    this.log.error(errors);
    return null;
  }

  /**
   * Login against directories that don't let users search on their own (typically Linux DS/OpenLDAP):
   * the technical account looks the user up and reads its groups, the user's own bind only verifies the password.
   */
  private async handleTechnicalAccountLogin(client: Client, ldapData: LdapSave): Promise<LdapWithUserGroups> {
    if (!ldapData.password) { // an empty password means an unauthenticated bind, which LDAP servers accept
      throw new XormonException('login failed', HttpStatus.BAD_REQUEST, 'empty password');
    }

    await this.bindTechnicalAccount(client, ldapData);

    const userProps = await this.findUser(ldapData, client);
    const userDN = userProps.dn;

    // verify the user's credentials on a separate connection so the technical bind stays usable for the searches below
    const userClient = await this.createClient(ldapData);
    try {
      this.log.info(`[Bind]: ${userDN}`);
      await userClient.bind(userDN, ldapData.password);
    } finally {
      await userClient.unbind();
    }

    // full_dn_auth is irrelevant here - groups are always resolved from the user object found by the technical account
    return await this.resolveLogin({ ...ldapData, full_dn_auth: false }, client, userDN, userProps);
  }

  private async handleLogin(client: Client, ldapData: LdapSave): Promise<LdapWithUserGroups> {
    const bindDN = this.getBindDN(ldapData);

    await client.bind(bindDN, ldapData.password);

    if (ldapData.login_is_dn) { // a one-off service account, there is no user to resolve groups for
      return {
        ldap_id: ldapData.ldap_id,
        groups: [],
        readonly: true
      };
    }
    const userProps = await this.getUserProps(ldapData, client, bindDN);
    return await this.resolveLogin(ldapData, client, bindDN, userProps);
  }

  /**
   * Resolves the authenticated user's groups and builds the login result, shared by both login flows.
   */
  private async resolveLogin(ldapData: LdapSave, client: Client, bindDN: string, userProps: Entry): Promise<LdapWithUserGroups> {
    const primary = await this.getPrimaryGroups(ldapData, client, userProps);
    const groups = uniq([...primary, ...(await this.getUserGroups(ldapData, client, userProps))].map(s => s.toLocaleLowerCase()));
    if (ldapData.required_user_group && !this.containsGroup(ldapData.required_user_group, groups)) {
      this.log.warn(`User ${bindDN} authenticated but doesn't have required group ${ldapData.required_user_group}`);
      throw new XormonException('login failed', HttpStatus.BAD_REQUEST, 'group required');
    }

    return {
      ldap_id: ldapData.ldap_id,
      groups,
      readonly: ldapData.readonly_user_group?.some(rg => this.containsGroup(rg, groups)),
      email: this.getLdapValueAsString(userProps[ldapData.user_email_attribute])
    };
  }

  private containsGroup(group: string, groups: string[]) {
    return groups.includes(LdapUtil.trimDN(group).toLowerCase());
  }
}
