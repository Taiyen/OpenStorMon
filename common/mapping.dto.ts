import { BasicResponseDTO } from './basicResponse.dto';

export class Item {
  item_id: string;
  label: string;
}

export class ItemResponseDTO extends BasicResponseDTO {
  data: Partial<Item>;
}
