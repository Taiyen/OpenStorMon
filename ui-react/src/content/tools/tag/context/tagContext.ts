import { Item, Subsystem } from "@dto/architecture.dto"
import { createContext, Dispatch, SetStateAction } from "react"
import { PendingDynamicRule, TagRow, TagValueRule, TagValues } from "../interfaces/interface"

export interface IModalStatus {
  name: 'Tag' | "Property" | 'Category'
  isEdit: boolean
  value: string
  hasValues?: boolean
  includeSelf?: boolean
  tagId?: string
  tagValId?: string
}

export interface ITagContext {
  dataTags: TagRow[]
  tableDscrpValuesForValidation: TagValues[]
  setTmpTableDscrpValuesForValidation: Dispatch<SetStateAction<TagValues[]>>
  isModalValueOpen: boolean
  setIsModalValueOpen: Dispatch<SetStateAction<boolean>>
  labelTag: string
  setLabelTag: Dispatch<SetStateAction<string>>
  getDataTags: () => Promise<void>
  modalStatus: IModalStatus
  setModalStatus: Dispatch<SetStateAction<IModalStatus>>
  expandRowKeys: string[]
  setExpandRowKeys: Dispatch<SetStateAction<string[]>>
  itemsData: Item[]
  setItemsData: Dispatch<SetStateAction<Item[]>>
  wasEditTag: boolean
  setWasEditTag: Dispatch<SetStateAction<boolean>>
  isModalOpen: boolean
  setIsModalOpen: Dispatch<SetStateAction<boolean>>
  subsystems: Subsystem[]
  isUserAdminGroup: boolean
  selectedItemKeys: string[]
  setSelectedItemKeys: Dispatch<SetStateAction<string[]>>
  /** Clears items and rule state before another tag or tag value opens in the detail view */
  resetTagDetail: () => void
  dynamicRules: TagValueRule[]
  setDynamicRules: Dispatch<SetStateAction<TagValueRule[]>>
  pendingRules: PendingDynamicRule[]
  setPendingRules: Dispatch<SetStateAction<PendingDynamicRule[]>>
  removedRuleIds: string[]
  setRemovedRuleIds: Dispatch<SetStateAction<string[]>>
}

export const TagContext = createContext<ITagContext>(null)