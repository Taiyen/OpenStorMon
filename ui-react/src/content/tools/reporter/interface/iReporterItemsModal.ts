import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { ItemGroupWithLabels } from '@dto/customGroup.dto';
import { UnitPrefix } from '@dto/pageResponse.dto';
import { SavedReport, TimeRange } from '@dto/report.dto';
import { FullReportItem, TopInterval } from '@dto/reportItem.dto';
import { Unit } from '@dto/subsystemMetricsResponse.dto';
import { DefaultOptionType } from 'antd/es/select';
import { Dayjs } from "dayjs";
import { RuleGroup } from 'src/component/selectItems/XmRuleList';

export interface OptionsHwtypes extends DefaultOptionType {
  hw_type: string;
  label: string;
}

export interface OptionsSubsystem {
  subsystem: string;
  label: string;
}

export interface OptionsItems {
  label: string;
  item_id: string;
  parents: ParentOptionsItems[];
}

interface ParentOptionsItems {
  item_id: string;
  label: string;
  hw_type: string;
}

export interface OptionsMetrics {
  label: string;
  metric: string;
  unit: string;
}

export interface OptionsProperties {
  label: string;
  property_name: string;
}
export interface ResponseOptions<T> extends BasicResponseDTO {
  data: T[];
}

export interface iProperties {
  property_name: string;
  label: string;
}

export interface IValue {
  label: string;
  value: string;
}
export interface FullReportItemWithID extends FullReportItem {
  id: string;
}

export interface IConvertItemOptions {
  label: Label;
}
interface Label {
  type: string;
  key: null;
  ref: null;
  props: Props;
}

interface Props {
  children: string[];
}

export interface IUpdateReportItem extends Omit<FullReportItem, 'data'> {
  id?: string;
  rule?: RuleGroup;
  data?: FullReportItem['data'] & {
    time_range?: [Dayjs, Dayjs] | TimeRange;
    metrics?: string[];
    stacked?: boolean;
    text?: string;
    tablename?: string;
    properties_key?: string[];
    custom_table?: string;
    style?: { decoration?: string | null; };
    sort_by?: {
      metric: string;
      sort_order: 'ASC' | 'DESC';
    };
    statuses?: string[];
    ignore_reason?: string;
  } & ItemGroupWithLabels;
}
export interface IUpdateSavedReport extends Omit<SavedReport, 'report_items'> {
  report_items?: IUpdateReportItem[];
}

export interface IMetricsConverted {
  label: string;
  detail?: string;
  metric: string;
  longLabel?: string;
  unit: Unit;
  shortcut?: string;
  defaultPrefix?: UnitPrefix;
  defaultPrecision?: number;
  metricType?: string;
  unitLabel?: string;
}

export interface DataItemsDscr extends Omit<IUpdateReportItem, 'data'> {
  data: IUpdateReportItem['data'] & {
    parent: string;
    metrics: string[];
    order_by: string;
    properties_key: string[];
    interval: TopInterval;
    text: string;
    time_range: TimeRange;
    maxItems: number;
    statuses?: string[];
    ignore_reason?: string;
  };
}

export type StyleValue = 'simple' | 'custom' | 'h1' | 'h2' | 'h3' | 'h4';
export interface IStyleValue {
  fontStyle: StyleValue;
  isSimpleStyles: boolean;
  isCustomStyles: boolean;
  isBold: boolean;
  isItalic: boolean;
  isUnderline: boolean;
}

export interface ISavedReport extends Omit<SavedReport, 'created_at' | 'updated_at' | 'last_run_at'> {
  created_at: string | Date;
  updated_at: string | Date;
  last_run_at: string | Date;
}
