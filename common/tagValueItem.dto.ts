import { BasicResponseDTO } from './basicResponse.dto';

export class TagValueItem {
    tag_value_item_id: string;
    item_id: string;
    tag_value_id: string;
    createdAt?: string;
}

export class CreateTagValueItem {
    item_id: string;
    tag_value_id: string;
}

export class UpdateTagValueItem {
    item_id: string;
    tag_value_id: string;
}

export class DeleteTagValueItem {
    tag_value_item_id: string;
}

export class TagValueItemIds {
    tag_value_id: string;
    item_ids: string[];
}

export class TagValueItemResponseDTO extends BasicResponseDTO {
    data: TagValueItem;
}

export class TagValueItemsResponseDTO extends BasicResponseDTO {
    data: TagValueItem[];
}