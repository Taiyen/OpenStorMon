import { BasicResponseDTO } from '@dto/basicResponse.dto';

/** One assignment on an item. tag_id is the value id (same id as GET /tags and /:tag_id/items). */
export class PublicItemTag {
    tag_id: string;
    label: string;
    category: string | null;
}

/** Item header plus its direct tag assignments. Known item with no tags is tags: []. */
export class PublicItemTags {
    item_id: string;
    label: string;
    hw_type: string;
    subsystem: string;
    tags: PublicItemTag[];
}

export class PublicItemTagsResponseDTO extends BasicResponseDTO {
    data: PublicItemTags;
}
