import { BasicResponseDTO } from "./basicResponse.dto";


export class SnapshotDTO {
  source_vol_name: string;
  target_vol_name: string;
  storage_name: string;
  group?: string;
  name?: string;
  progress?: number;
  severity: string;
  start_time?: Date;
  created_at?: Date;

  s_item_url?: string;
  t_item_url?: string;
  s_device_url?: string;

}

export class SaveSnapshotDTO {
  source_item_id: string;
  target_item_id: string
  source_hostcfg_id: string;
  source_vol_id: string;
  group?: string;
  name: string;
  progress?: number;
  severity: string;
  target_vol_id: string;
  start_time?: number; // timestamp in ms
  created_at?: Date;
}

export class SaveSnapshotsDTO {
  snapshots: SaveSnapshotDTO[]
}

export class SnapshotsDTO {
  snapshots: SnapshotDTO[]
}

export class SnapshotResponseDTO extends BasicResponseDTO {
  data?: SnapshotsDTO;
}