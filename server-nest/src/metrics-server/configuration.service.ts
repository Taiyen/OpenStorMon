import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectEntityManager, InjectRepository } from '@nestjs/typeorm';
import { Any, EntityManager, ILike, In, LessThan, Repository } from 'typeorm';
import { HostcfgRelation } from '@entity/hostcfgRelation.entity';
import { ItemRelation, RelationOrigin } from '@entity/itemRelation.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { AgentMapping } from '@entity/agentMapping.entity';
import { StorageMapping } from '@entity/storageMapping.entity';
import { ItemProperty } from '@entity/itemProperty.entity';
import { HealthStatus } from '@entity/healthStatus.entity';
import { Heatmap } from '@entity/heatmap.entity';
import { HostCfg } from '@entity/hostcfg.entity';
import { HeatmapItem } from '@xormon/service/metrics/Classes';
import { Top } from '@entity/top.entity';
import { ConfigurationDetection, ConfigurationDetectionArchitecture } from '@xormon/service/configuration/ConfigurationDetection';
import { ConfigurationDetectionService } from './configurationDetection.service';
import { CustomTable } from '@entity/customTable.entity';
import { ProxySync } from '@entity/proxySync.entity';
import { ArchItemInterface } from '@dto/architecture.dto';
import { ItemInterface } from '@entity/itemInterface.entity';
import { ItemIp } from '@entity/itemIp.entity';
import { getDataSource } from '@xormon/config/dataSource';
import net from "net";
import { Cache, CacheKeys } from "@xormon/tasks-server/task-queue/taskServerCache";
import { Cron, CronExpression } from "@nestjs/schedule";
import { License } from "../config/License";
import { Request } from "express";
import { XormonException } from "../exception/xormon.exception";
import { AgentMappingCandidate } from "../entity/agentMappingCandidate.entity";
import { CustomLink } from '@entity/customLink.entity';
import { CustomLinkSyncItem } from '@dto/customLinks.dto';

export interface ItemPropertyObject {
  [item_id: string]: {
    [property_key: string]: string;
  };
}

@Injectable()
export class ConfigurationService implements OnModuleInit {

  private cache: Cache<string, any>;


  constructor(
    @InjectRepository(HostCfg) private hostcfgRepository: Repository<HostCfg>,
    @InjectRepository(ItemProperty) private itemPropertiesRepository: Repository<ItemProperty>,
    @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
    @InjectRepository(ItemRelation) private itemRelationsRepository: Repository<ItemRelation>,
    @InjectRepository(AgentMapping) private agentMappingRepository: Repository<AgentMapping>,
    @InjectRepository(StorageMapping) private storageMappingRepository: Repository<StorageMapping>,
    @InjectRepository(HealthStatus) private healthStatusRepository: Repository<HealthStatus>,
    @InjectRepository(HostcfgRelation) private hostcfgRelationsRepository: Repository<HostcfgRelation>,
    @InjectRepository(Heatmap) private heatmapRepository: Repository<Heatmap>,
    @InjectRepository(Top) private topRepository: Repository<Top>,
    @InjectRepository(ProxySync) private proxySyncRepository: Repository<ProxySync>,
    @InjectEntityManager() private dataSource: EntityManager,
    @InjectRepository(CustomTable) private customTablesRepository: Repository<CustomTable>,
    @InjectRepository(ItemInterface) private itemInterfacesRepository: Repository<ItemInterface>,
    @InjectRepository(ItemIp) private itemIpsRepository: Repository<ItemIp>,
    @InjectRepository(AgentMappingCandidate) private agentMappingCandidatesRepository: Repository<AgentMappingCandidate>,
    @InjectRepository(CustomLink) private customLinksRepository: Repository<CustomLink>,
    private readonly configurationDetectionService: ConfigurationDetectionService,
  ) { }

  @Cron(CronExpression.EVERY_HOUR)
  async reloadCache() {
    this.cache.set(CacheKeys.LICENSE, await this.loadCacheItems());
  }

