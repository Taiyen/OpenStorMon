import { BasicResponseDTO } from "./basicResponse.dto";
import { ItemGroup, ItemGroupWithLabels } from "./customGroup.dto";

/** Property names under which the configuration change detection stores item creation and deletion. */
export const ITEM_CREATED = 'Item Created';
export const ITEM_DELETED = 'Item Deleted';



export class ConfigurationChange {
    item_id: string;
    label: string;
    url?: string;
    root_parent: string;
    root_parent_url?: string;
    subsystem: string;
    hw_type: string;
    property: string;
    old_value: string;
    new_value: string;
    timestamp: string;
}

export class ConfigurationChangesDTO extends BasicResponseDTO {
    data: ConfigurationChange[];
}

export class ConfigurationChangeFilterBase {
    label: string;
    user_id?: number;
    group_id?: number;
}

export class ConfigurationChangeFilterPreview extends ConfigurationChangeFilterBase {
    filter_id: string;
}

export class SaveConfigurationChangeFilterRule extends ConfigurationChangeFilterBase {
    rules: ConfigurationChangeFilterRule[];
}

export class ConfigurationChangeFilter extends ConfigurationChangeFilterBase {
    filter_id: string;
    rules?: GetConfigurationChangeFilterRule[];
}

export class ConfigurationChangeFilterRule extends ItemGroup {
    filter_rule_id?: string;
    class: string;
    hw_type: string;
    subsystem: string;
    properties: string[];
    item_group_id?: string;
}

export class GetConfigurationChangeFilterRule extends ItemGroupWithLabels {
    filter_rule_id: string;
    class: string;
    hw_type: string;
    subsystem: string;
    properties: string[];
    item_group_id?: string;
}

export class ConfigurationChangeFiltersDTO extends BasicResponseDTO {
    data: ConfigurationChangeFilter[];
}

export class ConfigurationChangeFilterDTO extends BasicResponseDTO {
    data: ConfigurationChangeFilter;
}

export class ConfigurationChangeFiltersPreviewDTO extends BasicResponseDTO {
    data: ConfigurationChangeFilterPreview[];
}