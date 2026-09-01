import { BasicResponseDTO } from "./basicResponse.dto";
import { ConsistencyGroupDTO } from "./consistencyGroup.dto";
import { RelDirection, Severity } from "./constants/healthStatusMirror.constants";

export class HealthStatusMirrorDTO {
    source_vol_id: string;
    target_vol_id: string;
    source_item_id: string;
    source_item_label?: string;
    target_item_id?: string;
    target_item_label?: string;
    type_state: string;
    severity: Severity;
    system_name: string;
    remote_system_name: string;
    freeze_time?: number | Date;
    progress?: number
    consistency_group_id?: string;
    consistency_group_label?: string;
    _consistency_group?: ConsistencyGroupDTO

    s_item_url?: string;
    s_device_url?: string;

    t_item_url?: string;
    t_device_url?: string;

    direction?: RelDirection;
}

export class HealthStatusMirrorBackDTO {
    vol_id: string;
    hostcfg_id: string
    item_id: string;
}

export interface ConsistencyGroupMirrorMapDTO {
    cgMirrors: Record<string, {
        mirrors: HealthStatusMirrorDTO[];
        label: string;
        id: string;
    }>;
    noCgMirrors: HealthStatusMirrorDTO[];
}

export type MirrorRole = "primary" | "secondary";

export class HealthStatusMirrorRelDTO {
    source_vol_id: string;
    source_hostcfg_id: string
    target_vol_id: string;
    target_hostcfg_id?: string;
    system_name: string;
    remote_system_name: string;
    consistency_group_id?: string;
    consistency_group_label?: string;
    type_state: string;
    severity: Severity;
    freeze_time?: number;
    progress?: number;
    item_id: string;
    target_vol_name?: string;
    source_vol_name?: string;
    role: MirrorRole;
    selfLink?: boolean;
    selfLinkTargetVolId?: string;
}

export class MirrorsDTO {
    mirrors: HealthStatusMirrorRelDTO[];
    consistencyGroups: ConsistencyGroupDTO[];
}

export class HealthStatusMirrorsDTOResponse extends BasicResponseDTO {
    data?: HealthStatusMirrorDTO[]
}

export class HealthStatusMirrorDTOResponse extends BasicResponseDTO {
    data?: HealthStatusMirrorDTO
}
export class MirrorsResponseDTO extends BasicResponseDTO {
    data?: MirrorsDTO;
}

export class CGMirrorsResponseDTO extends BasicResponseDTO {
    data?: ConsistencyGroupMirrorMapDTO;
}