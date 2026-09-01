import { RULE_TYPE } from '@const/adminGroups.constants';
import { BasicResponseDTO } from './basicResponse.dto';

export type RuleType = typeof RULE_TYPE[keyof typeof RULE_TYPE];

export class AdminRoleRule {
  rule_id: string;
  type: RuleType;
  value?: string;

  constructor(rule_id: string, type: RuleType, value?: string) {
    this.rule_id = rule_id;
    this.type = type;
    if (value !== undefined) {
      this.value = value;
    }
  }
}

export class ConfigItem {
  title: string;
  isAllowed?: boolean;

  constructor(title: string, isAllowed?: boolean) {
    this.title = title;

    if (isAllowed !== undefined) {
      this.isAllowed = isAllowed;
    }
  }
}

export class HwTypeConfigItem extends ConfigItem {
  hwType: string;

  constructor(title: string, hwType: string, isAllowed?: boolean) {
    super(title, isAllowed);
    this.hwType = hwType;
  }
}

export class ClassConfigFolder extends ConfigItem {
  class: string;
  children: HwTypeConfigItem[];

  constructor(title: string, pClass: string, isAllowed?: boolean) {
    super(title, isAllowed);
    this.class = pClass;
  }
}

export class AdminGroupsResponseDTO extends BasicResponseDTO {
  data: ClassConfigFolder[]
}
