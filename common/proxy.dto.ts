
import { BasicResponseDTO } from './basicResponse.dto';

export interface ProxySyncDTO {
    ip_host: string;
    alerted: boolean;
    created_at?: Date;
    updated_at: Date;
    version: string;
    version_tooltip?: string;
}

export interface ProxySyncResponse extends BasicResponseDTO {
    data: ProxySyncDTO[];
}