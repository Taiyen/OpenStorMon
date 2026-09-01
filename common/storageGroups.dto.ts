import { BasicResponseDTO } from './basicResponse.dto';
import { MenuItem } from './menuResponse.dto';

export class SGRegexPreviewDTO {
  regex: string[];
}

export class StorageGroup {
  storage_group_id: string;
  label: string;
  description: string;
  regex: boolean;
  devices: Device[];
  path?: string;
  group_folder_id?: string;
  group?: {
    group_id: number;
    name: string;
  };
}

export class Device {
  item_id: string;
  label: string;
  hw_type: string;
}

export class StorageGroupDTO {
  label: string;
  description: string;
  devices?: string[];
  regex?: string[];
  group_id?: number; // user group id
  group_folder_id?: string; // storage group folder id
}

export class GroupFolderTree {
  group_folder_id?: string;
  label: string;
  children?: GroupFolderTree[];
}

export class GroupGroupFolderTree {
  group_id: number;
  label: string;
  children: GroupFolderTree[];
}

export class CreateGroupFolder {
  label: string;
  parent?: string;
  group_id?: number;
  hw_type?: string;
  class?: string;
}

export class GroupGroupFolder extends MenuItem {
  group_id: number;
}

export class StorageGroupsResponseDTO extends BasicResponseDTO {
  data: StorageGroup[];
}

export class StorageGroupResponseDTO extends BasicResponseDTO {
  data: StorageGroup;
}

export class DevicesResponseDTO extends BasicResponseDTO {
  data: Device[];
}

export class GroupGroupsResponseDTO extends BasicResponseDTO {
  data: GroupGroupFolder[];
}

export class GroupsFolderResponseDTO extends BasicResponseDTO {
  data: GroupFolderTree[];
}

export class GroupFolderResponseDTO extends BasicResponseDTO {
  data: {
    group_folder_id: string;
    label: string;
    group_id?: number;
  };
}
export class GroupGroupsFolderResponseDTO extends BasicResponseDTO {
  data: GroupGroupFolderTree[];
}
