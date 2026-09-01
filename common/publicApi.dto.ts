import { BasicResponseDTO } from "./basicResponse.dto";

export class PublicEndpointParam {
    key: string;
    type: string;
    description: string;
}

export class PublicEndpointBodyObject {
    key: string;
    type: string | PublicEndpointBodyObject;
    description?: string;
}

export class PublicEndpoint {
    label: string;
    url: string;
    params?: PublicEndpointParam[];
    body?: PublicEndpointBodyObject[];
}

export class ApiKey {
    apiKey: string;
    expiration: string;
}

export class PublicEndpointsResponseDTO extends BasicResponseDTO {
    data: PublicEndpoint[]
}

export class ApiKeyResponseDTO extends BasicResponseDTO {
    data: ApiKey
}