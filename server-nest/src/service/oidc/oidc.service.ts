import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { SettingKey, SettingsItem } from "@dto/settings.dto";
import { Request } from "express";
import _ from "lodash";
import Client from 'openid-client';
import { In, Repository } from "typeorm";
import { LoggerFactory } from '../log/WinstonLogger';
import { Settings } from "../configuration/Settings";
import { GroupSsoRole } from '@entity/groupSsoRole.entity';
import fetch from 'node-fetch';
import { Agent } from 'node:https';
import { trustedCACertificates } from '@xormon/util/CertUtil';
import fs from 'node:fs';
import path from "node:path";

let client: typeof Client;
// workaround for dynamic ESM (NestJS requires cjs), possible also with flag for 22>=NodeJS<19
eval("import('openid-client')").then(module => client = module);

const CODE_CHALLENGE_METHOD = 'S256';
const CODE_VERIFIER_KEY = 'code_verifier';
const NONCE_KEY = 'nonce';
const STATE_KEY = 'state';
const ID_TOKEN_KEY = 'id_token';
const PROTOCOL_HOST_KEY = 'protocolHost';
const TEST_SUFFIX = 'test';
const OIDC_DIR = path.join(__dirname, '/../../../files/oidc/');

@Injectable()
export class OidcService {
  static readonly logger = LoggerFactory('oidc');

  /**
   * Value used in the authorization request as redirect_uri pre-registered at the Authorization Server.
   */
  static readonly OIDC_LAND_URL_SSO = '/api/oidc/v1/login';
  /**
   * Test land URL redirect to display extracted user roles
   */
  static readonly OIDC_LAND_URL_ROLES = '/api/oidc/v1/roles';

  private readonly log = OidcService.logger;

  constructor(@InjectRepository(GroupSsoRole) private readonly groupSsoRoleRepository: Repository<GroupSsoRole>) {
    fs.mkdirSync(OIDC_DIR, { recursive: true });
  }

  async getGroupsByRoles(userRoles: Client.JsonArray) {
    try {
      if (!userRoles) return [];
      return (await this.groupSsoRoleRepository.find({
        where: {
          sso_role: In(userRoles)
        },
        relations: {
          _group: true
        }
      })).map(groupSsoRole => {
        return groupSsoRole._group;
      });
    } catch (e) {
      this.log.error('Failed to get groups by OIDC roles', e);
      throw e;
    }
  }

  async getSSOredirectURL(req: Request, landUrlPath: string) {
    try {
      const settings = await Settings.get({ prefix: SettingKey.SSO.PREFIX });
      let protocolHost = settings.SSO_REDIRECT_HOST || `${req.protocol}://${req.header('x-forwarded-host') || req.host}`;
      if (protocolHost.endsWith('/')) {
        protocolHost = protocolHost.slice(0, -1);
      }
      req.session[PROTOCOL_HOST_KEY] = protocolHost;

      const config = await this.getConfig(settings);
      this.log.info('config', config);

      /**
       * The following (code_verifier and potentially nonce) MUST be generated for
       * every redirect to the authorization_endpoint. You must store the
       * code_verifier and nonce in the end-user session such that it can be recovered
       * as the user gets redirected from the authorization server back to your
       * application.
       */
      const code_verifier = client.randomPKCECodeVerifier();
      const code_challenge = await client.calculatePKCECodeChallenge(code_verifier);
      let nonce!: string;
      /**
       * Some random state for Okta
       */
      const state = client.randomState();

      // redirect user to as.authorization_endpoint
      const parameters: Record<string, string> = {
        /**
         * Value used in the authorization request as redirect_uri pre-registered at the Authorization Server.
         */
        redirect_uri: protocolHost + landUrlPath,
        scope: 'openid email profile ' + (settings.SSO_SCOPES || ''),
        code_challenge,
        code_challenge_method: CODE_CHALLENGE_METHOD,
        state
      };

      /**
       * We cannot be sure the AS supports PKCE so we're going to use nonce too. Use
       * of PKCE is backwards compatible even if the AS doesn't support it which is
       * why we're using it regardless.
       */
      if (!config.serverMetadata().supportsPKCE()) {
        nonce = client.randomNonce();
        parameters.nonce = nonce;
      }
      this.log.info('parameters', parameters);
      const redirectTo = client.buildAuthorizationUrl(config, parameters);
      this.log.debug('redirect to', redirectTo);

      let suffix = '';
      if (landUrlPath === OidcService.OIDC_LAND_URL_ROLES) {
        suffix = TEST_SUFFIX;
      }
      req.session[CODE_VERIFIER_KEY + suffix] = code_verifier;
      req.session[NONCE_KEY + suffix] = nonce;
      req.session[STATE_KEY + suffix] = state;

      return { url: redirectTo.toString() };
    } catch (e) {
      this.log.error('Failed to discover OIDC!', e, e.cause);
      throw e.cause || e;
    }
  }

  async getUserInfo(req: Request, suffix = '') {
    try {
      // Authorization Code Grant
      const currentUrl = new URL(`${req.session[PROTOCOL_HOST_KEY]}${req.originalUrl}`);
      const config = await this.getConfig(await Settings.get({ prefix: SettingKey.SSO.PREFIX }));
      const tokens = await client.authorizationCodeGrant(config, currentUrl, {
        pkceCodeVerifier: req.session[CODE_VERIFIER_KEY + suffix],
        expectedNonce: req.session[NONCE_KEY + suffix],
        expectedState: req.session[STATE_KEY + suffix],
        idTokenExpected: true,
      });

      /**
       * Store ID token for Okta logout
       */
      const idToken = tokens.id_token;
      req.session[ID_TOKEN_KEY + suffix] = idToken;

      const accessToken = tokens.access_token;

      const claims = tokens.claims();
      const sub = claims.sub;

      // UserInfo Request
      const userInfo = await client.fetchUserInfo(config, accessToken, sub);

      this.log.info('UserInfo response', userInfo);
      this.log.info('Claims', claims);

      return { ...claims, ...userInfo };
    } catch (e) {
      this.log.error('Failed to get OIDC user info!', e, e.cause);
      throw e.cause || e;
    }
  }

