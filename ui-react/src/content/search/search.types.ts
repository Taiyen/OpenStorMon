export type BaseFilterType =
  | 'search'
  | 'regex'
  | 'ip'
  | 'mac'
  | 'wwn'
  | 'volid'
  | 'health_status'
  | 'tag';

export type CompositeFilterType = 'class_subsystem' | 'hw_type_subsystem' | 'tag_category_tag';
export type FilterTagType = BaseFilterType | CompositeFilterType;
export type SelectionType = BaseFilterType | 'technology' | 'tag_category';

export interface FilterTag {
  type: FilterTagType;
  value: string;
  label: string;
}

export interface ClassificationItem {
  subsystem: string;
  subsystemLabel: string;
}

export interface ClassBasedItem extends ClassificationItem {
  class: string;
  classLabel: string;
  hwType?: never;
  hwTypeLabel?: never;
}

export interface HwTypeBasedItem extends ClassificationItem {
  hwType: string;
  hwTypeLabel: string;
  class?: never;
  classLabel?: never;
}

export type SubsystemClassificationItem = ClassBasedItem | HwTypeBasedItem;

export interface SearchOption {
  value: string;
  key: string;
  link: string;
  label?: string;
}
