import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { AclMenuChangesResponseDTO, AclMenuFolder, AclMenuItem, AclMenuLink, AclMenuResponseDTO, AclResponseDTO, ItemStatus } from '@xormon/common/aclResponse.dto';
import { ITEM_STATUS, RULE_TYPE } from '@xormon/common/constants/aclResponse.constants';
import { MenuFolder, MenuItem, MenuLink } from '@xormon/common/menuResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ACL } from '@xormon/entity/acl.entity';
import { ACLTreeCache } from '@xormon/entity/aclTreeCache.entity';
import { AdminGroup } from '@xormon/entity/adminGroup.entity';
import { Class } from '@xormon/entity/class.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { Architecture } from '@xormon/service/architecture/Architecture';
import { MenuService } from '@xormon/service/menu/menu.service';
import { In, Repository } from 'typeorm';
import { ACLCheck } from './ACLCheck';
import { XormonException } from '@xormon/exception/xormon.exception';
import { isRootSubsystem } from '@xormon/service/metrics/Definitions';

@Injectable()
export class ACLService {
  constructor(
    private readonly menuService: MenuService,
    @InjectRepository(ACL) private aclRepository: Repository<ACL>,
    @InjectRepository(Class) private classesRepository: Repository<Class>,
    @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>
  ) { }

  async getHwTypeCacheTimestamp(hwType: string): Promise<Date | undefined> {
    return (await getDataSource()
        .getRepository(ACLTreeCache)
        .findOne({ where: { hwType } })
    )?.timestamp;
  }

  async getCachedHwTypeSubtree(hwType: string): Promise<any | null> {
    const row = await getDataSource()
        .getRepository(ACLTreeCache)
        .findOne({ where: { hwType } });
    return row ? JSON.parse(row.treejson) : null;
  }

  async setCachedHwTypeSubtree(hwType: string, subtree: any): Promise<void> {
    await getDataSource()
        .getRepository(ACLTreeCache)
        .save({
          hwType,
          timestamp: new Date(),
          treejson: JSON.stringify(subtree),
        });
  }

