import { BasicResponseDTO } from './basicResponse.dto';
import { AdminFeatures, Group } from './groupsResponse.dto';
import { TimeseriesTopOrder } from "./timeseriesRequest.dto";

export class UserApiKey {
  label: string;
  api_key: string;
  expiration: string;
}

export class CreateUserApiKey {
  label: string;
  expiration: number; // timestamp in secs
}

export type ThemeName = 'light' | 'dark' | 'blue' | 'original';

export class UserConfiguration {
  /**
   * obsolete - for compatibility
   * @deprecated use {@link UserConfiguration.theme}
   */
  darkMode?: boolean;
  theme?: ThemeName;
  top?: number;
  graphLegendOrderBy?: TimeseriesTopOrder;
  searchHistoryLimit?: number;
  showReleaseNotes?: boolean;
  aiShown?: boolean;
  decimalSeparator?: string;
  csvSeparator?: string;
  hideGroupedItems?: boolean;
}

export class UserBase {
  username: string;
  email?: string;
  password: string;
  timezone: string;
  readonly?: boolean;
  active?: boolean;
  configuration?: UserConfiguration;
  locked?: boolean;
}

export class UserDTO extends UserBase {
  user_id: number;
  isAdmin?: boolean;
  isManager?: boolean;
  allowedFeatures?: AdminFeatures;
  groups?: Group[];
  created?: string;
  updated?: string;
  logged?: string;
  lastLoggedVersion?: string;
  ldap_id?: string;
  ldapLabel?: string;
  sso_server?: string;
  wsToken?: string;
}

export class UpdateLoggedUserDTO {
  oldPassword?: string;
  password?: string;
  timezone?: string;
  email?: string;
  configuration?: UserConfiguration;
  locked?: boolean;
}

export class ChangePasswordDTO {
  username: string;
  oldPassword: string;
  password: string;
}

export class RegisterUserDTO extends UserBase {
  groups_id: number[];
  passwordNeverExpires: boolean;
}

export interface UpdateUserDTO extends Partial<RegisterUserDTO> {
}

export class UsersResponseDTO extends BasicResponseDTO {
  data: UserDTO[];
}

export class UserResponseDTO extends BasicResponseDTO {
  data: UserDTO;
}

export class UserApiKeysResponseDTO extends BasicResponseDTO {
  data: UserApiKey[];
}

export class UserApiKeyResponseDTO extends BasicResponseDTO {
  data: UserApiKey;
}

export interface UserEditResponseDTO<T> extends BasicResponseDTO {
  data: T;
  message: string;
  statusCode: number;
}