import { BasicResponseDTO } from './basicResponse.dto';

export class TagValue {
    tag_value_id: string;
    value: string;
    user_id: number;
    createdAt?: string;
    updatedAt?: string;
    tag_id: string;
}

export class CreateTagValue {
    value: string;
    label: string;
}

export class CreateTagValueByTagId {
    value: string;
    tag_id: string;
}

export class UpdateTagValue {
    old_value: string;
    new_value: string;
    label: string;
}

export class UpdateTagValueById {
    old_value: string;
    new_value: string;
    tag_id: string;
}


export class TagValueResponseDTO extends BasicResponseDTO {
    data: TagValue;
}

export class TagValuesResponseDTO extends BasicResponseDTO {
    data: TagValue[];
}