  async getTree(refresh: boolean = false) {
    const ensureString: (str: string | [string]) => string = (str) => {
      if (Array.isArray(str)) {
        return str[0];
      }
      return str;
    };

    const getSubsystem = async (hw_type, subsystem, item_ids) => {
      let menuItems = [];
      const hwTypeClass = await this.getHwTypeClass(hw_type);
      if (hwTypeClass === 'virtualization' && hw_type === 'power') {
        menuItems = await this.getVirtualizationSubsysItems(hw_type, subsystem);
      }
      else if (hwTypeClass === 'virtualization' && hw_type === 'mainframe') {
        menuItems = await this.getVirtualizationSubsysItems(hw_type, subsystem);
      }
      else if (hwTypeClass === 'storage' && subsystem === 'device') {
        menuItems = await this.getStorageDeviceSubsysItems(hw_type, item_ids);
      }
      else if (hwTypeClass === 'san' && subsystem === 'sanport') {
        menuItems = await this.menuService.getSubsystemItems(hw_type, 'sanport-items', item_ids, true);
      }
      else {
        menuItems = await this.menuService.getSubsystemItems(hw_type, subsystem, item_ids, true);
      }

      menuItems.forEach((mi) => {
        if (Array.isArray(mi.itemId)) {
          if (mi.itemId.length !== 1) {
            throw new XormonException(`Multiple itemIds (${mi.itemId})!`, 500, "Internal server error");
          }
          mi.itemId = mi.itemId[0];
        }
      });

      menuItems = await this.filterFolder(menuItems);
      menuItems = await this.convertItemPaths(menuItems);

      return {
        data: menuItems,
      };
    };

    const getHwType = async (hw_type: string) => {
      let menuItems = [];
      const hwTypeClass = await this.getHwTypeClass(hw_type);
      if (hwTypeClass === 'virtualization' && hw_type === 'power') {
        menuItems = await this.getVirtualizationSubsys(hw_type);
      }
      else if (hwTypeClass === 'virtualization' && hw_type === 'mainframe') {
        menuItems = await this.getVirtualizationSubsys(hw_type);
      }
      else {
        menuItems = await this.menuService.getHwTypeItems(hw_type, true);
      }

      menuItems = await this.filterFolder(menuItems);
      menuItems = await this.convertItemPaths(menuItems);

      return {
        data: menuItems,
      };
    };

    const getRoot = async () => {
      let menuItems = [];

      let classes = await Architecture.getClasses();
      for (let technology_class of classes) {
        let classFolder = new AclMenuFolder(technology_class.label, '', null, technology_class.class);
        classFolder.url = '';
        let classChildrenItems = [];
        if (technology_class.class === 'san' || technology_class.class === 'storage' || technology_class.class === 'lan') {
          let items = [];
          if (technology_class.class === 'san') {
            items = await this.menuService.getSanRoot(null);
          }
          else if (technology_class.class === 'lan') {
            items = await this.menuService.getLanRoot(null);
          }
          else {
            const devices = await this.menuService.getDevices('storage');
            for (const device of devices) {
              let path = device.hw_type.toLowerCase() + '/device?ids=' + device.item_id;
              items.push(new MenuFolder(device.label, path, device.hw_type.toLowerCase(), 'device', device.item_id));
            }
          }
          items = await this.filterFolder(items);
          items = await this.convertItemPaths(items);
          classChildrenItems = items;
        } else {
          const items = await this.menuService.getRoot(technology_class.class);
          for (const item of items) {
            if (await this.menuService.checkItem(item.hw_type, true)) {
              const hwType = item.hw_type.toLowerCase();
              const hwTypeFolder = new AclMenuFolder(item.label, hwType, null, undefined, hwType);
              classChildrenItems.push(hwTypeFolder);
            }
          }
        }
        classFolder.children = classChildrenItems;
        menuItems.push(classFolder);
      }

      return {
        data: menuItems,
      };
    };

    const calls = new Set<string>();

    /**
     * Expands a single node: fetches its children based on hwType/subsystem,
     * then recursively expands deeper levels.
     */
    const expandNode: (node: AclMenuItem) => Promise<void> = async (node) => {
      const { hwType, subsystem, itemId } = node;

      const call = `${hwType}:${subsystem}:${itemId}`;
      if (calls.has(call)) {
        console.warn(`Skipping already calculated subtree: ${call}`);
        return;
      }
      calls.add(call);

      let data;
      if (subsystem !== undefined) {
        try {
          ({ data } = await getSubsystem(hwType, subsystem, ensureString(itemId)));
        } catch (ignore) {
          console.error(ignore);
          data = undefined;
        }
      } else if (hwType !== undefined) {
        try {
          ({ data } = await getHwType(hwType));
        } catch (ignore) {
          console.error(ignore);
          data = undefined;
        }
      }
      if (data === undefined) return;
      node.children = data;

      // Recursively expand children, filtering out duplicates already in the tree
      node.children = node.children.filter(child => {
        const childCall = `${child.hwType}:${child.subsystem}:${child.itemId}`;
        if (calls.has(childCall)) {
          console.warn(`Removing duplicate ACL tree entry: ${childCall}`);
          return false;
        }
        return true;
      });
      await Promise.all(node.children.map(child => expandNode(child)));
    };

    const order = (data, start) => {
      if (start <= 0) {
        data.sort((a, b) => {
          // const hasChildrenA = ((a.children ?? []).length > 0);
          // const hasChildrenB = ((b.children ?? []).length > 0);
          // if (hasChildrenA && !hasChildrenB) {
          //   return -1;
          // }
          // if (hasChildrenB && !hasChildrenA) {
          //   return 1;
          // }
          const nameA = a.title.toUpperCase();
          const nameB = b.title.toUpperCase();
          return (nameA < nameB)
              ? -1
              : ((nameA > nameB)
                  ? 1
                  : 0);
        });
      }
      for (const d of data) {
        if ((d.children ?? []).length > 0) {
          order(d.children, start - 1);
        }
      }
    };

    const { data } = await getRoot();

    // Group all hwtype children across all classes
    const hwTypeGroups = new Map<string, { classNode: any, children: any[] }[]>();
    for (const classNode of data) {
      for (const child of classNode.children ?? []) {
        if (!child.hwType) continue;
        const group = hwTypeGroups.get(child.hwType) ?? [];
        // Find or create entry for this class node
        let entry = group.find(e => e.classNode === classNode);
        if (!entry) {
          entry = { classNode, children: [] };
          group.push(entry);
        }
        entry.children.push(child);
        hwTypeGroups.set(child.hwType, group);
      }
    }

    // Process each hwType: use cache or rebuild
    const cacheRepo = getDataSource().getRepository(ACLTreeCache);

    const allCacheRows = await cacheRepo.find();
    const cacheMap = new Map(allCacheRows.map(r => [r.hwType, r]));

    const cacheKey = (n: any) => `${n.hwType}:${n.subsystem}:${n.itemId}:${n._class}`;
    await Promise.all([...hwTypeGroups.entries()].map(async ([hwType, entries]) => {
      const cacheRow = cacheMap.get(hwType) ?? null;
      const changeTs = (!refresh && cacheRow !== null)
          ? await Architecture.getLatestTreeChangeByHwType(hwType)
          : null;
      const useCache = !refresh
          && (cacheRow !== null)
          && (changeTs === null || changeTs < cacheRow.timestamp);

      const allChildren = entries.flatMap(e => e.children);

      if (useCache) {
        const cached = JSON.parse(cacheRow.treejson);
        const byKey = new Map(cached.map((c: any) => [cacheKey(c), c]));
        for (const live of allChildren) {
          const c = byKey.get(cacheKey(live));
          if (c) Object.assign(live, c);
        }
      } else {
        await Promise.all(allChildren.map(child => expandNode(child)));
        await this.setCachedHwTypeSubtree(hwType, allChildren);
      }
    }));

    // Order per class
    for (const d of data) {
      switch (d._class) {
        case "virtualization":
          order(d.children ?? [], 1);
          break;
        default:
          order(d.children ?? [], 0);
          break;
      }
    }

    return data;
  }

