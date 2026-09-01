import { BackendService } from './backendResponse.dto';
import { BasicResponseDTO } from './basicResponse.dto';

export interface IConnectionTestResult {
  connected?: boolean;
  message?: string[];
}

export interface ITestSection {
  success: boolean;
  label: string;
  acceptable?: boolean;
  text?: string;
}

export class MicroserviceResponseDTO extends BasicResponseDTO {
  data?: IConnectionTestResult;
}

export class MicroserviceChangeStateResponseDTO extends BasicResponseDTO {
  data?: BackendService;
}

export class MicroservicesChangeStateResponseDTO extends BasicResponseDTO {
  data: BackendService[];
}