import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RuleType } from '@xormon/common/aclResponse.dto';
import { ITEM_STATUS, RULE_TYPE, ACCESS_RATING } from '@xormon/common/constants/aclResponse.constants';
import { ItemStatus } from '@xormon/common/aclResponse.dto';
import { MenuFolder, MenuItem, MenuLink } from '@xormon/common/menuResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ACL } from '@xormon/entity/acl.entity';
import { Class } from '@xormon/entity/class.entity';
import { HwType } from '@xormon/entity/hwType.entity';
import { Group } from '@xormon/entity/group.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { Architecture } from '@xormon/service/architecture/Architecture';
import { StorageGroup } from '@xormon/entity/storageGroup.entity';
import { GroupFolder } from '@xormon/entity/groupFolder.entity';
import { AdminGroup } from '@xormon/entity/adminGroup.entity';
import { User } from '@xormon/service/users/User';
import { Request } from 'express';
import { Like, Any, IsNull } from 'typeorm';

@Module({
  imports: [TypeOrmModule.forFeature([ItemRelation])],
})
export class ACLCheck {
  private static maxLevel = 4;

  public static enabledSubsystems = {
    'nutanix': ['cluster', 'vm'],
    'oraclevm': ['manager', 'server_pool', 'vm'],
    'ovirt': ['datacenter', 'cluster', 'vm', 'vm_nic', 'disk', 'storage_domain'],
    'power': ['server', 'vm', 'group'],
    'mainframe': ['cpc', 'lpar'],
    'proxmox': ['cluster', 'vm'],
    'vmware': ['vcenter', 'cluster', 'vm', 'vm_folder', 'datastore_vm', 'datacenter', 'clusters'], // perhaps isolate datastore_vm only for timeserie (?)
    'linux': ['server', 'group'],

    'docker': ['host'],
    'kubernetes': ['cluster', 'namespace'],
    'openshift': ['cluster', 'project'],

    'isilon': ['device', 'pool'],
    'storeonce': ['device', 'pool'],
    'datadomain': ['device', 'pool'],
    'rubrik': ['device', 'pool'],
    'cohesity': ['device', 'pool'],
    'ibmcoss': ['device', 'pool'],

    'eseries': ['device', 'volume'],
    'vmax': ['device', 'volume'],
    'swiz': ['device', 'volume'],
    'xiv': ['device', 'volume'],
    '3par': ['device', 'volume'],
    'oraclezfs': ['device', 'volume'],
    'compellent': ['device', 'volume'],
    'dothill': ['device', 'volume'],
    'infortrend': ['device', 'volume'],
    'nimble': ['device', 'volume'],
    'pure': ['device', 'volume'],
    'qnap': ['device', 'volume'],
    'powerflex': ['device', 'volume'],
    'vspg': ['device', 'volume'],
    'netapp': ['device', 'volume'],
    'infinibox': ['device', 'volume'],
    'oceanstor': ['device', 'volume'],
    'powerstore': ['device', 'volume'],

    'hcp': ['device', 'namespace'],

    'ddnintelliflash': ['device'],
    'ecs': ['device'],
    'storagegrid': ['device'],

    'oracledb': ['odbfolder', 'instance'],
    'postgres': ['dbfolders', 'db'],
    'sqlserver': ['sqlsfolder', 'db'],
    'db2': ['dbfolder'],

    'lancisco': ['device', 'group'],
    'lanothers': ['device', 'group'],
    'firewallcisco': ['device'],
    'fortigate': ['device', 'group'],
  }

  /**
   * Gets HW types for which the passed groups are device managers.
   */
  static async getManagedHwTypes(groupIds: number[]) {
    const rulesRepository = getDataSource().getRepository(AdminGroup);
    const classRules = await rulesRepository.find({ relations: { group: true }, where: { group: { group_id: Any(groupIds) }, type: RULE_TYPE.CLASS } });
    const classes = new Set(classRules.map(rule => rule.value));
    const hwTypesFromClasses = await getDataSource().getRepository(HwType).find({
      where: {
        class: Any([...classes]),
      },
    });
    const hwTypeRules = await rulesRepository.find({ relations: { group: true }, where: { group: { group_id: Any(groupIds) }, type: RULE_TYPE.HWTYPE } });
    const hwTypes = new Set([...hwTypesFromClasses.map(x => x.hw_type), ...hwTypeRules.map(rule => rule.value)]);
    return hwTypes;
  }

  /**
   * Returns items filtered by managed HW types of the passed groups.
   */
  static async filterHostcfg(groupIds: number[], items: any[]) {
    if (groupIds.includes(1)) {
      return items;
    }
    const hwTypes = await ACLCheck.getManagedHwTypes(groupIds);
    return items.filter(item => hwTypes.has(item.hw_type));
  }

  /**
   * Returns items with access status (default granted or partial) for passed groups. Supports recursive children.
   */
  static async filter(groupIds: number[], items: any[], ratings?: ItemStatus[]) {
    if (ratings === undefined) {
      ratings = ACCESS_RATING.relaxed;
    }

    const flatten = (entries) => {
      const _flatten = (entry, path, nodes) => {
        nodes.push({path, entry});
        for (const index in entry.children ?? []) {
          const child = entry.children[index];
          _flatten(child, [...path, index], nodes);
        }
        if (entry.children !== undefined) {
          // remove children; reconstruct later when returning
          entry.children = [];
        }
      };

      const nodes = [];
      for (const index in entries) {
        const entry = entries[index];
        _flatten(entry, [index], nodes);
      }
      return nodes;
    };

    const flattened = flatten(items);
    const entries = flattened.map(({path, entry}, i) => ({...entry, path, inner_acl_rating_id: i}));
    const rated = await ACLCheck.rate(groupIds, entries);

    // TS2739 - have to declare all of them
    const idSets: Record<ItemStatus, Set<number>> = {
      [ITEM_STATUS.granted]: null,
      [ITEM_STATUS.partial]: null,
      [ITEM_STATUS.denied]: null,
      [ITEM_STATUS.inherited]: null,
    };
    for (const rating in rated) {
      idSets[rating] = new Set<number>(rated[rating].map(entry => entry.inner_acl_rating_id));
    }

    const ret = [];
    for (const entry of entries) {
      const { path, inner_acl_rating_id } = entry;
      if (ratings.every(rating => !idSets[rating].has(inner_acl_rating_id))) {
        continue;
      }
      let current = ret;
      const last = path.length - 1;
      for (const [ai, pi] of path.entries()) {
        if (ai < last) {
          if (current[pi] === undefined) {
            current[pi] = {
              children: [],
            };
          }
          current = current[pi].children;
          continue;
        }

        delete entry.path;
        delete entry.inner_acl_rating_id;

        /* ai === last */
        if (current[pi] === undefined) {
          current[pi] = entry;
          continue;
        }

        current[pi] = {
          ...current[pi],
          ...entry,
        };
      }
    }
    const clean = (entries) => {
      for (const entry of entries) {
        if (entry?.children !== undefined) {
          entry.children = clean(entry.children);
        }
      }
      return entries.filter(x => x !== undefined);
    };
    const cleaned = clean(ret);
    return cleaned;
  }