  public ruleApplies(rule, item) {
    const trans = {
      _classId: "_class",
      hwTypeId: "hwType",
      subsystemId: "subsystem",
      objectItemId: "itemId",
    };
    const r = {};
    for (const key in trans) {
      if (rule[key]) {
        r[trans[key]] = rule[key];
      }
    }
    if (r["itemId"]) {
      return (r["itemId"] === item["itemId"]);
    }
    for (const key in r) {
      if (r[key] !== item[key]) {
        return false;
      }
    }
    return true;
  }

  public itemIsAllowed(item, sets) {
    if (item.itemId !== undefined) {
      return sets.itemId.has(item.itemId);
    }
    return (sets._class.has(item.class) || sets._class.has(item._class))
        || sets.hwType.has(item.hwType)
        || sets.subsystem.has(`${item.hwType}####${item.subsystem}`)
        || sets.itemId.has(item.itemId);
  }

  async getACLTree(
    groupIds,
    statuses: boolean = false,
    index: boolean = false,
    refresh: boolean = false
  ) {
    /**
     * Adds item statuses and disables items based on hierarchy.
     */
    const applyRules = (node, rules, st, sets) => {
      const finalizeNodeStatus = (node, status, st, sets, isAdmin = null) => {
        node.status = status;
        node.disabled = (isAdmin === null)
            ? (status === ITEM_STATUS.inherited)
            : isAdmin;
        node.isLeaf = ((node.children ?? []).length === 0);

        if (isAdmin                           // explicitly admin rule
            || ((isAdmin === null)            // not explicitly admin
                && adminRuleApplies(node))) { // admin rule exists for this node
          node.isAdmin = true;
        }

        if (statuses) {
          if (st[status] === undefined) {
            st[status] = [];
          }
          st[status].push(node.key);
        }

        if (index && (status !== ITEM_STATUS.denied)) {
          const foo = [{
            key: "_class"
          }, {
            key: "hwType"
          }, {
            key: "subsystem",
            fn: (node) => `${node.hwType}####${node.subsystem}`
          }, {
            key: "itemId"
          }];
          for (const {key, fn} of foo) {
            if (node[key] !== undefined) {
              sets[key].add((fn ?? ((x) => x[key]))(node));
            }
          }
        }

        return node.status;
      };
      const applyToSubtree = (node, status, st, sets) => {
        node.status = status;
        finalizeNodeStatus(node, node.status, st, sets);
        for (const n of node.children ?? []) {
          applyToSubtree(n, status, st, sets);
        }
        return status;
      };

      node.status = ITEM_STATUS.denied;

      for (const rule of rules) {
        if (this.ruleApplies(rule, node)) {
          node.status = ITEM_STATUS.granted;
          finalizeNodeStatus(node, node.status, st, sets, rule.isAdmin);
          for (const n of node.children ?? []) {
            applyToSubtree(n, ITEM_STATUS.inherited, st, sets);
          }
          return ITEM_STATUS.granted;
        }
      }

      for (const n of node.children ?? []) {
        const status = applyRules(n, rules, st, sets);
        if ([ITEM_STATUS.granted, ITEM_STATUS.partial].includes(status)) {
          node.status = ITEM_STATUS.partial;
        }
      }

      finalizeNodeStatus(node, node.status, st, sets);
      return node.status;
    }

    /**
     * Adds "isAdmin" to rules based on device management.
     */
    const adminize = (rules, adminRules) => {
      const ret = [];
      for (const rule of rules) {
        let isAdmin = false;
        if ([RULE_TYPE.CLASS, RULE_TYPE.HWTYPE].includes(rule.type)) {
          for (const adminRule of adminRules) {
            const key = (rule.type === RULE_TYPE.CLASS) ? "_classId" : "hwTypeId";
            const value = rule[key];
            const ruleMatching = (adminRule.type === rule.type)
                && (adminRule.value === value);
            if (ruleMatching) {
              isAdmin = true;
              break;
            }
          }
        }
        const r = {
          ...rule,
          isAdmin
        };
        ret.push(r);
      }
      return ret;
    };

    const adminToRule = (adminRule) => {
      const key = (adminRule.type === RULE_TYPE.CLASS) ? "_classId" : "hwTypeId";
      return {
        [key]: adminRule.value,
        type: adminRule.type,
      };
    };

    const adminRuleApplies = (node) => {
      for (const adminRule of adminRules) { // adminRules from enclosing scope
        if (this.ruleApplies(adminToRule(adminRule), node)) {
          return true;
        }
      }
      return false;
    };

    if (statuses === undefined) {
      statuses = false;
    }

    if (index === undefined) {
      index = false;
    }

    if (!Array.isArray(groupIds)) {
      groupIds = [groupIds];
    }

    const rules = await this.getRules(groupIds);
    const adminRules = await getDataSource().getRepository(AdminGroup).find({
      relations: { group: true },
      where: {
        group: { group_id: In(groupIds) }
      }
    });
    const st = {};
    const sets = {
      _class: new Set(),
      hwType: new Set(),
      subsystem: new Set(),
      itemId: new Set(),
    };
    const tree = await this.getTree(refresh);
    for (const item of tree) {
      applyRules(item, adminize(rules, adminRules), st, sets);
    }

    return {
      tree,
      statuses: st,
      sets
    };
  }



