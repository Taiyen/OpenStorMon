import { strict as assert } from 'assert';

import {
  HttpStatus,
  Injectable,
  UseInterceptors,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import { Any, Repository } from 'typeorm';

import { RULE_TYPE } from "@const/aclResponse.constants"

import { Class } from '@xormon/entity/class.entity';
import { HwType } from '@xormon/entity/hwType.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { Subsystem } from '@xormon/entity/subsystem.entity';
import { Group } from '@xormon/entity/group.entity';
import { User } from '@xormon/entity/user.entity';

import { ACLService } from '@xormon/service/acl/acl.service';

import {
  PublicACLRuleDTO,
  PublicACLRulesDTO,
  PublicACLResponseDTO,
  PublicACLSingleResponseDTO,
  PublicACLMultipleResponseDTO,
  PublicACLGroupDTO,
  PublicACLGroupResponseDTO,
} from '@xormon/common/publicAcl.dto';

@Injectable()
export class AclPublicService {

  public constructor(
    private readonly aclService: ACLService,
    @InjectRepository(Class) private classesRepository: Repository<Class>,
    @InjectRepository(HwType) private hwTypesRepository: Repository<HwType>,
    @InjectRepository(Subsystem) private subsystemsRepository: Repository<Subsystem>,
    @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
    @InjectRepository(Group) private groupsRepository: Repository<Group>,
    @InjectRepository(User) private usersRepository: Repository<User>,
  ) { }

  public validateRules(rules: PublicACLRuleDTO | PublicACLRulesDTO): any {
    const keys = {
      classes: "class",
      hwTypes: "hwType",
      itemIds: "itemId",
    };
    if (!Array.isArray(rules)) {
      rules = [rules];
    }
    const ret = [];

    for (const rule of rules) {
      let valid = true;
      let multirule = false;
      for (const key in keys) {
        if (rule[key] !== undefined) {
          multirule = true;
          if (!Array.isArray(rule[key])
              || (rule.rule_id !== undefined)) {
            valid = false;
            break;
          }
        }
      }
      if (valid) {
        if (multirule) {
          valid = ([
            "class", "hwType", "subsystem", "itemId"
          ].map((key) => rule[key])
           .filter((value) => value !== undefined)
           .length === 0);
        } else {
          valid = this.isValidRuleSyntax(rule);
        }
      }
      if (!valid) {
        ret.push(rule);
      }
    }

    return ret;
  }

  public normalizedRules(
    rules: PublicACLRuleDTO | PublicACLRulesDTO
  ): PublicACLRulesDTO {
    const keys = {
      classes: "class",
      hwTypes: "hwType",
      itemIds: "itemId",
    };

    function unpack(arr, key) {
      return arr.map((x) => ({[key]: x}));
    }

    const ret = [];

    if (!Array.isArray(rules)) {
      rules = [rules];
    }

    for (const rule of rules) {
      let pushed = false;
      for (const key in keys) {
        if (rule[key] !== undefined) {
          if (!Array.isArray(rule[key])) {
            // TODO exception?
          }
          pushed = true;
          ret.push(...unpack(rule[key], keys[key]));
        }
      }
      if (!pushed) {
        ret.push(rule);
      }
    }

    return ret;
  }

  // Create/Update
  public async addRules(
    rules: PublicACLRulesDTO,
    group_id: number
  ): Promise<PublicACLMultipleResponseDTO> {
    // any rules?
    if (rules.length < 1) {
      return {
        message: 'No rules provided',
        statusCode: HttpStatus.BAD_REQUEST,
        data: rules,
      };
    }

    const badRules = [];

    // check syntax
    for (const rule of rules) {
      if (!this.isValidRuleSyntax(rule)) {
        badRules.push(rule);
      }
    }
    if (badRules.length > 0) {
      return {
        message: 'Invalid rule syntax',
        statusCode: HttpStatus.BAD_REQUEST,
        data: badRules,
      };
    }

    // check update
    const isUpdate = (rules[0].rule_id !== undefined);
    for (const rule of rules) {
      if ((isUpdate && (rule.rule_id === undefined))
          || (!isUpdate && (rule.rule_id !== undefined))) {
        return {
          message: 'Mixing create and update forbidden',
          statusCode: HttpStatus.BAD_REQUEST,
          data: rules,
        }
      }
    }

    if (isUpdate) {
      // check ids
      const foundRules = (await this.getRules(
        group_id,
        rules.map((rule) => rule.rule_id)
      )).data;
      for (const rule of rules) {
        if (foundRules.find((r) => (r.rule_id === rule.rule_id)) === undefined) {
          badRules.push(rule);
        }
      }
      if (badRules.length > 0) {
        return {
          message: 'Non-existent rules',
          statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
          data: badRules,
        };
      }
    }

    // check targets and add hwTypes
    for (const rule of rules) {
      const entity = await this.findEntity(rule); // TODO optimize?
      if (entity === null) {
        badRules.push(rule);
        continue;
      }
      if (rule.itemId !== undefined) {
        rule.hwType = (entity as ObjectItem).hw_type;
      }
    }
    if (badRules.length > 0) {
      return {
        message: 'Non-existent targets',
        statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
        data: badRules,
      };
    }

    // checks existing rules (just ignore them and add new ones)
    const existingRules = [];
    if (!isUpdate) {
      const newRules = [];
      for (const rule of rules) {
        const foundRule = await this.findRule(rule, group_id); // TODO optimize?
        if (foundRule === undefined) {
          newRules.push(rule);
        } else {
          existingRules.push(foundRule);
        }
      }
      if (newRules.length < 1) {
        return {
          message: 'Rules already exist',
          statusCode: HttpStatus.OK,
          data: existingRules,
        };
      }
      rules = newRules;
    }

    // save rules
    const saved = (await this.aclService.saveRules(
      group_id,
      {
        data: rules.map((rule) => this.internalizeRule(rule)),
      }
    )).map((rule) => this.normalizeRule(rule));

    if (existingRules.length > 0) {
      return {
        message: 'Some rules added',
        statusCode: HttpStatus.CREATED,
        data: [...saved, ...existingRules],
      };
    }

    return {
      message: isUpdate ? 'Rules updated' : 'Rules added',
      statusCode: isUpdate ? HttpStatus.OK : HttpStatus.CREATED,
      data: saved,
    };
  }

  // Read
  public async getRules(
    group_id: number,
    rule_id?: string[]
  ): Promise<PublicACLMultipleResponseDTO> {
    const ret = [];

    if ((rule_id !== undefined) && !Array.isArray(rule_id)) {
      rule_id = [rule_id];
    }

    for (const rule of await this.aclService.getRules(group_id, rule_id)) {
      const normalized = this.normalizeRule(rule);
      ret.push(normalized);
    }

    return {
      statusCode: HttpStatus.OK,
      data: ret,
    };
  }

  // Delete
  public async deleteRules(
    group_id: number,
    rule_id: string[]
  ): Promise<PublicACLMultipleResponseDTO> {
    const rules = (await this.getRules(group_id, rule_id)).data;
    const deleteRes = await this.aclService.deleteRules(group_id, rule_id);

    return {
      statusCode: HttpStatus.OK,
      message: `Deleted ${deleteRes.length} rules.`,
      data: deleteRes.map((rule) => this.normalizeRule(rule)),
    };
  }

  private normalizeRule(rule) {
    const d = {
      rule_id: rule.rule_id,
      class: rule._classId,
      hwType: rule.hwTypeId,
      subsystem: rule.subsystemId,
      itemId: rule.objectItemId,
      group: rule.group.group_id,
    };

    if (!([undefined, null].includes(d.itemId))) {
      return {
        rule_id: d.rule_id,
        itemId: d.itemId,
        group: d.group,
      };
    }

    for (const key in d) {
      if ([undefined, null].includes(d[key])) {
        delete d[key];
      }
    }

    return d;
  }

  private getRuleType(rule) {
    if (rule.itemId !== undefined) {
      return RULE_TYPE.ID;
    }

    if (rule.class !== undefined) {
      return RULE_TYPE.CLASS;
    }

    if ((rule.hwType !== undefined)
          && (rule.subsystem === undefined)) {
      return RULE_TYPE.HWTYPE;
    }

    if ((rule.hwType !== undefined)
          && (rule.subsystem !== undefined)) {
      return RULE_TYPE.SUBSYS;
    }

    assert(false);
  }

  private internalizeRule(rule) {
    const d = {
      rule_id: rule.rule_id,
      _class: rule.class,
      hwType: rule.hwType,
      subsystem: rule.subsystem,
      objectItem: rule.itemId,
      group: {
        group_id: rule.group,
      },
      type: this.getRuleType(rule),
    };

    for (const key in d) {
      if ([undefined, null].includes(d[key])) {
        delete d[key];
      }
    }

    return d;
  }

  private isValidRuleSyntax(rule) {
    const keys = [
      "class",
      "hwType",
      "subsystem",
      "itemId",
    ];

    if (rule.subsystem !== undefined) {
      return ((rule.hwType !== undefined)
          && (rule.class === undefined)
          && (rule.itemId === undefined))
    }

    return (keys.map((key) => rule[key])
                .filter((value) => value !== undefined)
                .length === 1);
  }

  private async findRule(rule, group_id) {
    const keys = [
      "class",
      "hwType",
      "subsystem",
      "itemId",
    ];

    const rules = (await this.getRules(group_id)).data;

    const foundRule = rules.find((r) => {
      const _r = {};
      const r2 = {};
      for (const key of keys) {
        if (r[key] !== undefined) {
          _r[key] = r[key];
        }
        if (rule[key] !== undefined) {
          r2[key] = rule[key];
        }
      }
      for (const key of keys) {
        if (_r[key] !== r2[key]) {
          return false;
        }
      }
      return true;
    });

    return foundRule;
  }

  private async findEntity(rule) {
    // TODO check if entity is ACL-compliant?

    if (rule.class !== undefined) {
      return await this.classesRepository.findOneBy({
        _class: rule.class,
      });
    }

    if ((rule.hwType !== undefined)
          && (rule.subsystem === undefined)) {
      return await this.hwTypesRepository.findOneBy({
        hw_type: rule.hwType,
      });
    }

    if ((rule.hwType !== undefined)
          && (rule.subsystem !== undefined)) {
      return await this.subsystemsRepository.findOneBy({
        hw_type: rule.hwType,
        subsystem: rule.subsystem,
      });
    }

    if (rule.itemId !== undefined) {
      return await this.objectItemsRepository.findOneBy({
        item_id: rule.itemId,
      });
    }

    assert(false, 'Entity syntax incorrect');
  }

  //#region ACL groups

  // Create
  public async addGroup(
    group: PublicACLGroupDTO
  ): Promise<PublicACLGroupResponseDTO> {
    const usernames = group.users ?? [];
    const users = await this.usersRepository.findBy({ username: Any(usernames) });
    const missing = usernames.filter(u => !users.find(e => e.username === u));
    if (missing.length > 0) {
      return {
        statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
        data: null,
        message: `Unknown users: ${missing.join(', ')}`,
      };
    }

    try {
      const saved = await this.groupsRepository.save({
        name: group.name,
        description: group.description,
        _users: users,
      });
      return {
        statusCode: HttpStatus.CREATED,
        data: [await this.normalizeGroup(saved)],
      };
    } catch (err) {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        data: null,
        error: err.message,
      };
    }
  }

  // Update
  public async updateGroup(
    group_id: number,
    update: Partial<PublicACLGroupDTO>
  ): Promise<PublicACLGroupResponseDTO> {
    const existing = await this.groupsRepository.findOne({
      where: { group_id },
      relations: { _users: true },
    });
    if (!existing) {
      return {
        statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
        data: null,
        message: `Group ${group_id} not found`,
      };
    }

    if (update.name !== undefined) existing.name = update.name;
    if (update.description !== undefined) existing.description = update.description;
    if (update.users !== undefined) {
      const users = await this.usersRepository.findBy({ username: Any(update.users) });
      const missing = update.users.filter(u => !users.find(e => e.username === u));
      if (missing.length > 0) {
        return {
          statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
          data: null,
          message: `Unknown users: ${missing.join(', ')}`,
        };
      }
      existing._users = users;
    }

    try {
      const saved = await this.groupsRepository.save(existing);
      return {
        statusCode: HttpStatus.OK,
        data: [await this.normalizeGroup(saved)],
      };
    } catch (err) {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        data: null,
        error: err.message,
      };
    }
  }

  // Delete
  public async deleteGroup(
    group_id: number
  ): Promise<PublicACLGroupResponseDTO> {
    if (group_id === 1) {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        data: null,
        message: "Cannot delete admin group",
      };
    }
    const existing = await this.groupsRepository.findOne({
      where: { group_id },
      relations: { _users: true },
    });
    if (!existing) {
      return {
        statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
        data: null,
        message: `Group ${group_id} not found`,
      };
    }

    try {
      await this.groupsRepository.delete({ group_id });
      return {
        statusCode: HttpStatus.OK,
        data: [await this.normalizeGroup(existing)],
        message: `Group ${group_id} deleted`,
      };
    } catch (err) {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        data: null,
        error: err.message,
      };
    }
  }

  // Read
  public async getGroups(
    group_id?: number[]
  ): Promise<PublicACLGroupResponseDTO> {
    const ret = [];

    if ((group_id !== undefined) && !Array.isArray(group_id)) {
      group_id = [group_id];
    }

    const findObj: Record<string, any> = {
      relations: { _users: true },
    };
    if (group_id !== undefined) {
      findObj.where = {
        group_id: Any(group_id),
      };
    }

    const groups = await this.groupsRepository.find(findObj);

    for (const group of groups) {
      ret.push(await this.normalizeGroup(group));
    }

    return {
      statusCode: HttpStatus.OK,
      data: ret,
    };
  }

  private async normalizeGroup(group: Group): Promise<PublicACLGroupDTO> {
    const users = group._users ?? (await this.groupsRepository.findOne({
      where: { group_id: group.group_id },
      relations: { _users: true },
    }))._users;
    return {
      group_id: group.group_id,
      name: group.name,
      description: group.description,
      users: users.map((u) => u.username),
    };
  }

}