  async onModuleInit() {
    this.cache = new Cache<string, any>();
    this.loadCacheItems().then(value => {
      this.cache.set(CacheKeys.LICENSE, value);
    });
  }
  isMAC(value: string): boolean {
    const macRegex = /^([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}$|^[0-9A-Fa-f]{4}\.[0-9A-Fa-f]{4}\.[0-9A-Fa-f]{4}$/;
    return macRegex.test(value);
  }

  async loadCacheItems(): Promise<any> {
    const isFree = !await License.hasAnyValid();
    return isFree;
  }

  async checkFreeLicenceForProxyHeader(request: Request): Promise<boolean> {
    const licenseHeader = request.headers['x-xormon-license'];
    if (licenseHeader) {
      const isFree = await this.isFreeLicense();
      if (isFree) {
        throw new XormonException('License required for proxy operations', 402);
      }
    }
    return true;
  }

  async isFreeLicense(): Promise<boolean> {
    const cacheItem = this.cache.get(CacheKeys.LICENSE);
    if (cacheItem) {
      return cacheItem;
    } else {
      const isFree = await this.loadCacheItems();
      this.cache.set(CacheKeys.LICENSE, isFree);
      return isFree;
    }
  }

  async saveItemProperties(items: ItemProperty[], hwType?: string, subsystem?: string): Promise<number> {

    if (hwType && subsystem) {
      await this.configurationDetectionService.checkItemProperties(items, hwType, subsystem);
    }

    // deduplicate by (item_id, property_name) before upsert
    const itemsMap: { [key: string]: ItemProperty; } = {};
    items.forEach(item => {
      itemsMap[`${item.item_id}:${item.property_name}`] = item;
    });
    const uniqueItems = Object.values(itemsMap);
    const insert = await this.itemPropertiesRepository.upsert(uniqueItems, ['item_id', 'property_name']);
    //const insert = await this.itemPropertiesRepository.save(items);

    // check ip address properties
    const ipMap: { [key: string]: { item_id: string; ip: string; }; } = {};
    uniqueItems
      .filter(item => item.property_name === 'ip_address' && item.property_value)
      .flatMap(item => item.property_value.split(/[\s,]+/).filter(ip => net.isIP(ip) !== 0).map(ip => ({ item_id: item.item_id, ip })))
      .forEach(entry => { ipMap[`${entry.item_id}:${entry.ip}`] = entry; });
    const ipProperties = Object.values(ipMap);
    if (ipProperties.length > 0) {
      await this.itemIpsRepository.upsert(ipProperties, ['item_id', 'ip']);
    }

    // check mac address properties
    const macMap: { [key: string]: { item_id: string; mac: string; }; } = {};
    uniqueItems
      .filter(item => item.property_name === 'mac_address' && item.property_value)
      .flatMap(item => item.property_value.split(/[\s,]+/).filter(mac => this.isMAC(mac)).map(mac => ({ item_id: item.item_id, mac })))
      .forEach(entry => { macMap[`${entry.item_id}:${entry.mac}`] = entry; });
    const itemInterfaces = Object.values(macMap);
    if (itemInterfaces.length > 0) {
      await this.itemInterfacesRepository.upsert(itemInterfaces, ['item_id', 'mac']);
    }

    return insert.generatedMaps.length;
  }

  async saveItemInterfaces(interfaces: ArchItemInterface[]): Promise<void> {
    // remove duplicates
    let ipsMap: { [ip: string]: string; } = {};
    interfaces.forEach(i => {
      (i.ips ?? []).forEach(ip => {
        ipsMap[ip] = i.item_id;
      });
    });

    // An interface may legitimately carry no IP (a hypervisor host uplink, for
    // example), so both IP inserts have to tolerate an empty value list.
    const ips = Object.keys(ipsMap).map(ip => ({ item_id: ipsMap[ip], ip }));
    if (ips.length >= 1) {
      await this.itemIpsRepository.upsert(ips, ['item_id', 'ip']);
    }

    // deduplicate by (item_id, mac) to avoid ON CONFLICT DO UPDATE duplicate row error
    const interfacesMap: { [key: string]: ArchItemInterface; } = {};
    interfaces.forEach(i => {
      interfacesMap[`${i.item_id}:${i.mac}`] = i;
    });
    const uniqueInterfaces = Object.values(interfacesMap);
    await this.itemInterfacesRepository.upsert(uniqueInterfaces.map(i => ({ item_id: i.item_id, mac: i.mac, interface_name: i.interface_name, interface_item_id: i.interface_item_id })), ['item_id', 'mac']);

    const interfaceIps = uniqueInterfaces.flatMap(i => {
      return (i.ips ?? []).map(ip => ({
        item_id_1: i.item_id,
        mac: i.mac,
        item_id_2: i.item_id,
        ip: ip
      }));
    });
    if (interfaceIps.length >= 1) {
      await getDataSource().createQueryBuilder().insert().into('item_interface_ips').values(interfaceIps).orIgnore().execute();
    }
  }

  async saveCustomTables(items: CustomTable[]): Promise<number> {
    const insert = await this.customTablesRepository.createQueryBuilder().insert().into(CustomTable).values(items).orUpdate(['table_contents'], ['item_id', 'table_name']).execute();
    return insert.generatedMaps.length;
  }

  async getItemIds(): Promise<string[]> {
    return (await this.objectItemsRepository.find({ select: { item_id: true } })).map(item => item.item_id);
  }

  async saveArchitecture(objectItems: ObjectItem[]): Promise<number> {
    //dedup asi more bo čingus filtrus lepšus, a kdo pošluš duplikus tak jest kokotuš
    const itemsMap: { [item_id: string]: ObjectItem; } = {};
    objectItems.forEach(item => {
      itemsMap[item.item_id] = item;
    });
    const uniqueItems = Object.values(itemsMap);
    await this.objectItemsRepository.upsert(uniqueItems, ['item_id']);
    return uniqueItems.length;
  }

  async saveArchitectureAgent(objectItems: ObjectItem[]): Promise<number> {
    let toSave: ObjectItem[] = [];
    const items = await this.objectItemsRepository.findByIds(
      objectItems.map((item) => {
        return item.item_id;
      })
    );
    for (const index in objectItems) {
      let item = items.find((i) => i.item_id === objectItems[index]['item_id']);
      if (item && item.hw_type !== 'LINUX') {
        item.hasAgent = true;
        toSave.push(item);
      } else {
        toSave.push(objectItems[index]);
      }
    }
    const insert = await this.objectItemsRepository.save(toSave);
    return insert.length;
  }

  async saveAgentMapping(agentMapping: AgentMapping[]): Promise<number> {
    const insert = await this.agentMappingRepository.save(agentMapping);
    return insert.length;
  }

  async saveAgentMappingCandidates(agentMappingCandidate: AgentMappingCandidate[]): Promise<void> {
    await this.agentMappingCandidatesRepository.upsert(agentMappingCandidate, ['item_id']);
  }

  async saveHostcfgRelations(hostcfgRelations: HostcfgRelation[]): Promise<number> {
    const insert = await this.dataSource.createQueryBuilder().insert().into(HostcfgRelation).values(hostcfgRelations).orIgnore().execute();
    return insert.generatedMaps.length;
  }

  async saveStorageMapping(storageMapping: StorageMapping[]): Promise<number> {
    // remove old rows
    const ids = storageMapping.map((item) => item.item_id);
    if (ids.length >= 1) {
      await this.storageMappingRepository.delete({ item_id: Any(ids) });
    }

    const insert = await this.storageMappingRepository.save(storageMapping);
    return insert.length;
  }

  async saveItemRelations(itemRelations: Array<ItemRelation & { skipDelete?: boolean; }>): Promise<number> {
    const inserted = await this.itemRelationsRepository.upsert(itemRelations, ['parent', 'child']);
    return inserted.identifiers.length;
  }

  async deleteArchitecture(id?: string): Promise<number> {
    let ids = await this.hostcfgRelationsRepository.find({ select: ["item_id"], where: { hostcfg_id: id } });
    let affected = 0;

    let hostsIds = await this.getArrayFromResponse(ids, "item_id");
    hostsIds.push(id);
    let idsToRemove = await this.gatherLineage(hostsIds);
    let itemRepChild = await this.itemRelationsRepository.delete({ child: In(idsToRemove) });
    affected += itemRepChild.affected;
    let itemRepParent = await this.itemRelationsRepository.delete({ parent: In(idsToRemove) });
    let hlthStts = await this.healthStatusRepository.delete({ item_id: In(idsToRemove) });
    let objItms = await this.objectItemsRepository.delete({ item_id: In(idsToRemove) });
    let htmp = await this.heatmapRepository.delete({ item_id: In(idsToRemove) });
    //let top      = await getDataSource().getRepository(Top).delete({ item_id: In(hostsIds)});
    //let heatmap  = await getDataSource().getRepository(Heatmap).delete({ item_id: In(hostsIds)});
    //console.log(idsToRemove);
    affected = itemRepChild.affected + itemRepParent.affected + hlthStts.affected + objItms.affected + htmp.affected;

    return affected;
  }

  async gatherLineage(ids) {
    let collectedIds = ids;
    let newIdsbefore = await this.itemRelationsRepository.find({ select: ["child"], where: { parent: In(ids) } });
    let newIds = await this.getArrayFromResponse(newIdsbefore, "child");
    if (newIds.length >= 1) {
      collectedIds = collectedIds.concat(await this.gatherLineage(newIds));
    }
    return collectedIds;
  }

  async getArrayFromResponse(response, elmntType) {
    let arr = [];
    for (const elmnt of response) {
      if (elmnt !== undefined) {
        if (elmnt[elmntType]) {
          arr.push(elmnt[elmntType]);
        }
      }
    }

    return arr;
  }

  transformObjToItemProperties(data: ItemPropertyObject): ItemProperty[] {
    let items: ItemProperty[] = [];
    for (const [item_id, properties] of Object.entries(data)) {
      for (const [property_name, property_value] of Object.entries(properties)) {
        items.push({
          item_id: item_id,
          property_name: property_name,
          property_value: property_value
        });
      }
    }
    return items;
  }

  hashCode(s: string): string {
    return Buffer.from(s).toString('base64').slice(0, 12);
  }

  async getHostCfgs(_class?: string, hwType?: string) {
    let conditions = {};

    if (_class) {
      conditions['hw_type_entity'] = {
        class: _class
      };
    }
    if (hwType) {
      conditions['hw_type'] = hwType;
    }

    return this.hostcfgRepository.find({
      where: conditions,
      relations: {
        hw_type_entity: true
      },
      order: {
        createdAt: 'ASC'
      }
    });
  }

  async saveHostCfg(hostcfg: Partial<HostCfg>): Promise<HostCfg> {
    return await this.hostcfgRepository.save(hostcfg);
  }

  async saveProxySync(proxySync: ProxySync): Promise<ProxySync> {
    return await this.proxySyncRepository.save(proxySync);
  }

  private async filterProxyItems(items: Heatmap[] | Top[]) {
    const ids = items.map(it => it.item_id);
    const itemsInDb = await this.objectItemsRepository.findBy({ item_id: In(ids) });
    return items.filter((it => itemsInDb.find(itDb => itDb.item_id === it.item_id)));
  }

  async addHeatmap(items: Heatmap[]) {
    return await this.heatmapRepository.upsert(await this.filterProxyItems(items) as Heatmap[], ['item_id', 'metric']);
  }

  async addTop(items: Top[]) {
    return await this.topRepository.upsert(await this.filterProxyItems(items) as Top[], ['item_id', 'metric', 'interval']);
  }

  async replaceCustomLinksForHostcfg(hostcfg_id: string, links: CustomLinkSyncItem[]): Promise<void> {
    const itemIds = links.map(link => link.item_id).filter((item_id): item_id is string => !!item_id);
    const existingItemIds = itemIds.length > 0
      ? new Set((await this.objectItemsRepository.findBy({ item_id: In(itemIds) })).map(item => item.item_id))
      : new Set<string>();

    await this.dataSource.transaction(async (manager) => {
      const customLinksRepository = manager.getRepository(CustomLink);

      // only rows synced in from a remote instance (target: true) are replaced here -
      // links created natively on this instance must never be touched by this reconciliation.
      await customLinksRepository.delete({ hostcfg_id, target: true });

      for (const link of links) {
        if (link.item_id && !existingItemIds.has(link.item_id)) {
          console.log(`[ProxyController] Skipping custom link "${link.label}" for hostcfg ${hostcfg_id}: item ${link.item_id} not synced yet`);
          continue;
        }

        await customLinksRepository.save({
          item_id: link.item_id ?? null,
          hostcfg_id,
          label: link.label,
          url: link.url,
          color: link.color,
          newTab: link.newTab ?? false,
          target: true,
        });
      }
    });
  }

  async checkArchitectureLcUcItemId(item_id: string, hw_type: string, subsystem: string): Promise<string> {
    const item = await this.objectItemsRepository.findOneBy({ item_id: ILike(item_id), hw_type: hw_type, subsystem: subsystem });
    if (item) {
      return item.item_id;
    }
    return '';
  }

}