  async getRules(group_id?: number|number[], rules?: string[]): Promise<ACL[]> {
    if (!Array.isArray(group_id)) {
      group_id = [group_id];
    }
    const where = {
      group: In(group_id),
      rule_id: In(rules),
    };
    if (group_id[0] === undefined) {
      delete where.group;
    }
    if (rules === undefined) {
      delete where.rule_id;
    }
    return await this.aclRepository.find({
      relations: {
        group: true
      },
      where,
    });
  }

  async saveRules(group_id: number, rules: AclResponseDTO): Promise<ACL[]> {
    let saved_rules = [];
    const existing = await this.getRules(group_id);
    for (let rule of rules.data) {
      if (existing.some((r) => {
        const props = ['type', 'objectItemId', 'hwTypeId', 'subsystemId', '_classId'];
        return props.every((p) => (r[p] ?? undefined) === (rule[p] ?? undefined));
      })) {
        continue;
      }
      let saved = await this.aclRepository.save({
        group: { group_id: group_id },
        type: rule.type,
        objectItemId: rule.objectItem,
        hwTypeId: rule.hwType,
        subsystemId: rule.subsystem,
        _classId: rule._class,
        rule_id: rule.rule_id,
      });
      saved_rules.push(saved);
    }

    return saved_rules;
  }

  async saveItemRule(menuItem: MenuItem, group_id: number): Promise<ACL> {
    let saved;

    if (menuItem.isLeaf) {
      const item = await this.objectItemsRepository.findOneBy({ item_id: menuItem.itemId });
      menuItem.hwType = item.hw_type;
      menuItem.subsystem = item.subsystem;
    }

    if (!menuItem.hwType && !menuItem.subsystem && !menuItem.itemId) {
      const itemClass = await this.getItemClass(menuItem);
      saved = await this.aclRepository.save({ group: { group_id: group_id }, type: RULE_TYPE.CLASS, _classId: itemClass });
    }
    else if (menuItem.hwType && !menuItem.subsystem && !menuItem.itemId) {
      saved = await this.aclRepository.save({ group: { group_id: group_id }, type: RULE_TYPE.HWTYPE, hwTypeId: menuItem.hwType });
    }
    else if (menuItem.hwType && menuItem.subsystem && !menuItem.itemId) {
      if (menuItem.url) {
        let url = new URL('https://do.not.care' + menuItem.url);
        let ids = url.searchParams.get('ids');
        saved = await this.aclRepository.save({ group: { group_id: group_id }, type: RULE_TYPE.SUBSYS, hwTypeId: menuItem.hwType, subsystemId: menuItem.subsystem, objectItemId: ids }); // TODO multiple IDs
      }
      else {
        saved = await this.aclRepository.save({ group: { group_id: group_id }, type: RULE_TYPE.SUBSYS, hwTypeId: menuItem.hwType, subsystemId: menuItem.subsystem });
      }
    }
    else if (menuItem.hwType && menuItem.subsystem && menuItem.itemId) {
      saved = await this.aclRepository.save({ group: { group_id: group_id }, type: RULE_TYPE.ID, hwTypeId: menuItem.hwType, objectItemId: menuItem.itemId });
    }

    return saved;
  }