  /**
   * General-use method for rating items or even just classes, hw_types or subsystems.
   *
   * @param groupIds ACL group ids
   * @param entries array of item_id strings or objects with hw_type, subsystem and/or item_id
   *
   * @return items by rating (granted, partial, denied)
   */
  static async rate(groupIds: number[], entries: any[]): Promise<Record<ItemStatus, any[]>> {
    const ret: Record<ItemStatus, any[]> = {
      [ITEM_STATUS.granted]: [],
      [ITEM_STATUS.partial]: [],
      [ITEM_STATUS.denied]: [],
      [ITEM_STATUS.inherited]: [], // unused, but has to be there because TS2741
    };

    /* no null and undefined */
    entries = entries.filter(x => x ?? false);

    /* edge-case: no entries */
    if (entries.length < 1) {
      // console.dir({entries, ret}, {depth: 3});
      return ret;
    }

    /* admins get everything */
    if (ACLCheck.isEverythingGranted(groupIds)) {
      ret[ITEM_STATUS.granted] = entries;
      // console.dir({entries, ret}, {depth: 3});
      return ret;
    }

    /* helpers */
    const union = <T,>(a: Iterable<T>, b: Iterable<T>): Set<T> => {
      return new Set<T>([...a, ...b]);
    };
    const extract = (rules, ruletype, property) => new Set<string>(rules.filter((rule) => (ruletype === null) || (rule.type === ruletype)).map(rule => rule[property]));
    const normalizeRet = (ret) => {
      /* use in case of fully loaded ObjectItems */
      if (typeof entries[0] === "string") {
        for (const status in ret) {
          ret[status] = ret[status].map(entry => entry.item_id);
        }
      }
      // console.dir({entries, ret}, {depth: 3});
      return ret;
    };

    /* build rule lookups */
    const rules = await ACLCheck.getRules(groupIds);
    const explicitClasses = extract(rules, RULE_TYPE.CLASS, "_classId");
    const explicitHwTypes = extract(rules, RULE_TYPE.HWTYPE, "hwTypeId");
    const explicitObjectItems = extract(rules, RULE_TYPE.ID, "objectItemId");
    const explicitObjectItemHwTypes = extract(rules, RULE_TYPE.ID, "hwTypeId");
    const subsystemRules = rules.filter((rule) => (rule.type === RULE_TYPE.SUBSYS));
    const subsystemPartitionedRules = subsystemRules.reduce(
      (acc, rule) => {
        if (rule.objectItemId ?? false) {
          acc.underParent.push(rule);
        } else {
          acc.unlimited.push(rule);
        }
        return acc;
      },
      {
        unlimited: [],
        underParent: [],
      }
    );
    const explicitSubsystems = new Set<string>(subsystemPartitionedRules.unlimited.map(rule => `${rule.hwTypeId}:${rule.subsystemId}`));
    const explicitSubsystemHwTypes = extract(subsystemRules, null, "hwTypeId");
    const explicitSubsystemObjectItems = extract(subsystemPartitionedRules.underParent, null, "objectItemId");
    const explicitSubsystemObjectItemsToSubsystems = subsystemPartitionedRules.underParent.reduce(
      (acc, rule) => {
        if (acc[rule.objectItemId] === undefined) {
          acc[rule.objectItemId] = new Set<string>();
        }
        acc[rule.objectItemId].add(rule.subsystemId);
        return acc;
      },
      {}
    );

    const implicitHwTypes = new Set<string>((await getDataSource().getRepository(HwType).find({
      where: {
        class: Any([...explicitClasses]),
      },
    })).map((x) => x.hw_type));
    // const grantedHwTypes = explicitHwTypes.union(implicitHwTypes); // needs higher EcmaScript
    const grantedHwTypes = union(explicitHwTypes, implicitHwTypes);
    const potentialHwTypes = union(explicitObjectItemHwTypes, explicitSubsystemHwTypes);

    const potentialClasses = new Set<string>((await getDataSource().getRepository(HwType).find({
      where: {
        hw_type: Any([...grantedHwTypes, ...potentialHwTypes]),
      },
    })).map((x) => x.class));

    /* add partial hwtypes for standalone LPARs etc. */
    if (explicitObjectItems.size > 0) {
      const objectItemsRepository = getDataSource().getRepository(ObjectItem);
      const ois = await objectItemsRepository.findBy({ item_id: Any([...explicitObjectItems]) });
      // TODO check if aliases can break this
      const labels = new Set(ois.map((item) => item.label));
      const oisWithLabels = await objectItemsRepository.findBy({ label: Any([...labels])});
      const hwTypes = new Set(oisWithLabels.map((item) => item.hw_type));
      hwTypes.forEach(hwType => potentialHwTypes.add(hwType));
    }

    const items = [];
    const potentialItems = [];

    /* preparing entries */
    if (typeof entries[0] === "string") {
      /* get ObjectItem data for strings (item_ids) */
      const objectItemsRepository = getDataSource().getRepository(ObjectItem);
      items.push(...(await objectItemsRepository.findBy({ item_id: Any(entries) })));
    } else {
      items.push(...entries);
    }

    // console.dir({rules, explicitClasses, explicitHwTypes, explicitObjectItems, explicitObjectItemHwTypes, subsystemRules, subsystemPartitionedRules, explicitSubsystems, explicitSubsystemHwTypes, explicitSubsystemObjectItems, explicitSubsystemObjectItemsToSubsystems, implicitHwTypes, grantedHwTypes, potentialHwTypes, items});

    /* rating entries directly */
    for (const item of items) {
      const _class = item?.class;
      const hw_type = item?.hw_type;
      const subsystem = item?.subsystem;
      const item_id = item?.item_id;

      /* match hw_type from explicit hw_type and class rules */
      if (hw_type && grantedHwTypes.has(hw_type)) {
        ret[ITEM_STATUS.granted].push(item);
        continue;
      }

      /* match direct item */
      if (item_id && explicitObjectItems.has(item_id)) {
        ret[ITEM_STATUS.granted].push(item);
        continue;
      }

      // /* match direct item from subsystem rule */
      // if (explicitSubsystemObjectItems.has(item_id)) {
      //   ret[ITEM_STATUS.granted].push(item);
      //   continue;
      // }

      /* match direct subsystem */
      if (subsystem && explicitSubsystems.has(`${hw_type}:${subsystem}`)) {
        ret[ITEM_STATUS.granted].push(item);
        continue;
      }

      /* not enough info, but possible hw_type; save for later */
      if (hw_type && potentialHwTypes.has(hw_type)) {
        potentialItems.push(item);
        continue;
      }

      /* match direct class with lowest priority */
      if (_class && explicitClasses.has(_class)) {
        ret[ITEM_STATUS.granted].push(item);
        continue;
      }

      /* match potential class with lowest priority */
      if (_class && potentialClasses.has(_class)) {
        ret[ITEM_STATUS.partial].push(item);
        continue;
      }

      /* no match => denied */
      ret[ITEM_STATUS.denied].push(item);
    }

    /* check if additional work needs to be done */
    if (potentialItems.length < 1) {
      return normalizeRet(ret);
    }

    /* not doing items */
    if ((typeof entries[0] !== "string") && !entries[0].item_id) {
      // TODO verify if this is correct logic
      ret[ITEM_STATUS.partial].push(...potentialItems);
      // console.dir({entries, ret}, {depth: 3});
      return ret;
    }

    /* get parents and children of potential ObjectItems */
    const objectItemsRepository = getDataSource().getRepository(ObjectItem);
    const expandedItems = await objectItemsRepository.find({
      where: {
        item_id: Any(potentialItems.map(i => i.item_id))
      },
      relations: {
        children: {
          _child: true,
        },
        parents: {
          _parent: true,
        },
      },
    });

    /* rate potential entries */
    for (const item of expandedItems) {
      const item_id = item?.item_id;
      const hw_type = item?.hw_type;
      const subsystem = item?.subsystem;

      const children = item.children.map((child) => child._child).filter((x) => x !== null);
      const parents = item.parents.map((parent) => parent._parent).filter((x) => x !== null);

      // if item is child of an item with matching subsystem => granted
      if (parents.some((parent) => explicitSubsystems.has(`${parent.hw_type}:${parent.subsystem}`))) {
        ret[ITEM_STATUS.granted].push(item);
        continue;
      }

      // if item is child of explicitly allowed objectItem => granted
      if (parents.some((parent) => explicitObjectItems.has(parent.item_id))) {
        ret[ITEM_STATUS.granted].push(item);
        continue;
      }

      // if item is child of explicitly allowed subsystem objectItem => granted
      if (parents.some((parent) => explicitSubsystemObjectItemsToSubsystems[parent.item_id]?.has(subsystem))) {
        ret[ITEM_STATUS.granted].push(item);
        continue;
      }

      // if item is parent of an item with matching subsystem => partial
      if (children.some((child) => explicitSubsystems.has(`${child.hw_type}:${child.subsystem}`))) {
        ret[ITEM_STATUS.partial].push(item);
        continue;
      }

      // if item is parent of explicitly allowed objectItem => partial
      if (children.some((child) => explicitObjectItems.has(child.item_id))) {
        ret[ITEM_STATUS.partial].push(item);
        continue;
      }

      // if item is parent of explicitly allowed subsystem objectItem => partial
      if (children.some((child) => explicitSubsystemObjectItems.has(child.item_id))) {
        ret[ITEM_STATUS.partial].push(item);
        continue;
      }

      ret[ITEM_STATUS.denied].push(item);
    }

    return normalizeRet(ret);
  }

