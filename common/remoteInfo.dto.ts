import { BasicResponseDTO } from "./basicResponse.dto";

export interface RemoteInfoDto {
    url: string;
    token: string;
    destination: string;
    metricsPort: number;
}

export interface RemoteResponse {
    message: string;
    success: boolean;
    statusCode: number;
}

export interface RemoteBasicResponseDTO extends BasicResponseDTO {
    data: RemoteResponse[];
}