  async clearRules() {
    return await this.aclRepository.clear();
  }

  async deleteRules(group_id: number, rule_ids?: string[]) {
    const rules = await this.getRules(group_id, rule_ids);
    const ret = [];
    for (const rule of rules) {
      if ((await this.aclRepository.delete({ rule_id: rule.rule_id })).affected > 0) {
        ret.push(rule);
      }
    }
    return ret;
  }

  async deleteItemRules(menuItem: MenuItem, group_id: number) {
    const promises = [];
    if (menuItem.isLeaf && menuItem.itemId) {
      const item = await this.objectItemsRepository.findOneBy({ item_id: menuItem.itemId });
      menuItem.hwType = item.hw_type;
      menuItem.subsystem = item.subsystem;
    }

    const itemClass = await this.getItemClass(menuItem);
    if (!menuItem.hwType && !menuItem.subsystem && !menuItem.itemId) {
      const rule = await this.aclRepository.find({ relations: { group: true }, where: { group: { group_id: group_id }, type: RULE_TYPE.CLASS, _classId: itemClass } });
      if (rule && rule.length > 0) {
        rule.forEach(
          (rule) => promises.push(this.aclRepository.delete({ rule_id: rule.rule_id }))
        );
      }
      const hwTypes = (await Architecture.getHwTypes(false, itemClass)).map(hwType => hwType.hw_type);
      for (let hwType of hwTypes) {
        const rule = await this.aclRepository.find({ relations: { group: true }, where: { group: { group_id: group_id }, hwTypeId: hwType } });
        if (rule && rule.length > 0) {
          rule.forEach(
            (rule) => promises.push(this.aclRepository.delete({ rule_id: rule.rule_id }))
          );
        }
      }
    }
    else if (menuItem.hwType && !menuItem.subsystem && !menuItem.itemId) {
      const rule = await this.aclRepository.find({ relations: { group: true }, where: { group: { group_id: group_id }, hwTypeId: menuItem.hwType } });
      if (rule && rule.length > 0) {
        rule.forEach(
          (rule) => promises.push(this.aclRepository.delete({ rule_id: rule.rule_id }))
        );
      }
    }
    else if (menuItem.hwType && menuItem.subsystem && !menuItem.itemId) {
      const ruleSubsys = await this.aclRepository.find({ relations: { group: true }, where: { group: { group_id: group_id }, type: RULE_TYPE.SUBSYS, hwTypeId: menuItem.hwType, subsystemId: menuItem.subsystem } });
      if (ruleSubsys && ruleSubsys.length > 0) {
        ruleSubsys.forEach(
          (ruleSubsys) => promises.push(this.aclRepository.delete({ rule_id: ruleSubsys.rule_id }))
        );
      }
      const items = (await this.objectItemsRepository.findBy({ subsystem: menuItem.subsystem })).map(item => item.item_id);
      const ruleItems = await this.aclRepository.find({ relations: { group: true }, where: { group: { group_id: group_id }, type: RULE_TYPE.ID, hwTypeId: menuItem.hwType, objectItemId: In(items) } });
      if (ruleItems && ruleItems.length > 0) {
        ruleItems.forEach(
          (ruleItems) => promises.push(this.aclRepository.delete({ rule_id: ruleItems.rule_id }))
        );
      }
    }
    else if (menuItem.itemId) {
      const rule = await this.aclRepository.find({ relations: { group: true }, where: { group: { group_id: group_id }, type: RULE_TYPE.ID, hwTypeId: menuItem.hwType, objectItemId: menuItem.itemId } });
      if (rule && rule.length > 0) {
        rule.forEach(
          (rule) => promises.push(this.aclRepository.delete({ rule_id: rule.rule_id }))
        );
      }
    }
    else {
      // TODO find all hw_types for class
    }

    await Promise.allSettled(promises);
    return true;
  }