  /**
   * Gives ItemStatus rating for items for passed groups.
   */
  static async rateItems(groupIds: number[], itemIds: string[]): Promise<Record<string, ItemStatus>> {
    const ratings = await ACLCheck.rate(groupIds, itemIds);
    const ret: Record<string, ItemStatus> = {};

    for (const rating in ratings) {
      for (const item_id of ratings[rating]) {
        ret[item_id] = rating as ItemStatus;
      }
    }

    return ret;
  }

  /**
   * Filters itemIds for passed groups based on allowed ratings.
   */
  static async filterItemIdsByRating(groupIds: number[], itemIds: string[], allowedRatings: ItemStatus[]): Promise<string[]> {
    const rating = await ACLCheck.rateItems(groupIds, itemIds);
    return itemIds.filter((item_id) => allowedRatings.includes(rating[item_id]));
  }

  static async filterSearchSubsystems(groupIds, items) {
    const collect = (array, param) => array.filter((x) => x[param] !== undefined).map((x) => x[param]);
    const rules = await ACLCheck.getRules(groupIds);
    const allowedHwTypes = collect(rules, "hwTypeId");
    const allowedClasses = collect(rules, "_classId");
    const additionalClasses = (await getDataSource().getRepository(HwType).find({
      where: {
        hw_type: Any(allowedHwTypes),
      },
    })).map((x) => x.class);
    const classes = new Set<string>([...allowedClasses, ...additionalClasses]);
    const hwTypes = new Set<string>(allowedHwTypes);
    return items.filter(
      (x) => ((x.hwType && hwTypes.has(x.hwType))
        || (x.class && classes.has(x.class)))
    );
  }

  static async getUserGroupsFromRequest(request: Request): Promise<any> {
    const user = await User.getUserByRequest(request, true);
    return user.groups.map((group) => group.group_id);
  }

  static async getItemsChildren(itemIds: string[]): Promise<{ [item_id: string]: string[] }> {
    const itemsWithChildren: { [item_id: string]: string[] } = {};

    const items = await getDataSource().getRepository(ObjectItem).find({
      where: {
        item_id: Any(itemIds)
      },
      relations: {
        children: true
      }
    });

    for (const item of items) {
      itemsWithChildren[item.item_id] = item.children.map(relation => relation.child);
    }

    return itemsWithChildren;
  }

