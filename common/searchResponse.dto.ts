import { Item } from './architecture.dto';
import { BasicResponseDTO } from './basicResponse.dto';

export class SearchItemResponse {
  metadata: {
    start: number;
    end: number;
    max: number;
    page: number;
    info?: string;
  };
  items: Item[];
}

export class SearchItemResponseDTO extends BasicResponseDTO {
  data: SearchItemResponse;
}
