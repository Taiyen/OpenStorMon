import { ITEM_STATUS, RULE_TYPE } from "@const/aclResponse.constants"
import { BasicResponseDTO } from "./basicResponse.dto"
import { IMenuItem } from "./menuResponse.dto"

export type RuleType = (typeof RULE_TYPE)[keyof typeof RULE_TYPE]
export type ItemStatus = (typeof ITEM_STATUS)[keyof typeof ITEM_STATUS]

export class AclRule {
  rule_id: string
  type: RuleType
  objectItem?: string;
  hwType?: string;
  subsystem?: string;
  _class?: string;

  constructor(rule_id: string, type: RuleType, objectItem?: string, hwType?: string, subsystem?: string, _class?: string) {
    this.rule_id = rule_id;
    this.type = type;
    this.objectItem = objectItem;
    this.hwType = hwType;
    this.subsystem = subsystem;
    this._class = _class;
  }
}

export function fromACL(acl: any): AclRule {
  return new AclRule(
    acl.rule_id,
    acl.type,
    acl.objectItemId,
    acl.hwTypeId,
    acl.subsystemId,
    acl._classId
  );
}

export class CreateAclRuleDTO {
  type: RuleType
  objectItem?: string;
  hwType?: string;
  subsystem?: string;
  _class?: string;
}

export interface IAclMenuItem extends IMenuItem {
  status: ItemStatus

  disabled?: boolean
  nodeId?: string
}

export abstract class AclMenuItem implements IAclMenuItem {
  title: string
  url: string
  status: ItemStatus

  disabled?: boolean
  checkable?: boolean
  key?: string

  _class?: string
  hwType?: string
  subsystem?: string
  children?: AclMenuItem[]

  itemId?: string
  isLeaf?: boolean
  isDefault?: boolean
  isAdmin?: boolean

  pageType?: string

  constructor(title: string, path: string, status: ItemStatus, disabled?: boolean) {
    this.title = title
    this.url = "/api/acl/v1/tree/" + path
    this.status = status
    if (disabled !== undefined) {
      this.disabled = disabled
    }
  }

  getKey(): string {
    const str = JSON.stringify(this)
    const out = Buffer.from(str, "utf8").toString("base64")
    return out
  }
}

export class AclMenuFolder extends AclMenuItem {
  constructor(
    title: string,
    path: string,
    status: ItemStatus,
    _class?: string,
    hwType?: string,
    subsystem?: string,
    itemId?: string
  ) {
    if (hwType !== undefined) {
      path = 'hw_type/' + path;
    }
    super(title, path, status)
    if (_class !== undefined) {
      this._class = _class
    }
    if (hwType !== undefined) {
      this.hwType = hwType
    }
    if (subsystem !== undefined) {
      this.subsystem = subsystem
    }
    if (itemId !== undefined) {
      this.itemId = itemId
    }
    this.key = this.getKey()
  }
}

export class AclMenuLink extends AclMenuItem {
  isLeaf = true

  constructor(title: string, path: string, status: ItemStatus, itemId?: string) {
    super(title, path, status)
    this.url = undefined

    if (itemId !== undefined) {
      this.itemId = itemId
    }
    this.key = this.getKey()
  }
}

export type AclMenuChanges = Record<string, boolean>;

export class AclResponseDTO extends BasicResponseDTO {
  data: AclRule[]
}

export class AclMenuChangesResponseDTO extends BasicResponseDTO {
  data: AclMenuChanges
}

export class AclMenuResponseDTO extends BasicResponseDTO {
  data: Array<AclMenuItem>
  statuses?: { [key: string]: string[] }
}