  static async getItemWithParents(item_id: string) {
    return await getDataSource().getRepository(ObjectItem).findOne({
      where: {
        item_id: item_id
      },
      relations: {
        parents: {
          _parent: true
        }
      },
      order: {
        label: 'ASC'
      }
    });
  }

  static async filterItemsByEnabledSubsys(itemIds: string[]) {
    const objectItemsRepository = getDataSource().getRepository(ObjectItem);
    const items = await objectItemsRepository.findBy({ item_id: Any(itemIds) });

    let filteredIds = [];
    for (let item of items) {
      if (this.enabledSubsystems[item.hw_type]) {
        if (this.enabledSubsystems[item.hw_type].includes(item.subsystem)) {
          filteredIds.push(item.item_id);
        }
      }
      else {
        filteredIds.push(item.item_id);
      }
    }

    return filteredIds;
  }

  static isEverythingGranted(groupIds: number[]) {
    return groupIds.includes(1);
  }

  static async isAnySubsysItemGranted(request: Request, subsys: string, hwType: string) {
    const groupIds = await this.getUserGroupsFromRequest(request);

    const ratings = await ACLCheck.rate(groupIds, [{subsystem: subsys, hw_type: hwType}]);

    for (const rating in ratings) {
      if (ratings[rating].length > 0) {
        return rating as ItemStatus;
      }
    }

    return ITEM_STATUS.denied;
  }
  static async filterObjectItemsWithRequest(request: Request, items: ObjectItem[], hwType?: string, subsys?: string) {
    const groupIds = await this.getUserGroupsFromRequest(request);
    const ids = new Set(await ACLCheck.filterItems(groupIds, items.map((item) => item.item_id), hwType, subsys));
    const filteredItems = items.filter(item => ids.has(item.item_id));
    return filteredItems;
  }

  static async filterObjectItemsWithGroups(groupIds: number[], items: ObjectItem[], hwType?: string, subsys?: string) {
    const ids = new Set(await ACLCheck.filterItems(groupIds, items.map((item) => item.item_id), hwType, subsys));
    const filteredItems = items.filter(item => ids.has(item.item_id));
    return filteredItems;
  }

  static async filterItemsWithRequest(request: Request, itemIds: string[], hwType?: string, subsys?: string) {
    const groupIds = await this.getUserGroupsFromRequest(request);
    return await this.filterItems(groupIds, itemIds, hwType, subsys);
  }

  static async filterItems(groupIds: number[], itemIds: string[], hwType?: string, subsys?: string) {
    return await ACLCheck.filterItemIdsByRating(groupIds, itemIds, ACCESS_RATING.strict);
  }

  static async getItemClassification(itemId: string) {
    const item = await getDataSource().getRepository(ObjectItem).findOne({
      relations: {
        hw_type_entity: true
      },
      where: {
        item_id: itemId
      }
    });

    if (!item) {
      return null;
    }

    return {
      class: item.hw_type_entity.class,
      hwType: item.hw_type,
      subsystem: item.subsystem,
      itemId: itemId
    };
  }

  static async parseLinkUrl(url: string) {
    const path = url.replace(MenuLink.API_URL_PAGE, '');
    const tmpPath = path.split('/');
    const hwType = tmpPath[0];
    let _class;
    if (hwType === 'san' || hwType === 'lan') {
      _class = hwType;
    }
    else {
      const classEntry = await Architecture.getHwType(hwType);
      _class = classEntry.class.toString();
    }
    const subsystem = (tmpPath.length > 1) ? tmpPath[1] : null;
    const tmpUrl = new URL('https://do.not.care' + url);
    const itemId = tmpUrl.searchParams.get('id');
    const hwTypeParam = tmpUrl.searchParams.get('hw_type')

    return {
      class: _class,
      hwType: hwType,
      subsystem: subsystem,
      itemId: itemId
    };
  }



  static async getClassStatus(groupIds: number[], _class: string, strict: boolean = true) {
    if (this.isEverythingGranted(groupIds)) {
      return ITEM_STATUS.granted;
    }

    const aclRepository = getDataSource().getRepository(ACL);
    const rule = await aclRepository.find({
      relations: { group: true },
      where: {
        group: { group_id: Any(groupIds) },
        type: RULE_TYPE.CLASS,
        _classId: _class
      }
    });
    if (rule && rule.length > 0) {
      return ITEM_STATUS.granted;
    }

    if (!strict) {
      const hwTypes = (await Architecture.getHwTypes(false, _class)).map(hwType => hwType.hw_type);
      const rule = await aclRepository.find({
        relations: { group: true },
        where: {
          group: { group_id: Any(groupIds) },
          hwTypeId: Any(hwTypes)
        }
      });
      if (rule && rule.length > 0) {
        return ITEM_STATUS.partial;
      }
    }

    return ITEM_STATUS.denied;
  }

  static async getHwTypeStatus(groupIds: number[], hwType: string, strict: boolean = true) {
    const ratings = await ACLCheck.rate(groupIds, [{hw_type: hwType}]);

    if (ratings[ITEM_STATUS.granted].length > 0) {
      return ITEM_STATUS.granted;
    }

    if (!strict && (ratings[ITEM_STATUS.partial].length > 0)) {
      return ITEM_STATUS.partial;
    }

    return ITEM_STATUS.denied;
  }

