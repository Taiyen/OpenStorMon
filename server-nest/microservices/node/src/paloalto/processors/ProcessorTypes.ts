import type { CounterStateManager } from '../helpers/CounterStateManager';
import type {
  PanOsConfigurationTrackingSnapshot,
  PanOsHaTrackingSnapshot,
} from '../Types';

export type PaloAltoStatus = 'ok' | 'warning' | 'error' | 'unknown';

export type PaloAltoHealthRow = {
  item_id: string;
  label: string;
  type: string;
  status: PaloAltoStatus;
  data: string;
};

export type PaloAltoConfiguration = Record<string, Record<string, string>>;
export type PaloAltoPerformance = Record<string, Record<string, Record<string, Record<string, number>>>>;

export interface PaloAltoProcessorContext {
  hostcfgId: string;
  hostalias: string;
  timestamp: number;
  counters: CounterStateManager;
  previousHaTracking?: PanOsHaTrackingSnapshot;
  previousConfigurationTracking?: PanOsConfigurationTrackingSnapshot;
}
