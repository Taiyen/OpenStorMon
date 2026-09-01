import { LdapGroup, PartialUser } from "@dto/groupsResponse.dto";
import { MenuItem } from "@dto/menuResponse.dto";
import { MenuItemType } from "antd/es/menu/interface";

export interface GroupObj extends MenuItemType {
  key: number
  label?: string
  description?: string
  title?: string
  users?: PartialUser[]
}
export interface iTreeData extends MenuItem {
  children?: iTreeData[]
  fake?: boolean
  myDisable?: boolean
}

export interface updGroup {
  name: string
  description: string
  user_ids: number[]
}

export interface CheckedNodesPosition {
  node: iTreeData
  pos: string
}
export interface LdapGroupMixId extends LdapGroup {
  id: string
}
