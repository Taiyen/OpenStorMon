import { ItemsResponseDTO, LabelsResponseDTO } from '@dto/architecture.dto'
import { BasicResponseDTO } from '@dto/basicResponse.dto'
import { TagResponseDTO, TagsResponseDTO, TagsWithValueIndicatorResponseDTO } from '@dto/tag.dto'
import { TagValueResponseDTO } from '@dto/tagValue.dto'
import axios, { AxiosRequestConfig } from 'axios'
import { API_URL } from 'src/data/Api'
import { postApi, putApi } from 'src/util/apiCalls'
import {
  DynamicRuleBody,
  EditTagLabelPayload,
  NewTagLabelPayload,
  TagLabel,
  TagNewLabel,
  TagValueRulesDTO,
  TagValuesDTO,
} from '../interfaces/interface'

export const URL_TAG = '/api/tag/v1'
const URL_TAG_LABEL = '/api/tag/v1/label'
const URL_TAG_VALUE_NAME = '/api/tag/v1/value/name'
const URL_TAG_VALUE_ID = '/api/tag/v1/value/id'
const URL_TAG_ITEMS = '/api/tag/v1/items/tag_id?tag_id='
const URL_TAG_RULE = '/api/tag/v1/value/rule'
const URL_ITEM_LABELS = `${API_URL.ARCHITECTURE}/labels`
const URL_TAG_RULES = '/api/tag/v1/value/rules'

export interface ITagPayload {
  label: string
}

export const getDataTagsApi = async (config?: AxiosRequestConfig) => {
  try {
    const response = await axios.get<TagsWithValueIndicatorResponseDTO>(URL_TAG, config)
    return response
  } catch (error) {
    console.error(error)
    throw error
  }
}

export const getDataItemsByIdTagsApi = async (id: string, config?: AxiosRequestConfig) => {
  try {
    const response = await axios.get<ItemsResponseDTO>(`${URL_TAG_ITEMS}${id}`, config)
    return response
  } catch (error) {
    console.error(error)
    throw error
  }
}

export const getDataValuesTagsApi = async (label: string, config?: AxiosRequestConfig) => {
  try {
    const response = await axios.get<TagValuesDTO>(`${URL_TAG_VALUE_NAME}?tag_label=${label}`, config)
    return response
  } catch (error) {
    console.error(error)
    throw error
  }
}

export const createTagApi = async (label: string, include_self: boolean) => {
  const payloadTagLabel: TagLabel = {
    label,
    include_self,
  }
  try {
    const response = await postApi<TagsResponseDTO, TagLabel>(URL_TAG_LABEL, payloadTagLabel)
    return response
  } catch (error) {
    console.error(error)
    throw error
  }
}
export const createValueTagApi = async (value: string, label: string) => {
  const payloadTagValueLabel: NewTagLabelPayload = {
    value,
    label,
  }
  try {
    const response = await postApi<TagValueResponseDTO, NewTagLabelPayload>(
      URL_TAG_VALUE_NAME,
      payloadTagValueLabel
    )
    return response
  } catch (error) {
    console.error(error)
    throw error
  }
}

export const editTagApi = async (labelTag: string, label: string, include_self: boolean) => {
  const payloadTagLabelEdit: TagNewLabel = {
    old_label: labelTag,
    new_label: label,
    include_self,
  }
  try {
    const response = await putApi<TagsResponseDTO, TagNewLabel>(URL_TAG_LABEL, payloadTagLabelEdit)
    return response
  } catch (error) {
    console.error(error)
    throw error
  }
}
export const editValueTagApi = async (old_value: string, new_value: string, label: string) => {
  const payloadTagLabelEdit: EditTagLabelPayload = {
    old_value,
    new_value,
    label,
  }
  try {
    const response = await putApi<TagValueResponseDTO, EditTagLabelPayload>(
      URL_TAG_VALUE_NAME,
      payloadTagLabelEdit
    )
    return response
  } catch (error) {
    console.error(error)
    throw error
  }
}

export const deleteTagApi = async (label: string) => {
  const payLoadLabel: TagLabel = {
    label,
  }
  try {
    const response = await axios.delete<TagResponseDTO>(URL_TAG_LABEL, { data: payLoadLabel })
    return response
  } catch (error) {
    console.error(error)
    throw error
  }
}
export const deleteValueTagApi = async (value: string, tag_id: string) => {
  const payLoadValue = {
    value,
    tag_id,
  }
  try {
    const response = await axios.delete<TagValueResponseDTO>(URL_TAG_VALUE_ID, {
      data: payLoadValue,
    })
    return response
  } catch (error) {
    console.error(error)
    throw error
  }
}

export const getRulesByTagIdApi = (tagId: string, config?: AxiosRequestConfig) =>
  axios.get<TagValueRulesDTO>(`${URL_TAG_RULES}/tag_id/${tagId}`, config)

export const getRulesByTagValueIdApi = (tagValueId: string, config?: AxiosRequestConfig) =>
  axios.get<TagValueRulesDTO>(`${URL_TAG_RULES}/${tagValueId}`, config)

export const createRuleByTagIdApi = (tagId: string, body: DynamicRuleBody) =>
  postApi<BasicResponseDTO, DynamicRuleBody & { tag_id: string }>(`${URL_TAG_RULE}/tag_id`, { tag_id: tagId, ...body })

export const createRuleByTagValueIdApi = (tagValueId: string, body: DynamicRuleBody) =>
  postApi<BasicResponseDTO, DynamicRuleBody & { tag_value_id: string }>(URL_TAG_RULE, { tag_value_id: tagValueId, ...body })

export const deleteRuleApi = (ruleId: string) => axios.delete<BasicResponseDTO>(`${URL_TAG_RULE}/${ruleId}`)

export const getItemLabelsApi = (itemIds: string[], config?: AxiosRequestConfig) =>
  postApi<LabelsResponseDTO, { item_ids: string[] }>(URL_ITEM_LABELS,{ item_ids: itemIds }, config)
