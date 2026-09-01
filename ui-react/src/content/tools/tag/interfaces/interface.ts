import { BasicResponseDTO } from '@dto/basicResponse.dto'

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
}

export interface TagValuesDTO extends BasicResponseDTO {
  data: TagValues[]
}
