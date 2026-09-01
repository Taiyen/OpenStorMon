import { BasicResponseDTO } from './basicResponse.dto';

export class MenuGroupDTO {
    label: string;
    group_id?: string;
    type?: MenuGroupSubsystems
}

export enum MenuGroupSubsystems {
    MENUGROUP = "menugroup",
    SUBMENUGROUP = "submenugroup"
}

export class MenuGroupResponseDTO extends BasicResponseDTO {
    data: MenuGroupDTO | MenuGroupDTO[];
}