  async logoutUrl(req: Request, suffix = '') {
    // 'https://10.22.111.146:8443/realms/Xorux/protocol/openid-connect/logout?client_id=xormon'
    const idToken = req.session[ID_TOKEN_KEY + suffix];
    if (!idToken) return;
    const config = await this.getConfig(await Settings.get({ prefix: SettingKey.SSO.PREFIX }));
    return config && req.session[CODE_VERIFIER_KEY + suffix] && client.buildEndSessionUrl(config, {
      id_token_hint: idToken
    }).href;
  }

  async test(req: Request) {
    const userInfo = await this.getUserInfo(req, TEST_SUFFIX);
    const roles = await this.getUserRoles(userInfo);
    return {
      userRoles: roles,
      readonly: await this.isReadonly(roles),
      userInfo: JSON.stringify(userInfo, null, 2),
      logoutUrl: await this.logoutUrl(req, TEST_SUFFIX)
    };
  }

  async isReadonly(roles: Client.JsonArray) {
    const readonlyRole = (await Settings.get({ keys: [SettingKey.SSO.get('READONLY_ROLE')] })).SSO_READONLY_ROLE;
    return !!readonlyRole && roles.includes(readonlyRole);
  }

  async getUserRoles(userInfo: Client.UserInfoResponse): Promise<Client.JsonArray> {
    const rolesProp = (await Settings.get({ keys: [SettingKey.SSO.get('ROLES_PROP')] })).SSO_ROLES_PROP;
    this.log.debug('rolesProp', rolesProp);
    const roles = _.get(userInfo, rolesProp);
    this.log.info('user roles', roles);
    if (Array.isArray(roles)) return roles;
    return [];
  }

  addRoleToGroup(role: string, groupId: number) {
    return this.groupSsoRoleRepository.save({ group_id: groupId, sso_role: role });
  }

  deleteRoleFromGroup(role: string, groupId: number) {
    return this.groupSsoRoleRepository.delete({ group_id: groupId, sso_role: role });
  }

  async getGroupRoles(groupId: number) {
    try {
      const groupRole = await this.groupSsoRoleRepository.find({ where: { group_id: groupId }, order: { sso_role: 'asc' } });
      return groupRole.map(gr => gr.sso_role);
    } catch (e) {
      this.log.error('Failed to get OIDC roles for group', groupId, e);
      throw e;
    }
  }

  getCertificateNames(): string[] {
    try {
      return fs.readdirSync(OIDC_DIR).sort();
    } catch (e) {
      this.log.error('Failed to get OIDC certificates', e);
      throw e;
    }
  }

  deleteCertificate(name: string): boolean {
    try {
      const fileNames = fs.readdirSync(OIDC_DIR);
      if (fileNames.includes(name)) {
        fs.unlinkSync(path.join(OIDC_DIR, name));
        return true;
      } else {
        this.log.warn('Trying to delete non-existent certificate!', name);
        return false;
      }
    } catch (e) {
      this.log.error('Failed to delete OIDC file ', name, e);
      throw e;
    }
  }

  addCertificate(fileName: string, data: string) {
    try {
      fs.writeFileSync(path.join(OIDC_DIR, fileName), data);
    } catch (e) {
      this.log.error('Failed to add certificate!', fileName, e);
      throw e;
    }
  }

  /**
   * OIDC config, cannot be cached (process manager clustering)
   * @param settings SSO {@linkcode SettingsItem}
   * @returns Metadata {@link Client.Configuration}
   */
  private async getConfig(settings: SettingsItem) {
    const server = new URL(settings.SSO_SERVER);
    const clientId = settings.SSO_CLIENT_ID;
    const clientSecret = settings.SSO_CLIENT_SECRET;
    const certs = fs.existsSync(OIDC_DIR) ? fs.readdirSync(OIDC_DIR).map(filename => fs.readFileSync(path.join(OIDC_DIR, filename), 'utf8')) : [];
    const trustedCerts = trustedCACertificates();
    const agent = new Agent({ ca: [...trustedCerts, ...certs] });
    this.log.debug('server', server);
    this.log.debug('client ID', clientId);
    this.log.debug('custom certificates', certs.length);
    this.log.debug('trusted CA certificates', trustedCerts.length);
    return client.discovery(server, clientId, clientSecret, undefined, {
      // @ts-ignore
      [client.customFetch]: (url: fetch.RequestInfo, init?: fetch.RequestInit) => fetch(url, { ...init, agent })
    });
  }

  getSsoUsername(req: Request, userInfo?: { preferred_username?: string; email?: string; sub?: string; }): string | undefined {
    const query = req.query || {};
    const loginHint = typeof query.login_hint === 'string' ? query.login_hint : undefined;
    const queryUsername = typeof query.username === 'string' ? query.username : undefined;
    const bodyUsername = typeof req.body?.username === 'string' ? req.body.username : undefined;
    return userInfo?.preferred_username || userInfo?.email || bodyUsername || loginHint || queryUsername || userInfo?.sub;
  }
}