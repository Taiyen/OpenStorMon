import { BasicResponseDTO } from './basicResponse.dto';

export class AgentStatus {
  server: string;
  agent_type: string;
  version: string;
  timestamp: number;
  ip_address: string;
  url: string;
  uuid: string;
}

export class AgentStatusDTO extends BasicResponseDTO {
  data: AgentStatus[];
}
