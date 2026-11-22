import { OtelGranularity, OtelPlatform } from '@dto/otel.dto';
import { RuleGroup } from 'src/component/selectItems/XmRuleList';

export interface ClassOption {
  label: string;
  class: string;
}

export interface HwTypeOption {
  label: string;
  hw_type: string;
}

export interface SubsystemOption {
  label: string;
  subsystem: string;
}

export interface OtelSelectionFormValues {
  otel_selection_id?: string;
  class: string;
  hw_type?: string;
  subsystem: string;
  granularity: OtelGranularity;
  metrics: string[];
  configuration?: string[];
  enabled: boolean;
  custom_group_id?: string;
  groups: RuleGroup[];
}

export interface OtelDestinationFormValues {
  otel_destination_id?: string;
  label: string;
  platform: OtelPlatform;
  endpoint: string;
  api_token?: string;
  enabled: boolean;
  interval_minutes: number;
  selections: OtelSelectionFormValues[];
}
