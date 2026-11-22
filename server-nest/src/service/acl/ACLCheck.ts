import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RuleType } from '@dto/aclResponse.dto';
import { ITEM_STATUS, RULE_TYPE, ACCESS_RATING } from '@const/aclResponse.constants';
import { ItemStatus } from '@dto/aclResponse.dto';
import { MenuFolder, MenuItem, MenuLink } from '@dto/menuResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ACL } from '@entity/acl.entity';
import { Class } from '@entity/class.entity';
import { HwType } from '@entity/hwType.entity';
import { Group } from '@entity/group.entity';
import { ItemRelation } from '@entity/itemRelation.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { AgentMapping } from '@entity/agentMapping.entity';
import { Architecture } from '@xormon/service/architecture/Architecture';
import { StorageGroup } from '@entity/storageGroup.entity';
import { GroupFolder } from '@entity/groupFolder.entity';
import { AdminGroup } from '@entity/adminGroup.entity';
import { User } from '@xormon/service/users/User';
import { Request } from 'express';
import { Like, Any, IsNull } from 'typeorm';
import { isRootSubsystem } from '../metrics/Definitions';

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
    'firewallcisco': ['device', 'group'],
    'fortigate': ['device', 'group'],
    'juniper': ['device', 'group'],
    'paloalto': ['device', 'group'],
    'f5loadbalancer': ['device', 'group'],
  }

  /** Classes that are hwTypes for ACL checks */
  public static hwTypeClasses = [
    "san", "lan", "storage",
  ];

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
  static async filter(groupIds: number[], items: any[], ratings?: ItemStatus[], managed?: boolean) {
    if (ratings === undefined) {
      ratings = ACCESS_RATING.relaxed;
    }
    if (managed === undefined) {
      managed = false;
    }

    const isItemIds = (typeof items[0] === "string");

    const flatten = (entries) => {
      const _flatten = (entry, path, nodes) => {
        nodes.push({path, entry});
        for (const index in entry.children ?? []) {
          const child = entry.children[index];
          _flatten(child, [...path, index], nodes);
        }
      };

      const nodes = [];
      for (const index in entries) {
        const entry = entries[index];
        _flatten(entry, [index], nodes);
      }
      return nodes;
    };

    const flattened = flatten(items.map((i) => isItemIds ? { item_id: i } : i));
    const entries = flattened.map(({path, entry}, i) => ({
      ...entry,
      ...((entry.children !== undefined) && { children: [] }), // children get reconstructed later
      path,
      inner_acl_rating_id: i,
    }));
    const rated = await ACLCheck.rate(groupIds, entries, managed);
    // console.dir({items, entries}, {depth: null});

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
    // console.dir({ret}, {depth: null});
    const clean = (entries) => {
      for (const entry of entries) {
        if (entry?.children !== undefined) {
          entry.children = clean(entry.children);
        }
      }
      return entries.filter(x => x !== undefined);
    };
    const cleaned = clean(ret);
    // console.dir({items, cleaned}, {depth: null});
    return isItemIds ? cleaned.map((i) => i.item_id) : cleaned;
  }

  static async buildLookups(groupIds: number[], managedOnly?: boolean) {
    if (managedOnly === undefined) {
      managedOnly = false;
    }

    /* helpers */
    const union = <T,>(a: Iterable<T>, b: Iterable<T>): Set<T> => {
      return new Set<T>([...a, ...b]);
    };
    const extract = (rules, ruletype, property) => new Set<string>(rules.filter((rule) => (ruletype === null) || (rule.type === ruletype)).map(rule => rule[property]));

    const rules = await ACLCheck.getRules(groupIds, managedOnly);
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
    for (const c of ACLCheck.hwTypeClasses) {
      // check if hw_type isn't a granted class
      if (explicitClasses.has(c)) {
        implicitHwTypes.add(c);
      }
    }
    // const grantedHwTypes = explicitHwTypes.union(implicitHwTypes); // needs higher EcmaScript
    const grantedHwTypes = union(explicitHwTypes, implicitHwTypes);
    const potentialHwTypes = union(explicitObjectItemHwTypes, explicitSubsystemHwTypes);

    for (const entry of await Architecture.getHwTypes(false, ACLCheck.hwTypeClasses)) {
      const c = entry.class;
      const ht = entry.hw_type;
      // check if hw_type of granted object item isn't a "class" hw_type
      if (explicitObjectItemHwTypes.has(ht) && !implicitHwTypes.has(c)) {
        potentialHwTypes.add(c);
      }
    }

    const potentialClasses = new Set<string>((await getDataSource().getRepository(HwType).find({
      where: {
        hw_type: Any([...grantedHwTypes, ...potentialHwTypes]),
      },
    })).map((x) => x.class));

    const explicitDevices = new Set<string>();

    if (explicitObjectItems.size > 0) {
      const objectItemsRepository = getDataSource().getRepository(ObjectItem);
      const ois = await objectItemsRepository.findBy({ item_id: Any([...explicitObjectItems]) });

      /* add device-level rules to explicitDevices */
      for (const item of ois) {
        if (isRootSubsystem(item.hw_type, item.subsystem)) {
          explicitDevices.add(item.item_id);
        }
      }

      /* add partial hwtypes for standalone LPARs etc. */
      // TODO check if aliases can break this
      const labels = new Set(ois.map((item) => item.label));
      const oisWithLabels = await objectItemsRepository.findBy({ label: Any([...labels])});
      const hwTypes = new Set(oisWithLabels.map((item) => item.hw_type));
      hwTypes.forEach(hwType => potentialHwTypes.add(hwType));
    }

    // console.dir({
    //   rules,
    //   explicitClasses,
    //   explicitHwTypes,
    //   explicitObjectItems,
    //   explicitObjectItemHwTypes,
    //   explicitDevices,
    //   subsystemRules,
    //   subsystemPartitionedRules,
    //   explicitSubsystems,
    //   explicitSubsystemHwTypes,
    //   explicitSubsystemObjectItems,
    //   explicitSubsystemObjectItemsToSubsystems,
    //   implicitHwTypes,
    //   grantedHwTypes,
    //   potentialHwTypes,
    //   potentialClasses,
    // }, {
    //   depth: null,
    // });

    return {
      explicitClasses,
      explicitHwTypes,
      explicitObjectItems,
      explicitObjectItemHwTypes,
      explicitDevices,
      subsystemRules,
      subsystemPartitionedRules,
      explicitSubsystems,
      explicitSubsystemHwTypes,
      explicitSubsystemObjectItems,
      explicitSubsystemObjectItemsToSubsystems,
      implicitHwTypes,
      grantedHwTypes,
      potentialHwTypes,
      potentialClasses,
    };
  }

  /**
   * General-use method for rating items or even just classes, hw_types or subsystems.
   *
   * @param groupIds ACL group ids
   * @param entries array of item_id strings or objects with hw_type/hwType, subsystem, class/_class and/or item_id/itemId
   * @param managedOnly true if only considering device manager ACL
   *
   * @return items by rating (granted, partial, denied)
   */
  static async rate(groupIds: number[], entries: any[], managedOnly?: boolean): Promise<Record<ItemStatus, any[]>> {
    // console.trace("ACLCheck.rate");

    if (managedOnly === undefined) {
      managedOnly = false;
    }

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
    const normalizeRet = (ret) => {
      /* use in case of fully loaded ObjectItems */
      if (typeof entries[0] === "string") {
        for (const status in ret) {
          ret[status] = ret[status].map(entry => entry.item_id);
        }
      } else {
        for (const status in ret) {
          const keys = Object.keys(entries[0]);
          const pick = (obj, keys) => {
            const ret = {};
            for (const key of keys) {
              ret[key] = obj[key];
            }
            return ret;
          };
          ret[status] = ret[status].map(entry => pick(entry, keys));
        }
      }
      // console.dir({entries, ret}, {depth: 3});
      return ret;
    };
    const getItemId = (entry) => entry.item_id ?? entry.itemId;
    const getClass = (entry) => entry.class ?? entry._class;
    const getHwType = (entry) => entry.hw_type ?? entry.hwType;
    const getSubsystem = (entry) => entry.subsystem;

    /* rule lookups */
    const {
      explicitClasses,
      explicitObjectItems,
      explicitSubsystems,
      explicitSubsystemObjectItems,
      explicitSubsystemObjectItemsToSubsystems,
      grantedHwTypes,
      potentialHwTypes,
      potentialClasses,
    } = await ACLCheck.buildLookups(groupIds, managedOnly);

    const items = [];
    const potentialItems = [];

    /* preparing entries */
    if (typeof entries[0] === "string") {
      /* get ObjectItem data for strings (item_ids) */
      const objectItemsRepository = getDataSource().getRepository(ObjectItem);
      items.push(...(await objectItemsRepository.findBy({ item_id: Any(entries) })));
    } else if (entries.some((entry) => (getItemId(entry) !== undefined) && ((getHwType(entry) === undefined) || (getSubsystem(entry) === undefined)))) {
      /* fetch missing details */
      const objectItemsRepository = getDataSource().getRepository(ObjectItem);
      const itemsData = await objectItemsRepository.findBy({ item_id: Any(entries.map(i => getItemId(i))) });
      const itemsLookup = {};
      for (const itemData of itemsData) {
        itemsLookup[itemData.item_id] = itemData;
      }
      for (const entry of entries) {
        items.push({
          ...itemsLookup[getItemId(entry)],
          ...entry,
        });
      }
    } else {
      items.push(...entries);
    }

    // console.dir({items}, {depth: null});

    /* rating entries directly */
    for (const item of items) {
      const _class = getClass(item);
      const hw_type = getHwType(item);
      const subsystem = getSubsystem(item);
      const item_id = getItemId(item);

      /* entry is not ACL-sensitive */
      if ([_class, hw_type, subsystem, item_id].every(x => (x === undefined))) {
        ret[ITEM_STATUS.granted].push(item);
        continue;
      }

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
    if ((typeof entries[0] !== "string") && (getItemId(entries[0]) === undefined)) {
      // TODO verify if this is correct logic
      ret[ITEM_STATUS.partial].push(...potentialItems);
      // console.dir({entries, ret}, {depth: 3});
      return normalizeRet(ret);
    }

    /* get parents and children of potential ObjectItems */
    const objectItemsRepository = getDataSource().getRepository(ObjectItem);
    const expandedObjectsData = (await objectItemsRepository.find({
      where: {
        item_id: Any(potentialItems.map(i => getItemId(i)))
      },
      relations: {
        children: {
          _child: true,
        },
        parents: {
          _parent: true,
        },
      },
    }));
    const expandedObjectsLookup: Record<string, any> = {};
    for (const item of expandedObjectsData) {
      expandedObjectsLookup[getItemId(item)] = item;
    }
    const expandedItems = potentialItems.map(pi => ({
      ...expandedObjectsLookup[getItemId(pi)],
      ...pi,
    }));

    /* rate potential entries */
    for (const item of expandedItems) {
      const item_id = getItemId(item);
      const hw_type = getHwType(item);
      const subsystem = getSubsystem(item);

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
  static async rateItems(groupIds: number[], itemIds: string[], managedOnly?: boolean): Promise<Record<string, ItemStatus>> {
    const ratings = await ACLCheck.rate(groupIds, itemIds, managedOnly);
    const ret: Record<string, ItemStatus> = {};

    for (const rating in ratings) {
      for (const item_id of ratings[rating]) {
        ret[item_id] = rating as ItemStatus;
      }
    }

    return ret;
  }

  /**
   * Partitions entries into managed (per device manager rules), visible (allowed per ACL, but not managed) and denied (the rest).
   */
  static async partition(groupIds: number[], entries: any[]): Promise<Record<"managed"|"denied"|"visible", any[]>> {
    const ret = {
      managed: [],
      visible: [],
      denied: [],
    };

    if (ACLCheck.isEverythingGranted(groupIds)) {
      ret.managed.push(...entries);
      return ret;
    }

    const rated = await ACLCheck.rate(groupIds, entries, true);
    ret.managed.push(...rated.granted);

    const rest = await ACLCheck.rate(groupIds, rated.denied, false);
    ret.visible.push(...rest.granted);
    ret.denied.push(...rest.denied);

    return ret;
  }

  /**
   * Partitions entries into managed (per device manager rules) and visible (allowed per ACL, but not managed).
   * Returns list with attribute (default "readonly") set to true for visible items.
   */
  static async partitionFilter(groupIds: number[], entries: any[], attribute?: string): Promise<any[]> {
    if (attribute === undefined) {
      attribute = "readonly";
    }
    if (ACLCheck.isEverythingGranted(groupIds)) {
      return entries;
    }
    const withIndices = entries.map((item, i) => ({...item, partitionFilterIndex: i}));
    const { managed, visible } = await ACLCheck.partition(groupIds, withIndices);;
    const indexMap = {
      managed: new Set(managed.map(i => i.partitionFilterIndex)),
      visible: new Set(visible.map(i => i.partitionFilterIndex)),
    };
    const ret = [];
    for (const item of withIndices) {
      const isManaged = indexMap.managed.has(item.partitionFilterIndex);
      const isVisible = indexMap.visible.has(item.partitionFilterIndex);
      if (!isManaged && !isVisible) {
        continue;
      }
      delete item.partitionFilterIndex;
      if (isVisible) {
        item[attribute] = true;
      }
      ret.push(item);
    }
    return ret;
  }

  /**
   * Filters itemIds for passed groups based on allowed ratings.
   */
  static async filterItemIdsByRating(groupIds: number[], itemIds: string[], allowedRatings: ItemStatus[]): Promise<string[]> {
    if (ACLCheck.isEverythingGranted(groupIds)) {
      return itemIds;
    }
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

  /**
   * ACL filter for ids of timeseries series (metrics controller before aggregation, TimeseriesInterceptor on the response).
   * Besides regular items it understands agent ids mapped to an item (agent mapping) and agent subsystem objects
   * (Linux_*, power_*, as400_*) whose access follows their mapped parent.
   */
  static async filterTimeseriesIds(groupIds: number[], itemIds: string[]): Promise<string[]> {
    if (ACLCheck.isEverythingGranted(groupIds)) {
      return itemIds;
    }

    const ids = itemIds.filter((id): id is string => typeof id === 'string');
    if (ids.length === 0) {
      return [];
    }

    const agentMapping = await getDataSource().getRepository(AgentMapping).find();
    const allowed = new Set(await ACLCheck.filterItemsByRulesTopDown(groupIds, ids));

    const isMappedAllowed = async (itemId: string) =>
      (await ACLCheck.filterItemsByRulesTopDown(groupIds, [itemId])).includes(itemId);

    for (const uuid of ids) {
      const mapping = agentMapping.find((item) => item.agent_id === uuid);
      if (mapping) {
        if (await isMappedAllowed(mapping.item_id)) {
          allowed.add(uuid);
        }
        continue;
      }

      /* identifying agent subsystem objects */
      if (uuid.startsWith('Linux_') || uuid.startsWith('power_') || uuid.startsWith('as400_')) {
        const itemWithParents = await ACLCheck.getItemWithParents(uuid);
        for (const parent of itemWithParents?.parents ?? []) {
          const parentMapping = agentMapping.find((item) => item.agent_id === parent.parent);
          if (parentMapping && (await isMappedAllowed(parentMapping.item_id))) {
            allowed.add(uuid);
            break;
          }
        }
      }
    }

    return ids.filter((id) => allowed.has(id));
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

    // TODO refactor entire method after verifying logic
    if (subsys === "group") {
      const rating = await ACLCheck.rate(groupIds, [{ hw_type: hwType, subsystem: subsys }]);
      const table = {
        granted: ITEM_STATUS.granted,
        partial: ITEM_STATUS.partial,
        denied: ITEM_STATUS.denied,
        inherited: ITEM_STATUS.inherited,
      };
      for (const key in table) {
        if (rating[key].length > 0) {
          return table[key];
        }
      }
      return ITEM_STATUS.denied;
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

  static async getRules(groupIds: number[], managedOnly?: boolean) {
    if (managedOnly === undefined) {
      managedOnly = false;
    }
    const aclRepository = getDataSource().getRepository(managedOnly ? AdminGroup : ACL);
    const rules = await aclRepository.find({ relations: { group: true }, where: { group: { group_id: Any(groupIds) } } });

    const ret = [];
    if (managedOnly) {
      for (const rule of rules as AdminGroup[]) {
        ret.push({
          type: rule.type,
          [rule.type === RULE_TYPE.CLASS ? "_classId" : "hwTypeId"]: rule.value,
        });
      }
    } else {
      ret.push(...rules);
    }

    return (ret && ret.length > 0) ? ret : [];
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


  static async filterMenuItems(groupIds: number[], menuItems: MenuItem[], url?: string) {
    if (this.isEverythingGranted(groupIds) || (menuItems.length < 1)) {
      return menuItems;
    }

    if (url) {
      let folderStatus = await this.getMenuFolderStatus(groupIds, undefined, url, false);
      if (folderStatus === ITEM_STATUS.granted) {
        return menuItems;
      }
      else if (folderStatus === ITEM_STATUS.denied) {
        return [];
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

    const { passThrough, toFilter } = menuItems.reduce(
      (acc, item, index) => {
        if (item.isStorageGroup
            || item.isGroupFolder
            || item.itemId?.includes('divider')
            || allowedUrls.has(item.url)
            || ((item.itemId === undefined) && item.isLeaf && item.pageType)) {
          acc.passThrough.push(item);
        } else {
          acc.toFilter.push({
            ...item,
            aclFilterMenuItemsIndex: index,
          });
        }
        return acc;
      },
      {
        passThrough: [],
        toFilter: [],
      }
    );
    const extractIdWithoutGroup = (item) => item.itemId?.split("&group_id=")[0];
    const toFilterCleaned = toFilter.map((item, index) =>
      ({
        ...(item.itemId ? { ...item, itemId: extractIdWithoutGroup(item) } : item),
      })
    );
    const filtered = await ACLCheck.filter(groupIds, toFilterCleaned);
    // console.dir({filterMenuItems: {passThrough, toFilter, toFilterCleaned, filtered}}, {depth: null});

    const lookups = await ACLCheck.buildLookups(groupIds);
    for (const item of menuItems) {

    }

    return menuItems.map((item, index) => {
      if (passThrough.includes(item)) {
        return item;
      }
      if (item.hwType && item.subsystem
          && (ACLCheck.enabledSubsystems[item.hwType] !== undefined)
          && !(ACLCheck.enabledSubsystems[item.hwType]).includes(item.subsystem)) {
        const { grantedHwTypes, explicitDevices } = lookups;
        // console.dir({subsystemNotEnabled: item});
        if (!grantedHwTypes.has(item.hwType) && !explicitDevices.has(item.itemId)) {
          // console.dir({notGranted: {
          //   hwType: item.hwType,
          //   itemId: item.itemId,
          // }});
          return undefined;
        }
        // console.dir({granted: {
        //   hwType: item.hwType,
        //   itemId: item.itemId,
        // }});
      }
      const filteredItem = filtered.find(fi => (fi.aclFilterMenuItemsIndex === index));
      if (filteredItem !== undefined) {
        delete filteredItem.aclFilterMenuItemsIndex;
        return filteredItem;
      }
      return undefined;
    }).filter(x => (x !== undefined));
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

    // console.dir({menuItem, hwType, _class, subsystem, itemId});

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
