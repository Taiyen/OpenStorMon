import { BasicResponseDTO } from "./basicResponse.dto";
import { MailGroup } from "./mailGroup.dto";

export class CustomTaskDTO {
  custom_task_id: string;
  name?: string;
  filePath?: string;
  mailGroups?: number[];
  _mailGroups?: MailGroup[];
  createdAt?: Date;
  lastRunAt?: Date;
}

export class CustomTaskResponseDTO extends BasicResponseDTO {
  data?: CustomTaskDTO[];
}

export class SingleCustomTaskResponseDTO extends BasicResponseDTO {
  data?: CustomTaskDTO;
}