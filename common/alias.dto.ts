import { Item } from "./architecture.dto";
import { BasicResponseDTO } from "./basicResponse.dto";

export class Alias {
    item_id: string;
    alias: string;
}

export class ItemAlias extends Item {
    alias: string;
}

export class AliasesResponseDTO extends BasicResponseDTO {
    data: ItemAlias[];
}