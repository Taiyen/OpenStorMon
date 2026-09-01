import { SHORTCUT, UNIT } from '@const/subsystemMetricsResponse.constants';
import { BasicResponseDTO } from './basicResponse.dto';
export type Shortcut = typeof SHORTCUT[keyof typeof SHORTCUT];
export type Unit = typeof UNIT[keyof typeof UNIT];

export class SubsystemMetrics {
  hw_type: string;
  subsystem: string;
  metric: string;
  label?: string;
  unit?: Unit;
}

export class SubsystemMetricsResponseDTO extends BasicResponseDTO {
  data: SubsystemMetrics[];
}
