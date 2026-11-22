import { LDAP_GROUP_FILTER_TYPE, LDAP_PROTOCOL } from '@const/ldap.constants';
import { BasicResponseDTO } from './basicResponse.dto';

export type LdapProtocol = typeof LDAP_PROTOCOL[keyof typeof LDAP_PROTOCOL];

export type LdapGroupFilterType = typeof LDAP_GROUP_FILTER_TYPE[keyof typeof LDAP_GROUP_FILTER_TYPE];

export class LdapBase {
  label: string;
  url: string[];
  protocol: LdapProtocol;
  base_dn: string;
  group_base?: string;
  group_object_class: string;
  group_filter_attribute: string;
  group_filter_match: string;
  group_filter_type?: LdapGroupFilterType;
  primary_group_user_attr?: string;
  primary_group_group_attr?: string;
  user_base?: string;
  user_object_class: string;
  user_filter_attribute: string;
  user_email_attribute?: string;
  user_prefix?: string;
  user_postfix?: string;
  required_user_group?: string;
  readonly_user_group?: string[];
  full_dn_auth?: boolean;
  disabled?: boolean;
  /**
   * Full DN of a technical (service) account. When set, the server binds with it to search the directory
   * instead of relying on the logging-in user being able to.
   */
  technical_dn?: string;
  /**
   * Never holds the actual password in a response - `null` means one is stored, `undefined` that there is none.
   * On save `null` keeps the stored one, `undefined` unsets it, a string replaces it.
   */
  technical_password?: string;
}

export class LdapGroup {
  cn: string;
  dn: string;
  objectClass: string;
}

export class LdapCertificate {
  ldap_certificate_id: string;
  path: string;
}

export class LdapGroupsResponse extends BasicResponseDTO {
  data: LdapGroup[];
}

export class Ldap extends LdapBase {
  ldap_id: string;
  groups: string[];
}

export class LdapSave extends LdapBase {
  login: string;
  password: string;
  /**
   * Bind with {@link login} verbatim as the DN and skip the user lookup - only used when testing a configuration
   * with one-off service account credentials. Unrelated to the persisted {@link LdapBase.technical_dn}.
   */
  login_is_dn?: boolean;
  ldap_id?: string;
}

export class LdapsResponseDTO extends BasicResponseDTO {
  data: Ldap[];
}

export class LdapResponseDTO extends BasicResponseDTO {
  data: Ldap;
}

export class LdapCertificatesResponseDTO extends BasicResponseDTO {
  data: LdapCertificate[];
}
