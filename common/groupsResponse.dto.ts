import { BasicResponseDTO } from './basicResponse.dto';

export class AdminRoles {
  class?: string[];
  hwType?: string[];
}

export class AdminFeatures {
  deviceConfig?: boolean;
  heatmapTiers?: boolean;
}

export class GroupDTO {
  name: string;
  description: string;
  user_ids?: number[];
  manages?: AdminRoles;
  ldapGroups?: LdapGroupBase[];
}

export class PartialUser {
  user_id: number;
  username: string;
  email: string;
  active: boolean;
}

export class Group {
  group_id: number;
  name: string;
  description: string;
  title?: string;
  users?: PartialUser[];
  ldapGroups?: LdapGroupBase[];
}

export class LdapGroupBase {
  ldap_id: string;
  ldap_group: string;
}

export class UpdateLdapGroupDTO {
  ldap_groups: LdapGroupBase[];
}

export class LdapGroup extends LdapGroupBase {
  ldap_label: string;
}

export interface UpdateGroupDTO extends Partial<GroupDTO> {
  group_id: number;
}

export class GroupsResponseDTO extends BasicResponseDTO {
  data: Group[];
}

export class LdapGroupsResponseDTO extends BasicResponseDTO {
  data: LdapGroup[];
}

export class SsoRolesResponseDTO extends BasicResponseDTO {
  data: string[];
}

export class SsoRoleDTO {
  role: string;
  groupId?: number;
}

export class GroupResponseDTO extends BasicResponseDTO {
  data: Group;
}

export interface GroupEditResponseDTO<T> extends BasicResponseDTO {
  data: T;
  message: string;
  statusCode: number;
}

export interface GroupsEditResponseDTO<T> {
  data: GroupEditResponseDTO<T>;
  status: number;
  statusText: string;
  headers: Record<string, string>;
  request?: any;
}