  static async getSubsysStatus(groupIds: number[], hwType: string, subsys: string, parentIds?: string[], strict?: boolean) {
    if (this.isEverythingGranted(groupIds)) {
      return ITEM_STATUS.granted;
    }

    const hwTypeStatus = await this.getHwTypeStatus(groupIds, hwType, true);
    if (hwTypeStatus === ITEM_STATUS.granted) {
      return ITEM_STATUS.granted;
    }

    const aclRepository = getDataSource().getRepository(ACL);
    const rule = await aclRepository.find({
      relations: { group: true },
      where: {
        group: { group_id: Any(groupIds) },
        type: RULE_TYPE.SUBSYS,
        hwTypeId: hwType,
        subsystemId: subsys,
      }
    });
    if (rule && rule.length > 0) {
      for (let r of rule) {
        if (r.objectItemId) {
          if (parentIds && parentIds.length > 0) {
            const match = parentIds.includes(r.objectItemId);
            if (match) {
              return ITEM_STATUS.granted;
            }
          }
        }
        else if (!parentIds || parentIds.length == 0) {
          return ITEM_STATUS.granted;
        }
      }
    }

    if (parentIds && parentIds.length > 0) {
      for (let parentId of parentIds) {
        const rule = await aclRepository.find({
          relations: { group: true },
          where: {
            group: { group_id: Any(groupIds) },
            type: RULE_TYPE.ID,
            hwTypeId: hwType,
            objectItemId: parentId
          }
        });
        if (rule && rule.length > 0) {
          return ITEM_STATUS.granted;
        }

        const parentItem = await this.getItemClassification(parentId);
        if (parentItem) {
          if (this.enabledSubsystems[hwType] && !this.enabledSubsystems[hwType].includes(parentItem.subsystem)) {
            // TODO optimization: check only selected subsystems
            continue;
          }
          const itemStatus = await this.getItemStatus(groupIds, parentId, false);
          if (itemStatus === ITEM_STATUS.granted) { // TODO ???
            return ITEM_STATUS.granted;
          }
          if (parentItem.subsystem === subsys) {
            if (itemStatus !== ITEM_STATUS.partial) {
              return itemStatus;
            }
          }

          const partParentIds = parentIds.filter((id) => { return id !== parentId });
          const subsysStatus = await this.getSubsysStatus(groupIds, hwType, parentItem.subsystem, partParentIds, true);
          if (subsysStatus === ITEM_STATUS.granted) {
            return ITEM_STATUS.granted;
          }
        }
      }
    }

    if (!strict) {
      if (this.enabledSubsystems[hwType] && !this.enabledSubsystems[hwType].includes(subsys)) {
        // TODO optimization: check only selected subsystems
        return ITEM_STATUS.denied;
      }
      const rule = await aclRepository.find({ relations: { group: true }, where: { group: { group_id: Any(groupIds) }, hwTypeId: hwType } });
      if (rule && rule.length > 0) {
        for (let r of rule) {
          let childId;
          let childSubsys;
          if (r.type as RuleType === RULE_TYPE.ID) {
            childId = r.objectItemId;
          }
          else if (r.type as RuleType === RULE_TYPE.SUBSYS) {
            childSubsys = r.subsystemId;
            if (r.objectItemId) {
              childId = r.objectItemId;
            }
            else {
              /* workaround for IBM Power */
              if ((hwType == 'power') && (r.subsystemId == 'vm')) {
                return ITEM_STATUS.partial;
              }
              if ((hwType == 'mainframe') && (r.subsystemId == 'lpar')) {
                return ITEM_STATUS.partial;
              }
            }
          }
          else {
            continue;
          }

          if (childId) {
            if (!parentIds || parentIds.length == 0) {
              const childItem = await this.getItemClassification(childId);
              if (childItem.subsystem === subsys) {
                return ITEM_STATUS.partial;
              }
            }
            if (childSubsys && parentIds && parentIds.length == 1) {
              if (childId === parentIds[0]) {
                if (this.enabledSubsystems[hwType] && this.enabledSubsystems[hwType].includes(childSubsys)) {
                  return ITEM_STATUS.partial;
                }
              }
            }

            const childWithParents = await this.getItemWithParents(childId);
            if (childWithParents && childWithParents.parents.length > 0) {
              const childsParentIds = childWithParents.parents.map(item => item.parent);

              if (parentIds && parentIds.length > 0) {
                for (let parentId of parentIds) {
                  if (childsParentIds.includes(parentId)) {
                    return ITEM_STATUS.partial;
                  }
                }
              }
            }
          }
        }
      }
    }

    return ITEM_STATUS.denied;
  }

  static async getItemStatus(groupIds: number[], itemId: string, strict?: boolean, processed?: Set<string>) {
    const ratings = await ACLCheck.rateItems(groupIds, [itemId]);
    return ratings[itemId];
  }

  static async getRules(groupIds: number[]) {
    const aclRepository = getDataSource().getRepository(ACL);
    const rules = await aclRepository.find({ relations: { group: true }, where: { group: { group_id: Any(groupIds) } } });

    return (rules && rules.length > 0) ? rules : [];
  }

  static async getObjectItems(itemIds: string[]) {
    const objectItemsRepository = getDataSource().getRepository(ObjectItem);
    const objectItems = await objectItemsRepository.find({
      relations: {
        hw_type_entity: true,
        parents: { _parent: true }
      },
      where: { item_id: Any(itemIds) },
      withDeleted: false,
    });

    const ret = (objectItems && objectItems.length > 0) ? objectItems : [];

    return ret;
  }

  static async filterClasses(groupIds: number[], classes: string[], strict: boolean = true) {
    if (this.isEverythingGranted(groupIds)) {
      return classes;
    }

    let filteredClasses = [];
    const aclRepository = getDataSource().getRepository(ACL);

    const rule = await aclRepository.find({
      relations: { group: true },
      where: {
        group: { group_id: Any(groupIds) },
        type: RULE_TYPE.CLASS
      }
    });
    if (rule && rule.length > 0) {
      for (let r of rule) {
        const rClass = r._classId;
        filteredClasses.push(rClass);
        const classIndex = classes.indexOf(rClass);
        if (classIndex !== -1) {
          classes.splice(classIndex, 1);
        }
      }
    }

    if (!strict) {
      const classesArch = await Architecture.getClasses(true);
      for (let cClass of classesArch) {
        if (classes.includes(cClass.class)) {
          const classHwTypes = cClass.hw_types.map((item) => item.hw_type);
          const rule = await aclRepository.find({
            relations: { group: true },
            where: {
              group: { group_id: Any(groupIds) },
              hwTypeId: Any(classHwTypes)
            }
          });
          if (rule && rule.length > 0) {
            filteredClasses.push(cClass.class);
            const classIndex = classes.indexOf(cClass.class);
            if (classIndex !== -1) {
              classes.splice(classIndex, 1);
            }
          }
        }
      }
    }

    return filteredClasses;
  }

  static async filterHwTypes(groupIds: number[], hwTypes: string[], strict: boolean = true) {
    const ratings = await ACLCheck.rate(groupIds, hwTypes.map(hwType => ({ hw_type: hwType })));

    const allowed = new Set<string>();

    [
      ...ratings[ITEM_STATUS.granted],
      ...(strict ? [] : ratings[ITEM_STATUS.partial])
    ].forEach(
      (entry) => allowed.add(entry.hw_type)
    );

    return hwTypes.filter(hwType => allowed.has(hwType));
  }

