import { BasicResponseDTO } from './basicResponse.dto';

export class ApiVersion {
  version: string;
  endpoint: string;
  method: string;
  body?: object;
}

export class Api {
  name: string;
  versions: ApiVersion[];
}

export class ApisResponseDTO extends BasicResponseDTO {
  data: Api[];
}
