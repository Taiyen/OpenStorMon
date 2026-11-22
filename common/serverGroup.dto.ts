import { BasicResponseDTO } from './basicResponse.dto';

export class ServerGroup {
    server_group_id: string;
    label: string;
    description: string;
    user_id?: number;
    items: Item[];
    hw_type?: string;
    class?: string;
    group_folder_id?: string;
    group_id?: number;
}

export class Item {
    item_id: string;
    label: string;
    hw_type: string;
}

export class ServerGroupDTO {
    label: string;
    description: string;
    user_id?: number;
    items?: string[];
    hw_type?: string;
    class?: string;
    group_folder_id?: string;
    group_id?: number;
    path?: string;
}

export class ServerGroupsResponseDTO extends BasicResponseDTO {
    data: ServerGroup[];
}

export class ServerGroupResponseDTO extends BasicResponseDTO {
    data: ServerGroup;
}

export class ItemsResponseDTO extends BasicResponseDTO {
    data: Item[];
}