  async createAdminRolesRules(group_id: number) {
    const adminRolesRepository = getDataSource().getRepository(AdminGroup);
    const adminRoleRules = await adminRolesRepository.find({ relations: { group: true }, where: { group: { group_id: group_id } } });
    if (adminRoleRules && adminRoleRules.length > 0) {
      let aclRules = [];
      for (let rule of adminRoleRules) {
        if (rule.type === RULE_TYPE.CLASS) {
          aclRules.push({
            type: rule.type,
            _class: rule.value,
          });
        } else if (rule.type === RULE_TYPE.HWTYPE) {
          aclRules.push({
            type: rule.type,
            hwType: rule.value,
          });
        }
      }
      await this.saveRules(group_id, { statusCode: HttpStatus.OK, data: aclRules });
    }
  }

  async getHwTypeClass(hwType: string) {
    const classEntry = await Architecture.getHwType(hwType);
    const className = classEntry.class.toString();

    return className;
  }

  async getItemClass(menuItem: MenuItem) {
    let itemClass;
    if (menuItem.hwType) {
      itemClass = await this.getHwTypeClass(menuItem.hwType);
    }
    else {
      const itemClassEntry = await this.classesRepository.findOneBy({ label: menuItem.title });
      itemClass = itemClassEntry._class.toString();
    }
    return itemClass;
  }

  async getStatus(menuItem: MenuItem, group_id: number, strict: boolean = false) {
    return await ACLCheck.getStatus(menuItem, group_id, strict);
  }

  async getVirtualizationSubsys(hwType: string) {
    let menuItems = [];

    if (hwType === 'power') {
      const vmFolder = new MenuFolder('LPAR', hwType + '/vm', hwType, 'vm');
      menuItems.push(vmFolder);
    }
    else if (hwType === 'mainframe') {
      const vmFolder = new MenuFolder('LPAR', hwType + '/lpar', hwType, 'lpar');
      menuItems.push(vmFolder);
    }
    else if (hwType === 'vmware') {
      const folder = new MenuFolder('VCenter', hwType + '/vcenter', hwType, 'vcenter');
      menuItems.push(folder);
      const clusterFolder = new MenuFolder('Cluster', hwType + '/cluster', hwType, 'cluster');
      menuItems.push(clusterFolder);
      const vmFolder = new MenuFolder('VM', hwType + '/vm', hwType, 'vm');
      menuItems.push(vmFolder);
    }
    else if (hwType === 'nutanix') {
      const folder = new MenuFolder('Host', hwType + '/host', hwType, 'host');
      menuItems.push(folder);
      const vmFolder = new MenuFolder('VM', hwType + '/vm', hwType, 'vm');
      menuItems.push(vmFolder);
    }
    else if (hwType === 'proxmox') {
      const folder = new MenuFolder('Cluster', hwType + '/cluster', hwType, 'cluster');
      menuItems.push(folder);
      const vmFolder = new MenuFolder('VM', hwType + '/vm', hwType, 'vm');
      menuItems.push(vmFolder);
    }

    return menuItems;
  }

