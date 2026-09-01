import { BasicResponseDTO } from './basicResponse.dto';
import { TagValueItem } from './tagValueItem.dto';

export class Tag {
    tag_id: string;
    label: string;
    category?: string;
    user_id?: number;
    createdAt?: string;
    updatedAt?: string;
    include_self?: boolean;
}

export class TagCategory {
    category_id: string;
    category_label: string;
    createdAt?: string;
    updatedAt?: string;
    hw_type?: string;
    subsystem?: string;
}

export class CreateTag {
    label: string;
    include_self: boolean;
}

export class UpdateTag {
    old_label: string;
    new_label: string;
    include_self: boolean;
}

export class TagWithValueIndicator extends Tag {
    has_values?: boolean;
}

export class TagIdItemIds {
    item_ids: string[];
    tag_id: string;
}

export class TagWithValueIndicatorResponseDTO extends BasicResponseDTO {
    data: TagWithValueIndicator
}

export class TagsWithValueIndicatorResponseDTO extends BasicResponseDTO {
    data: TagWithValueIndicator[]
}

export class TagResponseDTO extends BasicResponseDTO {
    data: Tag;
}

export class TagsResponseDTO extends BasicResponseDTO {
    data: Tag[];
}

export class TagCategoriesResponseDTO extends BasicResponseDTO {
    data: TagCategory[];
}

export class TagCategoryCreatedResponseDTO extends BasicResponseDTO {
    tag_id: string;
    assigned_items: string[];
}
  
export class DeleteItemsByIdsBody {
    item_ids: string[];
}

export class CreateItemsForTagBody {
    item_ids: string[];
}

