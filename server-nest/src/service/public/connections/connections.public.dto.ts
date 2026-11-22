import { BasicResponseDTO } from '@dto/basicResponse.dto';

/** An open problem NG recorded on a connection (health_status_history row not ended yet). */
export class PublicConnectionProblemDTO {
  type: string;
  status: string;
  reason: string | null;
  /** ISO time the problem began. */
  since: string | null;
}

/** NG's data and connection state of a connection; the row carries null when NG has no state for it. */
export class PublicConnectionStatusDTO {
  data: string;
  connection: string;
}

export class PublicConnectionDeviceDTO {
  item_id: string;
  label: string;
  /** Root-relative UI page of the device; null when NG has none. */
  ui_path?: string | null;
}

/** One configured connection (hostcfg) without its configuration. */
export class PublicConnectionRowDTO {
  connection_id: string;
  name: string;
  platform: string;
  platform_label: string | null;
  class: string | null;
  class_label: string | null;
  enabled: boolean;
  /** ISO time NG last received data through it. */
  last_data_at: string | null;
  status: PublicConnectionStatusDTO | null;
  open_problems: PublicConnectionProblemDTO[];
  /** Objects from this connection the caller may see, and up to 20 of its devices. */
  objects: { count: number; devices: PublicConnectionDeviceDTO[] };
}

export class PublicConnectionsQueryDTO {
  name?: string;
  name_op?: string;
  class?: string;
  hw_type?: string;
}

export class PublicConnectionsResponseDTO extends BasicResponseDTO {
  declare data: PublicConnectionRowDTO[];
}
