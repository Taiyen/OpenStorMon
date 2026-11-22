import { BasicResponseDTO } from '@dto/basicResponse.dto';

/** Public device row: getDeviceHS's row with the subsystem its health belongs to. */
export class PublicHealthDevice {
  status: string;
  subsystem: string | null;
  item_id?: string;
  label?: string;
  hw_type?: string;
  updatedAt?: number;
  ignored?: boolean;
  class?: string;
  hw_type_label?: string;
  note?: string;
  data?: number;
  connection?: number;
  ignore_reason?: string;
  url?: string;
}

export class PublicHealthSeverity {
  status: string;
  count: number;
  devices: PublicHealthDevice[];
}

export class PublicHealthStatusDTO extends BasicResponseDTO {
  data: PublicHealthSeverity[];
}