  static hashSubsystem(subsystem: {hw_type: string, subsystem: string}) {
    return `${subsystem.hw_type}:${subsystem.subsystem}`;
  }

  static async filterSubsystems(groupIds: number[], subsystems: {hw_type: string, subsystem: string}[], strict: boolean = true) {
    const subIndex = new Set<string>();

    const aclRepository = getDataSource().getRepository(ACL);

    const subsysRules = await aclRepository.find({
      relations: { group: true },
      where: {
        group: { group_id: Any(groupIds) },
        type: RULE_TYPE.SUBSYS,
      }
    });
    for (const {hwTypeId, subsystemId} of subsysRules) {
      subIndex.add(ACLCheck.hashSubsystem({hw_type: hwTypeId, subsystem: subsystemId}));
    }

    const rules = await aclRepository.find({
      relations: { group: true },
      where: {
        group: { group_id: Any(groupIds) },
        type: RULE_TYPE.ID,
      }
    });
    const itemIds = rules.map((r) => r.objectItemId);
    // const subs = await getDataSource().getRepository(ObjectItem)
    //   .createQueryBuilder("item")
    //   .select(['hw_type', 'subsystem'])
    //   .distinct(true)
    //   .where('item.item_id = ANY (:itemIds)', {itemIds})
    //   .getMany();
    const subs = await getDataSource().getRepository(ObjectItem).find({
      select: ["hw_type", "subsystem"],
      where: {
        item_id: Any(itemIds),
      },
      // distinct: true,
    });
    for (const { hw_type, subsystem } of subs) {
      subIndex.add(ACLCheck.hashSubsystem({hw_type, subsystem}));
    }
    const ret = subsystems.filter(({hw_type, subsystem}) => subIndex.has(ACLCheck.hashSubsystem({hw_type, subsystem})));
    return ret;
  }

  /* explicitly allowed object items */
  static async filterItemsById(groupIds: number[], itemIds: string[]) {
    let filteredIds = [];

    const aclRepository = getDataSource().getRepository(ACL);
    const rules = await aclRepository.find({ relations: { group: true }, where: { group: { group_id: Any(groupIds) }, type: RULE_TYPE.ID, objectItemId: Any(itemIds) } });
    if (rules && rules.length > 0) {
      filteredIds = rules.map((rule) => rule.objectItemId);
    }

    return filteredIds;
  }

  /* object items explicitly allowed by subsystem; for IBM Power where the admin can allow entire server/vm subsystems */
  static async filterItemsBySubsys(groupIds: number[], itemIds: string[]) {
    let filteredIds = [];

    let objectItems = await this.getObjectItems(itemIds);
    let hwTypes = objectItems.map(item => item.hw_type);
    let subsystems = objectItems.map(item => item.subsystem);
    const aclRepository = getDataSource().getRepository(ACL);
    const rules = await aclRepository.find({ relations: { group: true }, where: { group: { group_id: Any(groupIds) }, type: RULE_TYPE.SUBSYS, hwTypeId: Any(hwTypes), subsystemId: Any(subsystems), objectItemId: IsNull() } });
    if (rules && rules.length > 0) {
      for (let rule of rules) {
        objectItems.slice(0).forEach((item, index) => {
          if ((item.hw_type == rule.hwTypeId) && (item.subsystem == rule.subsystemId)) {
            filteredIds.push(item.item_id);
            objectItems.splice(index, 1);
          }
        });
      }
    }

    return filteredIds;
  }

  static async filterItemsByRulesTopDown(groupIds: number[], itemIds: string[], strict: boolean = true) {
    const ratings = await ACLCheck.rateItems(groupIds, itemIds);
    return itemIds.filter((i) => (strict ? ACCESS_RATING.strict : ACCESS_RATING.relaxed).includes(ratings[i]));
  }

  static async parseFolderUrl(url: string) {
    let hwType;
    let _class;
    let subsystem;
    let itemId;

    let path = url.replace(MenuItem.API_URL_GEN, '');
    if (path) {
      const basePath = path.split('?');
      const tmpPath = basePath[0].split('/');
      if (tmpPath.length > 0) {
        if (tmpPath[0] === 'hw_type') {
          hwType = tmpPath[1];
          const classEntry = await Architecture.getHwType(hwType);
          if (classEntry) {
          _class = classEntry.class.toString();
         } else if (['tape'].includes(hwType)) {
           // Class-level menu paths (e.g. tape universal groups use hw_type/tape/group).
           _class = hwType;
           hwType = undefined;
         }
        }
        else if (tmpPath[0] === 'class') {
          _class = tmpPath[1];
        }
        else if (tmpPath[0] === 'sgroup') {
          _class = 'storage';
        }
      }
      if (tmpPath.length > 2) {
        subsystem = tmpPath[2];
        if (subsystem.includes('-items')) {
          subsystem = subsystem.replace(/-items/g, '');
        }
      }
      const tmpUrl = new URL('https://do.not.care' + url);
      const tmpIds = tmpUrl.searchParams.get('ids');
      let ids = tmpIds ? tmpIds.split(',') : [];
      if (ids.length > 0) {
        itemId = ids[0];
        // additional split, because groups use ':::' as separator
        const tmpIds = itemId.split(':::');
        itemId = tmpIds[0];
      }
    }

    return {
      hwType: hwType,
      class: _class,
      subsystem: subsystem,
      itemId: itemId
    }
  }

  static async filterMenuFolder(groupIds: number[], menuItems: MenuItem[], path: string, strict: boolean = false) {
    let filteredItems = [];

    if (this.isEverythingGranted(groupIds)) {
      return menuItems;
    }
    if (menuItems.length < 1) {
      return filteredItems;
    }

    let folderStatus = await this.getMenuFolderStatus(groupIds, undefined, path, false);
    if (folderStatus === ITEM_STATUS.granted) {
      return menuItems;
    }
    else if (folderStatus === ITEM_STATUS.denied) {
      return filteredItems;
    }


    return filteredItems;
  }


