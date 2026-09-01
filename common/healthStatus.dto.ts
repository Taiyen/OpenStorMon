import { STATUS } from '@const/healthStatus.constants';
import { BasicResponseDTO } from './basicResponse.dto';

export type Status = typeof STATUS[keyof typeof STATUS];

export class HealthStatusItem {
  label: string;
  item_id: string;
  status: string;
  updated?: string;
  data: object;
}

export class HealthStatusSubsystem {
  subsystem: string;
  status: string;
  items: HealthStatusItem[];
}

export class StatusHostCfgBase {
  types: string[];
  class: string;
  hw_type: string;
  label: string;
  status: string;
  item_id: string;
  updatedAt: number;
  note: string;
  hw_type_label: string;
  ignored: boolean;
  ignore_reason: string;
  url: string;
}

export class StatusHostCfgExtended {
  class: string;
  hw_type: string;
  label: string;
  status: string;
  data: number;
  connection: number;
  item_id: string;
  updatedAt: number;
  note: string;
  hw_type_label: string;
  ignored: boolean;
  ignore_reason: string;
  url: string;
}

export class HealthStatusHostCfg extends StatusHostCfgBase {
  subsystems: HealthStatusSubsystem[];
}

export class HealthStatusSeverity {
  status: string;
  count: number;
  devices: StatusHostCfgBase[];
}

export class HostcfgStatus {
  name: string;
  count: number;
  devices: StatusHostCfgBase[];
}

export class Count {
  bell: number;  //error + warning
  error: number;
  warning: number;
  unknown: number;
  ok: number;
  ignored: number;
  data: number;
  connection: number;
}
export class HwEventTrigger {
  label: string;
}

export class HwEventsHistory {
  health_status_history_id: number;
  label?: string;
  type: string;
  item_id: string;
  status: string;
  reason: string;
  createdAt: Date;
  endedAt: Date;
  duration: number;
  startTriggers: HwEventTrigger[];
  endTriggers: HwEventTrigger[];
  hw_type: string;
  hw_type_label: string;
  url?: string;
}

export class CountDTO extends BasicResponseDTO {
  data: Count;
}
export class HealthStatusSeverityDTO extends BasicResponseDTO {
  data: HealthStatusSeverity[];
}

export class HealthStatusHwType {
  label: string;
  status: string;
  subsystems: HealthStatusSubsystem[];
}

export class HostcfgStatusDTO extends BasicResponseDTO {
  data: HostcfgStatus;
}

export class HealthStatusHostsCfgDTO extends BasicResponseDTO {
  data: HealthStatusHostCfg[];
}

export class HealthStatusHostCfgDTO extends BasicResponseDTO {
  data: HealthStatusHostCfg;
}

export class HealthStatusHwTypesDTO extends BasicResponseDTO {
  data: HealthStatusHwType[];
}

export class HealthStatusHwTypeDTO extends BasicResponseDTO {
  data: HealthStatusHwType;
}

export class HealthStatusItemDTO extends BasicResponseDTO {
  data: HealthStatusItem;
}

export class HwEventsHistoryDTO extends BasicResponseDTO {
  data: HwEventsHistory[];
}