import { BasicResponseDTO } from '@dto/basicResponse.dto';

/** Public list / 409-candidate fields already on the custom group row. */
export class PublicCustomGroupCandidate {
  custom_group_id: string;
  label: string;
  class: string;
  hw_type: string | null;
  subsystem: string;
}

/** Live members after resolve + caller ACL. Matches withArch fields the door returns. */
export class PublicCustomGroupItem {
  item_id: string;
  label: string;
  hw_type?: string;
  subsystem?: string;
}

export class PublicCustomGroupItemDTO extends BasicResponseDTO {
  data: PublicCustomGroupItem[];
}

/** List card: row fields plus shared derived from group_id only. */
export class PublicCustomGroupCard extends PublicCustomGroupCandidate {
  group_id: number | null;
  shared: boolean;
  custom_group_folder_id?: string | null;
}

export class PublicCustomGroupsResponseDTO extends BasicResponseDTO {
  data: PublicCustomGroupCard[];
}

export class PublicCustomGroupConflictResponseDTO extends BasicResponseDTO {
  data: PublicCustomGroupCandidate[];
}