  async getVirtualizationSubsysItems(hwType: string, subsystem: string) {
    let menuItems = [];

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: hwType,
        subsystem: subsystem
      }
    });
    for (let item of items.sort((a, b) => (a.label.localeCompare(b.label) < b.label.localeCompare(a.label) ? -1 : 1))) {
      let path = hwType + '/' + subsystem + '?item_id=' + item.item_id;
      menuItems.push(new MenuLink(item.label, path, subsystem, item.item_id));
    }

    return menuItems;
  }

  async getStorageDeviceSubsysItems(hwType: string, item_ids: string) {
    let menuItems = [];

    let subsystem;
    if (hwType === 'ecs' || hwType === 'storagegrid' || hwType === 'ddnintelliflash') {
      return menuItems;
    }
    else if (hwType === 'hcp') {
      subsystem = 'namespace';
    }
    else if (hwType === 'isilon' || hwType === 'storeonce' || hwType === 'datadomain' || hwType === 'rubrik' || hwType === 'cohesity' || hwType === 'ibmcoss') {
      subsystem = 'pool';
    }
    // eseries, vmax, swiz, xiv, 3par, oraclezfs, compellent, dothill, infortrend, nimble, pure, qnap, powerflex, vspg, ...
    else {
      subsystem = 'volume';
    }

    let itemId = item_ids; // TODO
    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: hwType,
        subsystem: subsystem,
        parents: {
          parent: itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    items.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    for (let item of items) {
      let path = hwType.toLowerCase() + '/' + subsystem + '?item_id=' + item.item_id;
      menuItems.push(new MenuLink(item.label, path, subsystem, item.item_id));
    }

    return menuItems;
  }

  async filterFolder(menuItems: MenuItem[]) {
    let aclMenuItems = [];

    let filteredSubsys = await this.filterSubsystems(menuItems);
    for (let item of filteredSubsys) {
      let aclItem;
      if (item.isLeaf) {
        if (!item.itemId || item.itemId.includes("divider")) {
          continue;
        }
        const itemClassification = await ACLCheck.getItemClassification(item.itemId);
        if ((itemClassification.subsystem !== item.pageType)
            && (itemClassification.subsystem.toLowerCase().indexOf('folder') === -1)
            && (item.url.toLowerCase().indexOf('folder') === -1)) {
          continue;
        }
        aclItem = new AclMenuLink(item.title, '', ITEM_STATUS.denied, item.itemId);
      }
      else {
        aclItem = new AclMenuFolder(item.title, '', ITEM_STATUS.denied, undefined, item.hwType, item.subsystem, item.itemId);
        // to be managed on the front-end side
        //if (item.hwType === 'power' && item.subsystem === 'server') {
        //  aclItem.checkable = false;
        //}
      }
      aclItem.url = item.url.replace('/api/menu/v1/folder/', '/api/acl/v1/tree/');;
      aclItem.key = aclItem.getKey();
      aclMenuItems.push(aclItem);
    }

    return aclMenuItems;
  }

  async filterSubsystems(menuItems: MenuItem[]) {
    let filteredItems = [];

    for (let item of menuItems) {
      if (item.hwType && item.subsystem) {
        const itemClass = await this.getItemClass(item);
        if ((itemClass === 'database') && isRootSubsystem(item.hwType, item.subsystem)) {
          // tmp disable lower levels
          item.isLeaf = true;
          filteredItems.push(item);
          continue;
        }
        if (itemClass === 'container') {
          // pass
        }
        else if (itemClass === 'san' || itemClass === 'lan') {
          if (item.subsystem === 'device' || item.subsystem === 'fabric' || item.subsystem === 'sanport') {
            filteredItems.push(item);
          }
          continue;
        }
        else if (itemClass === 'storage') {
          if (item.subsystem === 'device' || item.subsystem === 'volume' || item.subsystem === 'pool') {
            filteredItems.push(item);
          }
          else if (item.hwType === 'hcp' && item.subsystem === 'namespace') {
            filteredItems.push(item);
          }
          continue;
        }
        else if (itemClass === 'virtualization') {
          if (item.hwType === 'power') {
            if (item.subsystem === 'server' || item.subsystem === 'vm') {
              filteredItems.push(item);
            }
            continue;
          }
          if (item.hwType === 'mainframe') {
            if (item.subsystem === 'cpc' || item.subsystem === 'lpar') {
              filteredItems.push(item);
            }
            continue;
          }
        }
      }

      filteredItems.push(item);
    }

    return filteredItems;
  }

  async convertItemPaths(menuItems: MenuItem[]) {
    let aclMenuItems = [];

    for (let item of menuItems) {
      //let tmpUrl = new URL('https://do.not.care' + item.url);
      //tmpUrl.searchParams.delete('group_id');

      item.url = item.url.replace('/api/menu/v1/folder/', '/api/acl/v1/tree/');
      aclMenuItems.push(item);
    }

    return aclMenuItems;
  }

  async assignStatus(menuItems: MenuItem[], group_id: number) {
    let aclMenuItems = [];

    for (let item of menuItems) {
      let aclItem = <AclMenuItem>item;
      aclItem.status = await this.getStatus(item, group_id, false);
      aclMenuItems.push(aclItem);
    }

    return aclMenuItems;
  }

  async assignStatusDeviceFolder(menuItems: MenuItem[], group_id: number, _class: string) {
    let aclMenuItems = [];

    let folderStatus = await ACLCheck.getClassStatus([group_id], _class, false);
    for (let item of menuItems) {
      let aclItem = <AclMenuItem>item;
      aclItem.disabled = false;
      if (folderStatus === ITEM_STATUS.partial) {
        aclItem.status = await this.getStatus(item, group_id, false)
      }
      else {
        aclItem.status = folderStatus;
        if (folderStatus === ITEM_STATUS.granted) {
          aclItem.disabled = true;
        }
      }
      if (aclItem.subsystem === 'device' && (_class === 'san' || _class === 'lan')) {
        aclItem.isLeaf = true;
      }
      aclMenuItems.push(aclItem);
    }

    return aclMenuItems;
  }

  async assignStatusSubsysFolder(menuItems: MenuItem[], group_id: number, hw_type: string, subsystem?: string, item_ids?: string) {
    let aclMenuItems = [];

    let ids = item_ids ? item_ids.split(',') : [];
    let folderStatus = subsystem
      ? await ACLCheck.getSubsysStatus([group_id], hw_type, subsystem, ids, false)
      : await ACLCheck.getHwTypeStatus([group_id], hw_type, false);
    let strict = ((hw_type === 'power' || hw_type === 'mainframe') && subsystem !== undefined) ? true : false;

    let filteredIds = [];
    if (folderStatus === ITEM_STATUS.partial) {
      let itemIds = menuItems.filter(item => (item.itemId && item.itemId !== undefined)).map(item => item.itemId);
      filteredIds = await ACLCheck.filterItemsByRulesTopDown([group_id], itemIds);
    }

    for (let item of menuItems) {
      let aclItem = <AclMenuItem>item;
      aclItem.disabled = false;
      if (folderStatus === ITEM_STATUS.partial) {
        if (item.itemId && item.itemId !== undefined) {
          if (filteredIds.includes(item.itemId)) {
            aclItem.status = ITEM_STATUS.granted;
          }
          else {
            if (item.isLeaf) {
              aclItem.status = ITEM_STATUS.denied;
            }
            else {
              aclItem.status = await this.getStatus(item, group_id, strict);
            }
          }
        }
        else {
          aclItem.status = await this.getStatus(item, group_id, strict);
        }
      }
      else {
        aclItem.status = folderStatus;
        if (folderStatus === ITEM_STATUS.granted) {
          aclItem.disabled = true;
        }
      }
      aclMenuItems.push(aclItem);
    }

    return aclMenuItems;
  }

  async isDisabled(group_id: number, technology_class: string, hw_type?: string): Promise<boolean> {
    let disabled = false;
    const rulesRepository = getDataSource().getRepository(AdminGroup);

    const classRules = await rulesRepository.find({ relations: { group: true }, where: { group: { group_id: group_id }, type: RULE_TYPE.CLASS, value: technology_class } });
    if (classRules && classRules.length > 0) {
      disabled = true;
    }

    if (hw_type !== undefined) {
      const hwTypeRules = await rulesRepository.find({ relations: { group: true }, where: { group: { group_id: group_id }, type: RULE_TYPE.HWTYPE, value: hw_type } });
      if (hwTypeRules && hwTypeRules.length > 0) {
        disabled = true;
      }
    }

    return disabled;
  }

  async updateRules(group_id: number, AclTree: AclMenuResponseDTO): Promise<boolean> {
    for (let item of AclTree.data) {
      const newStatus = item.status;
      const oldStatus = await this.getStatus(item, group_id, false);

      if (newStatus as ItemStatus === ITEM_STATUS.denied && oldStatus as ItemStatus !== ITEM_STATUS.denied) {
        await this.deleteItemRules(item, group_id);
      }
      else if (newStatus as ItemStatus === ITEM_STATUS.granted && oldStatus as ItemStatus !== ITEM_STATUS.granted) {
        if (oldStatus as ItemStatus !== ITEM_STATUS.denied) {
          let subTree = new AclMenuResponseDTO();
          subTree.data = item.children;
          this.updateRules(group_id, subTree);
        }
        const rule = await this.saveItemRule(item, group_id);
      }
      else if (newStatus as ItemStatus === ITEM_STATUS.partial) {
        let subTree = new AclMenuResponseDTO();
        subTree.data = item.children;
        this.updateRules(group_id, subTree);
      }
    }

    return true;
  }

  async updateRuleChanges(group_id: number, changes: AclMenuChangesResponseDTO): Promise<boolean> {
    for (const [key, status] of Object.entries(changes.data)) {
      const str = Buffer.from(key, 'base64').toString('utf8');
      const item = JSON.parse(str);
      if (status) {
        await this.saveItemRule(item, group_id);
      }
      else {
        await this.deleteItemRules(item, group_id);
      }
    }
    await this.createAdminRolesRules(group_id);

    return true;
  }
}
