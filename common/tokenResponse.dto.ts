import { BasicResponseDTO } from './basicResponse.dto';
import { UserDTO } from './usersResponse.dto';

export interface TokenContent {
  username: string;
  email: string;
  timezone: string;
  configuration;
  isAdmin: boolean;
  iat?: number;
  groupLabels?: string[];
  exp?: number;
}

export class TokenDTO {
  state: 'success' | 'failed';
  token: string;
  user?: UserDTO;
}

export class TokenMetricsPortDTO extends TokenDTO {
  port: number = 3030;
}

export class TokenResponseDTO extends BasicResponseDTO {
  data: TokenDTO;
}

export class TokenResponseMetricsPort extends BasicResponseDTO {
  data: TokenMetricsPortDTO;
}
