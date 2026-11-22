import { BasicResponseDTO } from './basicResponse.dto';

export interface ProcessInfo {
  pid: number;
  ppid: number;
  user: string;
  cpu: number;
  mem: number;
  vsz: number;
  rss: number;
  tty: string;
  stat: string;
  start: string;
  time: string;
  command: string;
}

export interface ProcessSample {
  timestamp: number;
  reason?: string;
  processes: ProcessInfo[];
}

export interface ProcessSnapshotsResponseDTO extends BasicResponseDTO {
  data: ProcessSample[];
}
