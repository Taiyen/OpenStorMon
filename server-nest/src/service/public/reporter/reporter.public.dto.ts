import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Recurrence, TimeRange } from '@dto/report.dto';

export class PublicReportRecipient {
  mail_group_id: number;
  label: string;
  mails_count: number;
}

export class PublicReportItem {
  report_item_id: string;
  class?: string;
  hw_type?: string;
  subsystem?: string;
  type?: string;
  format?: string;
  item_index?: number;
  item_group_id?: string;
  custom_group_id?: string;
  data?: unknown;
}

export class PublicReportCard {
  report_id: string;
  label: string;
  disabled: boolean;
  schedule: Recurrence | null;
  last_run_at: string | null;
  shared: boolean;
  group_id: number | null;
  recipients: PublicReportRecipient[];
  items_count: number;
}

export class PublicReportDetail extends PublicReportCard {
  items: PublicReportItem[];
  time_range?: TimeRange | null;
}

export class PublicMailGroupCard {
  mail_group_id: number;
  label: string;
  mails_count: number;
  shared: boolean;
  group_id: number | null;
  reports_count: number;
}

export class PublicReportCandidate {
  report_id: string;
  label: string;
  group_id: number | null;
  schedule?: string | null;
}

export class PublicMailGroupCandidate {
  mail_group_id: number;
  label: string;
  group_id: number | null;
}

export class PublicReportsResponseDTO extends BasicResponseDTO {
  data: PublicReportCard[];
}

export class PublicReportResponseDTO extends BasicResponseDTO {
  data: PublicReportDetail;
}

export class PublicMailGroupsResponseDTO extends BasicResponseDTO {
  data: PublicMailGroupCard[];
}

export class PublicReportConflictResponseDTO extends BasicResponseDTO {
  data: PublicReportCandidate[];
}

export class PublicMailGroupConflictResponseDTO extends BasicResponseDTO {
  data: PublicMailGroupCandidate[];
}
