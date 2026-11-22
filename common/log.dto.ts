import { LOG_TYPE } from '@const/log.constants';
import { BasicResponseDTO } from './basicResponse.dto';
import { ClientDiagnostics } from './selftest.dto';

export type LogType = typeof LOG_TYPE[keyof typeof LOG_TYPE];

export class LogItem {
  type: LogType;
  label: string;
  file: string;
  url: string;
  path: string;
}

export class LogRequest {
  sql?: string;
  compact?: boolean;
  /** connection check run by the exporting browser, stored next to the server logs */
  diagnostics?: ClientDiagnostics;
}

export class UILog {
  level: 'warn' | 'error';
  log: object | string;
}

export class AixLog {
  sequence_number: number;
  item_id: string;
  time: number;
  label: string;
  resource_name: string;
  resource_type: string;
  description: string;
  sense_data?: object;
}

export class OsagentLog {
  item_id: string;
  time: number;
  message: string;
  metadata?: object;
  severity: string;
}

export class LogsResponseDTO extends BasicResponseDTO {
  data: LogItem[];
}

export class AgentLogsRequest {
  item_ids: string[];
  start: number; // in secs
  end: number; // in secs
  severity?: string;
}

export class AgentLogRow {
  log_id: number;
  time: string; // ISO string
  message: string;
  metadata?: object;
  severity: string;
  label: string;
  url?: string;
  parent?: {
    label: string;
    url?: string;
  };
}

export class AixLogRow {
  sequence_number: number;
  item_id: string;
  time: string; // ISO string;
  label: string;
  logLabel: string;
  resource_name: string;
  resource_type: string;
  description: string;
  sense_data?: string;
  url?: string;
  parent?: {
    label: string;
    url?: string;
  };
}

export class AgentLogRowsResponseDTO extends BasicResponseDTO {
  data: AgentLogRow[];
}

export class AixAgentLogRowsResponseDTO extends BasicResponseDTO {
  data: AixLogRow[];
}
