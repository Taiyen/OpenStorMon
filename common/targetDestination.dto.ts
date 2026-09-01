import { BasicResponseDTO } from './basicResponse.dto';

export class TargetDestinationBase {
    destination: string;
    url: string;
    port: number;
    token: string;
    ip?: string;
}

export class SaveTargetDestination extends TargetDestinationBase {
    hostcfg_ids: string[] | null; // null = all hostcfgs
}

export class TargetDestinationDTO extends TargetDestinationBase {
    target_destination_id: string;
    hostcfgs: TargetDestinationHostcfg[] | null;
}

export class TargetDestinationHostcfg {
    hostcfg_id: string;
    label: string;
}

export class TargetDestinationsResponseDTO extends BasicResponseDTO {
    data: TargetDestinationDTO[];
}

export class TargetDestinationResponseDTO extends BasicResponseDTO {
    data: TargetDestinationDTO;
}