  static async filterMenuItems(groupIds: number[], menuItems: MenuItem[], url?: string, strict: boolean = false) {
    let filteredItems = [];

    if (this.isEverythingGranted(groupIds)) {
      return menuItems;
    }
    if (menuItems.length < 1) {
      return filteredItems;
    }

    if (url) {
      let folderStatus = await this.getMenuFolderStatus(groupIds, undefined, url, false);
      if (folderStatus === ITEM_STATUS.granted) {
        return menuItems;
      }
      else if (folderStatus === ITEM_STATUS.denied) {
        return filteredItems;
      }
    }

    // standalone LPAR hack
    const allowedUrls = new Set<string>()
    for (const item of menuItems) {
      if (item.hwType === "power" && item.subsystem === "agentstandalone" && item.itemId === "agentstandalone") {
        const tmpUrl = new URL('https://do.not.care' + item.url);
        const serverParams = (tmpUrl.searchParams.get('item_id') ?? tmpUrl.searchParams.get('ids'))[0];
        const idPrefix = "nohmc_" + serverParams;
        const rules = await getDataSource().getRepository(ACL).findOneBy({
          group: { group_id: Any(groupIds) },
          objectItemId: Like(idPrefix + "%"),
        });
        if (rules) {
          allowedUrls.add(item.url);
        }
      }
    }

    const itemIds = menuItems.map((item) => { if (item.itemId) { return item.itemId?.split("&group_id=")[0]; } });
    let filteredIds = await this.filterItemsByRulesTopDown(groupIds, itemIds);

    let filteredIdsPartial = [];
    if (!strict) {
      let itemsWithChildren = await this.getItemsChildren(itemIds);
      if (itemsWithChildren) {
        let allChildrenIds = [];
        for (let [itemId, childrenIds] of Object.entries(itemsWithChildren)) {
          if (!filteredIds.includes(itemId?.split("&group_id=")[0])) {
            allChildrenIds.push(...childrenIds);
          }
        }
        allChildrenIds = await this.filterItemsByEnabledSubsys(allChildrenIds);

        let filteredChildrenIds = await this.filterItemsById(groupIds, allChildrenIds);
        let filteredChildrenIdsBySubsys = await this.filterItemsBySubsys(groupIds, allChildrenIds);
        for (let [itemId, childrenIds] of Object.entries(itemsWithChildren)) {
          if (!filteredIds.includes(itemId?.split("&group_id=")[0])) {
            for (let childId of childrenIds) {
              if (filteredChildrenIds.includes(childId) || filteredChildrenIdsBySubsys.includes(childId)) {
                filteredIdsPartial.push(itemId);
                break;
              }
            }
          }
        }
      }
    }

    for (let item of menuItems) {
      // if ((item.isStorageGroup || item.isGroupFolder) && ((await this.getMenuItemStatus(groupIds, item, false)) !== ITEM_STATUS.denied)) {
      if ((item.isStorageGroup || item.isGroupFolder || item.itemId?.includes('divider'))) {
        filteredItems.push(item);
        continue;
      }
      if (allowedUrls.has(item.url)) {
        filteredItems.push(item);
        continue;
      }

      const foundAt = filteredItems.indexOf(item);

      const ruleId = await getDataSource().getRepository(ACL).find({
        relations: { group: true },
        where: {
          group: { group_id: Any(groupIds) },
          type: RULE_TYPE.ID,
          objectItemId: item.itemId,
        }
      });
      if ((ruleId.length < 1) && !item.isLeaf && item.hwType && item.subsystem) {
        if (this.enabledSubsystems[item.hwType]) {
          if (!this.enabledSubsystems[item.hwType].includes(item.subsystem)) {
            continue;
          }
        }
      }

      if (item.itemId) {
        if (foundAt === -1) {
          if (filteredIds.includes(item.itemId?.split("&group_id=")[0])) {
            filteredItems.push(item);
          }
          else if (filteredIdsPartial.includes(item.itemId?.split("&group_id=")[0])) {
            if (!item.isLeaf) {
              filteredItems.push(item);
            }
            else {
              if (item.pageType && item.pageType === 'heatmap') {
                filteredItems.push(item);
              }
            }
          }
          continue;
        }
      }
      else {
        if (item.isLeaf && item.pageType) {
          if (foundAt === -1) {
            filteredItems.push(item);
            continue;
          }
        }
      }

      const itemStatus = await this.getMenuItemStatus(groupIds, item, false);
      if (itemStatus === ITEM_STATUS.denied) {
        continue;
      }
      else if (itemStatus === ITEM_STATUS.granted) {
        if (foundAt === -1) {
          filteredItems.push(item);
        }
        continue;
      }
      else if (itemStatus === ITEM_STATUS.partial) {
        if (foundAt === -1) {
          filteredItems.push(item);
        }
        if (item.children && item.children.length > 0) {
          let filteredChildren = [];
          for (let childItem of item.children) {
            /* skip checking links, workaround for class-level totals (san&storage) */
            if (childItem.isLeaf && !childItem.itemId) {
              filteredChildren.push(childItem);
              continue;
            }

            const childItemStatus = await this.getMenuItemStatus(groupIds, childItem, false); // TODO optimize

            if (childItemStatus !== ITEM_STATUS.denied) {
              if (foundAt === -1) {
                filteredChildren.push(childItem);
              }
              else {
                if (filteredItems[foundAt].children.indexOf(childItem) !== -1) {
                  filteredItems[foundAt].children.push(childItem);
                }
              }
            }
          }
          if (filteredChildren.length > 0) {
            filteredItems[filteredItems.indexOf(item)].children = filteredChildren;
          }
        }
      }
    }

    return filteredItems;
  }

  static async getMenuFolderStatus(groupIds: number[], menuItem?: MenuItem, url?: string, strict: boolean = false) {
    let hwType;
    let _class;
    let subsystem;
    let itemId;

    if (menuItem && menuItem.url && menuItem.url.length > 0) {
      url = menuItem.url;
    }
    if (url && !menuItem?.isGroupFolder) {
      const currentFolder = await this.parseFolderUrl(url);
      hwType = currentFolder.hwType;
      _class = currentFolder.class;
      subsystem = currentFolder.subsystem;
      itemId = currentFolder.itemId;
    }
    else if (menuItem) {
      hwType = menuItem.hwType;
      _class = menuItem.class;
      subsystem = menuItem.subsystem;
      itemId = menuItem.itemId;
    }

    if (menuItem?.isGroupedGroupFolder) {
      return ITEM_STATUS.granted;
    }

    if (menuItem?.isGroupFolder) {
      return groupIds.includes((await getDataSource().getRepository(GroupFolder).findOneBy({ group_folder_id: itemId })).group_id)
        ? ITEM_STATUS.granted
        : ITEM_STATUS.denied;
    }

    let status;
    if (hwType) {
      if (subsystem) {
        if (itemId) {
          // TODO workaround, filter by subsystem name per hw_type (?)
          if (subsystem === 'vm' || subsystem === 'group') {
            status = await this.getSubsysStatus(groupIds, hwType, subsystem, [itemId], false);
          }
          else {
            status = await this.getItemStatus(groupIds, itemId, false);
          }
        }
        else {
          status = await this.getSubsysStatus(groupIds, hwType, subsystem, [], false);
        }
      }
      else {
        status = await this.getHwTypeStatus(groupIds, hwType, false);
      }
    }
    else if (_class) {
      status = await this.getClassStatus(groupIds, _class, false);
    }

    return status;
  }

