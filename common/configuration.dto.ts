import { BasicResponseDTO } from "./basicResponse.dto";

export class JsonConfiguration {
    item_id: string;
    label: string;
}

export class FindProperties {
    uuids: string[];
    properties: string[];
}

export class ItemProperties {
    [item_id: string]: Record<string, string>;
}

export class ItemPropertiesDTO extends BasicResponseDTO {
    data: ItemProperties;
}