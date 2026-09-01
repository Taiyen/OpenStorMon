import type { MailFrequency } from '@const/report.constants';
import { BasicResponseDTO } from './basicResponse.dto';
import { RecurrenceElement as Recurrence } from './elements/report.elements';
import { MailGroup } from './mailGroup.dto';
import { SavedReportFile } from './reportFile.dto';
import { FullReportItem, NewReportItem, PlainReportItem, UpdateReportItem } from './reportItem.dto';
import { ItemGroup } from './customGroup.dto';
import { SingleTimeRangeGraphBox } from './pageResponse.dto';
export { Recurrence };
export type { MailFrequency };

export class PlainReport {
  label: string
  time_range?: TimeRange | null
  report_items?: PlainReportItem[]
}

export class NewReport {
  user_id?: number
  group_id?: number
  label: string
  report_items?: NewReportItem[]
  disabled?: boolean
  on_generate_create_report_file?: boolean
  recurrence?: Recurrence | null
  mail_group_ids?: number[]
  mail_groups?: MailGroup[]
}

export class UpdateReport extends NewReport {
  report_id?: string
  report_items?: UpdateReportItem[]
}

export class SavedReport extends UpdateReport {
  report_id: string
  disabled: boolean
  on_generate_create_report_file: boolean
  recurrence: Recurrence | null
  last_run_at: Date | null
  created_at: Date
  updated_at: Date
  report_items: FullReportItem[]
  report_files: SavedReportFile[]
  mail_group_ids?: number[]
  group?: {
    group_id: number;
    name: string;
  }
}

/**
 * @see MailGroup
 */
export class SavedMailGroup {
  mail_group_id: number;
  label: string;
  mails: string[];
}

export class TimeRange {
  date_from: Date
  date_to: Date
}

export class GetReportsResponseDTO extends BasicResponseDTO {
  data: SavedReport[]
}

export class GetReportResponseDTO extends BasicResponseDTO {
  data: SavedReport
}

export class SaveReportResponseDTO extends BasicResponseDTO {
  message: string
  data: UpdateReport
}

export class LiveReportSubsystem {
  subsystem: string;
  metrics: string[];
  items: ItemGroup;
}

export class LiveReport {
  start: number // in secs 
  end: number // in secs 
  hw_type?: string;
  class?: string;
  parent_id?: string;
  subsystems: LiveReportSubsystem[];
  aggregated?: boolean;
}

export class LiveReportResponseDTO extends BasicResponseDTO {
  data: SingleTimeRangeGraphBox[]
}
