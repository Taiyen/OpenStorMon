import { BasicResponseDTO } from '@dto/basicResponse.dto';

export class PublicAlertEventItemDTO {
  item_id: string;
  label: string;
  hw_type: string;
  subsystem: string;
  overlimit: string;
}

export class PublicAlertEventMetricDTO {
  key: string;
  label?: string;
  unit?: string;
}

export class PublicAlertEventGroupDTO {
  alerting_group_id: string;
  label: string;
  alert_type: string;
  class?: string;
  hw_type?: string;
  subsystem?: string;
  group_id?: number;
}

export class PublicAlertEventDTO {
  alerting_history_id: string;
  triggered: string;
  level: string;
  metric: PublicAlertEventMetricDTO;
  limit: number;
  targets: string[];
  alerting_group: PublicAlertEventGroupDTO;
  items: PublicAlertEventItemDTO[];
  items_count: number;
  items_dropped: number;
}

export class PublicAlertEventsDataDTO {
  from: string;
  to: string;
  count: number;
  page?: number;
  limit?: number;
  events?: PublicAlertEventDTO[];
}

export class PublicAlertEventsResponseDTO extends BasicResponseDTO {
  data: PublicAlertEventsDataDTO;
}
