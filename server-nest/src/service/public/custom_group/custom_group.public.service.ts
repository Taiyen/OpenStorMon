import { HttpStatus, Injectable } from '@nestjs/common';
import { Item } from '@dto/architecture.dto';
import {
  CustomGroup as CustomGroupDefinition,
  CustomGroupItemGroup,
} from '@dto/customGroup.dto';
import { PublicCustomGroupCard, PublicCustomGroupItem } from './custom_group.public.dto';
import { getDataSource } from '../../../config/dataSource';
import type { CustomGroup } from '../../../entity/customGroup.entity';
import { ObjectItem } from '../../../entity/objectItem.entity';
import { XormonException } from '../../../exception/xormon.exception';
import { ACLCheck } from '../../acl/ACLCheck';
import { ItemGroupWrapper } from '../../custom_group/ItemGroupWrapper';
import { CustomGroupService } from '../../custom_group/custom_group.service';
import { PublicItemResolver } from '../common/public-item.resolver';
import {
  isCustomGroupUuid,
  isCustomGroupVisible,
  pickUniqueVisibleByLabel,
  toPublicCustomGroupCard,
} from './custom_group.public.resolve';

// Decoupled from Request so an MCP tool can build this too.
export type PublicCustomGroupCaller = {
  user_id: number;
  group_ids: number[];
};

// `item` is live membership, not a column, unlike the other filters.
export type PublicCustomGroupListFilters = {
  class?: string;
  hw_type?: string;
  subsystem?: string;
  label?: string;
  item?: string;
};

const NOT_VISIBLE = 'Custom group not visible';

// Read-only custom group ops shared by HTTP and MCP; ACL is always the caller, never the group author.
// Errors: 403 unknown/invisible UUID, 404 no label match, 409 several matches (candidates in data).
@Injectable()
export class CustomGroupPublicService {
  constructor(
    private readonly customGroupService: CustomGroupService,
    private readonly itemResolver: PublicItemResolver,
  ) {}

  // Door 1: sorted by label like the UI list.
  async listVisible(
    caller: PublicCustomGroupCaller,
    filters: PublicCustomGroupListFilters = {},
  ): Promise<PublicCustomGroupCard[]> {
    let groups = await this.customGroupService.getAllCustomGroups(caller.user_id, caller.group_ids);

    if (filters.class) {
      groups = groups.filter((group) => group.class === filters.class);
    }
    if (filters.hw_type) {
      groups = groups.filter((group) => group.hw_type === filters.hw_type);
    }
    if (filters.subsystem) {
      groups = groups.filter((group) => group.subsystem === filters.subsystem);
    }
    if (filters.label) {
      groups = groups.filter((group) => group.label === filters.label);
    }
    if (filters.item) {
      groups = await this.groupsContaining(caller, groups, filters.item);
    }

    return groups
      .map(toPublicCustomGroupCard)
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
  }

  // Empty list, not 404, when the item is visible but in no group.
  private async groupsContaining<T extends { custom_group_id: string }>(
    caller: PublicCustomGroupCaller,
    groups: T[],
    itemRef: string,
  ): Promise<T[]> {
    const itemId = await this.resolveMemberId(caller, itemRef);
    const containing: T[] = [];

    for (const group of groups) {
      const loaded = await this.customGroupService.getCustomGroup(group.custom_group_id);
      if (!loaded) {
        continue;
      }
      const members = await this.resolveMembersLive(loaded);
      if (members.some((member) => member.item_id === itemId)) {
        containing.push(group);
      }
    }

    return containing;
  }

  // Tries an item id first (403 if not the caller's), else falls back to name resolution.
  private async resolveMemberId(caller: PublicCustomGroupCaller, itemRef: string): Promise<string> {
    const byId = await getDataSource().getRepository(ObjectItem).findOneBy({ item_id: itemRef });
    if (byId) {
      const [item] = await this.itemResolver.requireVisibleByIds(caller, [byId.item_id]);
      return item.item_id;
    }
    const [item] = await this.itemResolver.resolveNames(caller, [itemRef]);
    return item.item_id;
  }

  // ref is a UUID or a label: unknown/foreign UUID -> 403; label resolved against the caller-visible set (0 -> 404, 1 -> match, 2+ -> 409).
  async getVisibleGroup(caller: PublicCustomGroupCaller, ref: string): Promise<CustomGroup> {
    if (isCustomGroupUuid(ref)) {
      const group = await this.customGroupService.getCustomGroup(ref);
      if (!group || !isCustomGroupVisible(group, caller.user_id, caller.group_ids)) {
        throw new XormonException(NOT_VISIBLE, HttpStatus.FORBIDDEN);
      }
      return group;
    }

    const visible = await this.customGroupService.getAllCustomGroups(caller.user_id, caller.group_ids);
    const match = pickUniqueVisibleByLabel(visible, ref);
    const loaded = await this.customGroupService.getCustomGroup(match.custom_group_id);
    if (!loaded) {
      throw new XormonException(NOT_VISIBLE, HttpStatus.FORBIDDEN);
    }
    return loaded;
  }

  // Door 2: resolves rules, then drops items outside the caller's ACL.
  async getMembers(caller: PublicCustomGroupCaller, ref: string): Promise<PublicCustomGroupItem[]> {
    const group = await this.getVisibleGroup(caller, ref);
    const resolved = await this.resolveMembersLive(group);

    const allowed = new Set(
      await ACLCheck.filterItemsByRulesTopDown(
        caller.group_ids,
        resolved.map((item) => item.item_id),
      ),
    );

    return resolved
      .filter((item) => allowed.has(item.item_id))
      .map((item) => ({
        item_id: item.item_id,
        label: item.label,
        ...(item.hw_type ? { hw_type: item.hw_type } : {}),
        ...(item.subsystem ? { subsystem: item.subsystem } : {}),
      }));
  }

  // Door 3: strips the folder relation object but keeps the folder id.
  async getDefinition(caller: PublicCustomGroupCaller, ref: string): Promise<CustomGroupDefinition> {
    const group = await this.getVisibleGroup(caller, ref);
    // Rules may be trimmed/redacted later; returned as-is for now.
    const { custom_group_folder: _folder, ...row } = group;
    return {
      ...row,
      custom_group_folder_id: group.custom_group_folder_id,
      groups: ItemGroupWrapper.formatItemGroups<CustomGroupItemGroup>(group.groups),
    };
  }

  // Mirrors CustomGroupWrapper.getItems but skips its ACL block, which filters as the group author
  // and skips shared groups; getMembers applies the caller filter instead.
  private async resolveMembersLive(group: CustomGroup): Promise<Item[]> {
    let items: Item[] = [];

    for (const rule of group.groups ?? []) {
      const ruleItems = await ItemGroupWrapper.getItemsByData(
        ItemGroupWrapper.transformItemGroupEntity(rule),
        group.subsystem,
        group.hw_type,
        group.class,
        { hw_type: true, subsystem: true },
      );
      items = items.concat(ruleItems);
    }

    const seen = new Set<string>();
    return items.filter((item) => {
      if (seen.has(item.item_id)) {
        return false;
      }
      seen.add(item.item_id);
      return true;
    });
  }
}
