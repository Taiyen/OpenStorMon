import { BasicResponseDTO } from './basicResponse.dto';

export class UpgradeHistoryItem {
  version: string;
  // ISO date string of the moment this version was installed
  installed: string;
  // true for the latest record of the currently installed version 
  current?: boolean;
}

export class UpgradeHistoryResponseDTO extends BasicResponseDTO {
  data: UpgradeHistoryItem[];
}
