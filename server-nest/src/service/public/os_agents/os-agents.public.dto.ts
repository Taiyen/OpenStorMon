import { PublicObjectDisplayDTO } from '../architecture/architecture.public.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';

export class PublicOsAgentObjectDTO extends PublicObjectDisplayDTO {
  item_id: string;
  label: string;
  class: string | null;
  hw_type: string;
  subsystem: string;
}

export class PublicOsAgentRowDTO extends PublicOsAgentObjectDTO {
  agent_type: string | null;
  agent_version: string | null;
  last_data: string | null;
  ip_address: string | null;
  mapped_to: PublicOsAgentObjectDTO | null;
}

export class PublicOsAgentsDataDTO {
  count: number;
  items: PublicOsAgentRowDTO[];
}

export class PublicOsAgentsResponseDTO extends BasicResponseDTO {
  data: PublicOsAgentsDataDTO;
}
