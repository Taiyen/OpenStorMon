import { BasicResponseDTO } from '@dto/basicResponse.dto'
import type { ItemGroup } from '@dto/customGroup.dto'
import { TagWithValueIndicator } from '@dto/tag.dto'

export interface TagLabel {
  label: string
  include_self?: boolean
  has_values?: boolean
}
export interface NewTagLabelPayload {
  value: string
  label: string
}
export interface EditTagLabelPayload {
  old_value: string
  new_value: string
  label: string
}
export interface TagNewLabel {
  old_label: string
  new_label: string
  include_self?: boolean
}

export interface TagValues {
  tag_value_id: string
  value: string
  tag_id: string
  user_id?: string
  createdAt?: string
  updatedAt?: string
  nodelete?: boolean
}

export interface TagValuesDTO extends BasicResponseDTO {
  data: TagValues[]
}

export interface TagValueRule {
  tag_value_rule_id: string
  tag_value_id: string
  class: string
  hw_type: string | null
  subsystem: string | null
  rule: ItemGroup | null
}

export interface TagValueRulesDTO extends BasicResponseDTO {
  data: TagValueRule[]
}

export interface DynamicRuleBody {
  class: string
  hw_type?: string
  subsystem: string
  rule: ItemGroup
}

export interface PendingDynamicRule {
  key: string
  body: DynamicRuleBody
  itemLabels: Record<string, string>
}

export type RuleSummaryInput = Pick<TagValueRule, 'class' | 'hw_type' | 'subsystem' | 'rule'>

export type TagRow = TagWithValueIndicator & { nodelete?: boolean }
