import { HealthStatusMirrorRelDTO } from "./healthStatusMirror.dto";

export class ConsistencyGroupDTO {
    consistency_group_id: string;
    label: string;
    mode?: string;
    status?: string;
    syncing_lvl?: string;
    role?: string;
    mirrors?: HealthStatusMirrorRelDTO[]
}