  static async getMenuItemStatus(groupIds: number[], menuItem: MenuItem, strict: boolean = false) {
    if (this.isEverythingGranted(groupIds)) {
      return ITEM_STATUS.granted;
    }

    if (menuItem?.isStorageGroup) {
      return groupIds.includes((await getDataSource().getRepository(StorageGroup).findOneBy({ storage_group_id: menuItem.itemId })).group_id)
        ? ITEM_STATUS.granted
        : ITEM_STATUS.denied;
    }

    let status;
    if (menuItem instanceof MenuFolder || menuItem?.isGroupFolder) {
      status = await this.getMenuFolderStatus(groupIds, menuItem, undefined, strict);
    }
    else {
      for (const groupId of groupIds) {
        const thisStatus = await this.getStatus(menuItem, groupId, strict);
        if (thisStatus === ITEM_STATUS.granted) {
          return ITEM_STATUS.granted;
        }
        else if (thisStatus === ITEM_STATUS.partial) {
          status = ITEM_STATUS.partial;
        }
      }
      if (status !== ITEM_STATUS.partial) {
        status = ITEM_STATUS.denied;
      }
    }

    return status;
  }

  static async getStatus(menuItem: MenuItem, group_id: number, strict: boolean = true) {
    if (this.isEverythingGranted([group_id])) {
      return ITEM_STATUS.granted;
    }

    const classesRepository = getDataSource().getRepository(Class);
    const objectItemsRepository = getDataSource().getRepository(ObjectItem);
    const groupsRepository = getDataSource().getRepository(Group);

    if (menuItem?.itemId?.includes("divider")) {
      return ITEM_STATUS.granted;
    }

    if (menuItem.hwType === undefined && (menuItem.isLeaf || menuItem instanceof MenuLink)) {
      if (menuItem.itemId) {
        const item = await objectItemsRepository.findOneBy({ item_id: menuItem.itemId });
        menuItem.hwType = item.hw_type;
        menuItem.subsystem = item.subsystem;
      }
      else {
        const splitUrl = menuItem.url.split('/');
        menuItem.hwType = splitUrl[splitUrl.indexOf('page') + 1];
      }
    }

    let parentIds = [];
    if (menuItem.url) {
      let url = new URL('https://do.not.care' + menuItem.url);
      let ids = url.searchParams.get('ids');
      if (ids) {
        parentIds = ids.split(',');
      }
      else if (menuItem.itemId) {
        const itemWithParents = await this.getItemWithParents(menuItem.itemId);
        if (itemWithParents && itemWithParents.parents.length > 0) {
          parentIds = itemWithParents.parents.map(item => item.parent);
        }
      }
    }

    // check class
    let itemClass;
    if (menuItem.hwType) {
      // when class=lan is added, include it here
      if ((menuItem.hwType === 'storage' || menuItem.hwType === 'san' || menuItem.hwType === 'lan') && menuItem.isLeaf && menuItem.itemId === undefined && menuItem.subsystem === undefined) {
        itemClass = menuItem.hwType;
        delete menuItem.hwType;
      }
      else {
        const itemClassEntry = await Architecture.getHwType(menuItem.hwType);
        itemClass = itemClassEntry.class.toString();
      }
    }
    else {
      // const itemClassEntry = await classesRepository.findOneBy({ label: menuItem.title });
      // itemClass = itemClassEntry._class.toString();

      const itemClassEntry = await classesRepository.findOneBy({ label: menuItem.title });
      if (itemClassEntry === null) {
        // storage group
        const group = await groupsRepository.findOneBy({ name: menuItem.title });
        return (group.group_id === group_id)
          ? ITEM_STATUS.granted
          : ITEM_STATUS.denied;
      } else {
        itemClass = itemClassEntry._class.toString();
      }
    }
    const classStatus = await this.getClassStatus([group_id], itemClass, strict);
    if (classStatus === ITEM_STATUS.granted) {
      return ITEM_STATUS.granted;
    }
    else if (!strict && !menuItem.hwType && classStatus === ITEM_STATUS.partial) {
      return ITEM_STATUS.partial;
    }

    if (menuItem.hwType) {
      const hwTypeStatus = await this.getHwTypeStatus([group_id], menuItem.hwType, strict);
      if (hwTypeStatus === ITEM_STATUS.granted) {
        return ITEM_STATUS.granted;
      }
      else if (!strict && !menuItem.subsystem && !menuItem.itemId && hwTypeStatus === ITEM_STATUS.partial) {
        return ITEM_STATUS.partial;
      }
    }
    if (menuItem.subsystem && !menuItem.itemId) {
      let strictSubsys = strict;
      if (this.enabledSubsystems[menuItem.hwType] && !this.enabledSubsystems[menuItem.hwType].includes(menuItem.subsystem)) {
        // TODO optimization: check only selected subsystems
        strictSubsys = true;
      }
      const subsysStatus = await this.getSubsysStatus([group_id], menuItem.hwType, menuItem.subsystem, parentIds, strictSubsys);
      if (subsysStatus === ITEM_STATUS.granted) {
        return ITEM_STATUS.granted;
      }
      else if (!strict && subsysStatus === ITEM_STATUS.partial) {
        return ITEM_STATUS.partial;
      }
    }
    if (menuItem.itemId) {
      const itemStatus = menuItem.isLeaf
        ? await this.getItemStatus([group_id], menuItem.itemId, true)
        : await this.getItemStatus([group_id], menuItem.itemId, strict);
      if (itemStatus === ITEM_STATUS.granted) {
        return ITEM_STATUS.granted;
      }
      else if (!strict && itemStatus === ITEM_STATUS.partial) {
        return ITEM_STATUS.partial;
      }
    }

    return ITEM_STATUS.denied;
  }

}
