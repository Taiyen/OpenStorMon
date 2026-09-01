import { Item, Subsystem } from "@dto/architecture.dto"
import { Tag } from "@dto/tag.dto"
import { createContext, Dispatch, SetStateAction } from "react"
import { TagValues } from "../interfaces/interface"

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
  dataTags: Tag[]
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
}

export const TagContext = createContext<ITagContext>(null)