import { getDataSource } from '@xormon/config/dataSource';
import { ItemRelation, RelationOrigin } from '@entity/itemRelation.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { Admin, And, Any, Brackets, FindOptionsWhere, ILike, In, IsNull, Not, Raw } from 'typeorm';
import { getLinuxExcludedIds, getLinuxMapping } from '../menu/menu/Linux';
import { MetricsWrapper } from '../metrics/MetricsWrapper';
import { IMetric } from '@dto/architecture.dto';
import { HostcfgRelation } from '@entity/hostcfgRelation.entity';
import { StorageGroupDevice } from '@entity/storageGroupDevice.entity';
import { Top } from '@entity/top.entity';
import { Heatmap } from '@entity/heatmap.entity';
import { LoggerFactory } from '../log/WinstonLogger';
import { ClassKey } from '@const/class.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ItemProperty } from '@entity/itemProperty.entity';
import { HealthStatus, Status, StatusType } from '@entity/healthStatus.entity';
import { DeleteLater } from '@entity/deleteLater.entity';
import { AgentMapping } from '@entity/agentMapping.entity';
import { ItemGroupWrapper } from '../custom_group/ItemGroupWrapper';
import { IConfiguration } from '../metrics/Classes';
import { TagValue } from '@entity/tagValue.entity';
import { rootSubsystems } from '../metrics/Definitions';
import { HwType } from '@entity/hwType.entity';
import { TagValueItem } from '@entity/tagValueItem.entity';
import { TagWrapper } from '../tag/TagWrapper';
import { ItemIp } from "@entity/itemIp.entity";
import { ItemInterface } from "@entity/itemInterface.entity";
import { StorageMapping } from "@entity/storageMapping.entity";
import { Serversp } from "@xormon/service/metrics/class/ServerSP";
import { searchExcludedSubsystems } from '../menu/menu/veeambr/config/menu.config';
import { CustomLink } from '@entity/customLink.entity';

interface ISubsystemExclude {
  [className: string]: {
    subsystems?: string[]
    hwTypes?: {
      [hwType: string]: string[]
    }
  }
}

export class Item {
  private item_id: string;
  private item: ObjectItem;
  private objectItemsRepository = getDataSource().getRepository(ObjectItem);
  private itemPropertiesRepository = getDataSource().getRepository(ItemProperty);

  //private itemRelationsRepository = getDataSource().getRepository(ItemRelation);
  //private hostCfgRelationsRepository = getDataSource().getRepository(HostcfgRelation);
  //private storageGroupRepository = getDataSource().getRepository(StorageGroupDevice);
  //private topRepository = getDataSource().getRepository(Top);
  //private heatmapRepository = getDataSource().getRepository(Heatmap);

  constructor(item_id: string) {
    this.item_id = item_id;
  }

  async getItem(): Promise<ObjectItem> {
    if (await this.checkItem()) {
      return this.item;
    } else {
      return null;
    }
  }

  async getLabel(): Promise<string> {
    if (await this.checkItem()) {
      return this.item.label;
    } else {
      return this.item_id;
    }
  }

  async findParent(parentHwType: string, parentSubsystem: string) {
    const parent = await getDataSource()
      .createQueryBuilder(ItemRelation, 'ir')
      .select('ir.child', 'item_id')
      .addSelect('oi.item_id', 'parent_id')
      .addSelect('oi.label', 'parent_label')
      .innerJoin(ObjectItem, 'oi', 'ir.parent = oi.item_id')
      .where('ir.child = :child', { child: this.item_id })
      .andWhere('oi.hw_type = :hw_type', { hw_type: parentHwType })
      .andWhere('oi.subsystem = :subsystem', { subsystem: parentSubsystem })
      .getRawOne();
    if (parent) {
      return parent;
    } else {
      return {
        parent_id: null,
        item_id: null,
        parent_label: null,
      };
    }
  }

  async findChildren(childrenHwType: string, childrenSubsystem: string) {
    const children = await getDataSource()
      .createQueryBuilder(ItemRelation, 'ir')
      .select('ir.parent', 'item_id')
      .addSelect('oi.item_id', 'child_id')
      .addSelect('oi.label', 'child_label')
      .innerJoin(ObjectItem, 'oi', 'ir.child = oi.item_id')
      .where('ir.parent = :parent', { parent: this.item_id })
      .andWhere('oi.hw_type = :hw_type', { hw_type: childrenHwType })
      .andWhere('oi.subsystem = :subsystem', { subsystem: childrenSubsystem })
      .getRawMany();
    if (children) {
      return children;
    } else {
      return [];
    }
  }

  async checkItem(): Promise<boolean> {
    if (!this.item) {
      const item = await this.objectItemsRepository.findOneBy({ item_id: this.item_id });
      if (item) {
        this.item = item;
        return true;
      } else {
        return false;
      }
    } else {
      return false;
    }
  }

  static async search(queryValuesObject): Promise<ObjectItem[]> {
    const objectItemsRepository = getDataSource().getRepository(ObjectItem);
    const itemPropertiesRepository = getDataSource().getRepository(ItemProperty);
    const tagRepository = getDataSource().getRepository(TagValue);
    const healthStatusRepository = getDataSource().getRepository(HealthStatus);
    const hostcfgRelationRepository = getDataSource().getRepository(HostcfgRelation);
    const itemIpRepository = getDataSource().getRepository(ItemIp);
    const itemInterfacesRepository = getDataSource().getRepository(ItemInterface);
    const storageMappingRepository = getDataSource().getRepository(StorageMapping);
    const customLinksRepository = getDataSource().getRepository(CustomLink);

    const excludedIds = new Set(await getLinuxExcludedIds());
    const excludedHwTypes = ['timescaledb', 'application', 'database'];

    let baseWhereClause: FindOptionsWhere<ObjectItem> = {
      alias: IsNull(),
      hw_type: Not(In(excludedHwTypes)),
      item_id: Not(In(Array.from(excludedIds)))
    };

    let word;
    let whereClause = [];
    let itemIds: string[] = [];

    if (queryValuesObject['tag']) {

      if (!(Array.isArray(queryValuesObject['tag']))) {
        queryValuesObject['tag'] = new Array(queryValuesObject['tag']);
      }

      let simpleTags = queryValuesObject['tag'].filter(tag => !tag.includes(':'));
      let categoryTags = queryValuesObject['tag']
        .filter(tag => tag.includes(':'))
        .map(tag => {
          let [category, value] = tag.split(':');
          return { category, value };
        });

      const simpleTagsItems = await tagRepository.find({
        where: {
          tagLabel: {
            label: In(simpleTags)
          },
          value: 'self'
        },
        relations: {
          tag_items: true
        }
      })

      let whereClauseCategory = []
      categoryTags.map(tag => {
        if (tag.value === '*') {
          whereClauseCategory.push({
            tagLabel: {
              label: tag.category
            }
          })
        } else {
          whereClauseCategory.push({
            tagLabel: {
              label: tag.category
            },
            value: tag.value
          })
        }
      })

      const categoryTagsItems = await tagRepository.find({
        where: whereClauseCategory,
        relations: {
          tagLabel: true,
          tag_items: true
        }
      })

      const simpleTagsItemsIds = simpleTags.length > 0
        ? await TagWrapper.resolveItemIdsForTagValues(simpleTagsItems.map(t => t.tag_value_id))
        : [];
      const categoryTagsItemsIds = categoryTags.length > 0
        ? await TagWrapper.resolveItemIdsForTagValues(categoryTagsItems.map(t => t.tag_value_id))
        : [];

      if (simpleTags.length > 0 && categoryTags.length === 0) {
        itemIds = [...itemIds, ...Array.from(new Set(simpleTagsItemsIds))];
      }

      if (categoryTags.length > 0 && simpleTags.length === 0) {
        itemIds = [...itemIds, ...Array.from(new Set(categoryTagsItemsIds))];
      }

      if (categoryTags.length > 0 && simpleTags.length > 0) {
        const intersectionCategorySimpleTagsIds = simpleTagsItemsIds.filter(x => categoryTagsItemsIds.includes(x));
        itemIds = [...itemIds, ...Array.from(new Set(intersectionCategorySimpleTagsIds))];
      }

      // If no items are found with the tag search, we return [] because we look for intersection
      if (itemIds.length === 0) {
        return [];
      }
    }

    if (queryValuesObject['ip']) {
      word = queryValuesObject['ip']?.trim();

      let qb = itemIpRepository
        .createQueryBuilder("ip")
        .leftJoinAndSelect("ip._item", "item")
        .leftJoinAndSelect("item.agent_host", "agent_host");

      if (itemIds.length > 0) {
        qb = qb.andWhere("ip.item_id IN (:...itemIds)", { itemIds });
      }

      if (word) {
        qb = qb.andWhere("ip.ip::text ILIKE :pattern", { pattern: `%${word}%` });
      }

      const ids = await qb.getMany();

      const transformedIds = ids.map(item => item._item?.agent_host ? item._item.agent_host.item_id : item.item_id);

      // If no items are found with the IP search, we return [] because we look for intersection
      if (transformedIds.length === 0) {
        return [];
      }

      // The DB query already filtered by IN(:...itemIds), so transformedIds is the intersection
      itemIds = [...new Set(transformedIds)];
    }

    if (queryValuesObject['wwn']) {
      word = queryValuesObject['wwn'];

      // 20:00:00:05:1E:90:49:E7 => 200000051E9049E7
      if (word.trim().includes(':')) {
        word = word.trim().split(':').join('');
      }

      let storageMappingWhere: any = {
        wwn: ILike(`%${word}%`),
      };

      if (itemIds.length > 0) {
        storageMappingWhere.item_id = In(itemIds);
      }

      let storageMappingIds = (await storageMappingRepository.find({
        where: storageMappingWhere,
      })).map(item => item.item_id);

      if (storageMappingIds.length === 0) {
        return [];
      }

      // Intersection: the DB query already filtered by In(itemIds) when applicable
      itemIds = [...new Set(storageMappingIds)];
    }

    if (queryValuesObject['volid']) {
      word = queryValuesObject['volid'];
      if (word.trim().includes(':')) {
        word = word.trim().split(':').join('');
      }

      let whereCondition: any = {
        property_name: In(['lun_id']),
        property_value: ILike(`%${word}%`),
        _item: {
          subsystem: 'volume'
        }
      }

      if (itemIds.length > 0) {
        whereCondition.item_id = In(itemIds);
      }

      let itemPropertiesIds = (await itemPropertiesRepository.find({
        where: whereCondition,
      })).map(item => item.item_id);

      if (itemPropertiesIds.length === 0) {
        return [];
      }

      // Intersection: the DB query already filtered by In(itemIds) when applicable
      itemIds = [...new Set(itemPropertiesIds)];
    }

    if (queryValuesObject['mac']) {
      word = queryValuesObject['mac']?.trim();
      const normalizedMac = word ? word.replace(/[:\-.\s]/g, '') : word;

      let qb = itemInterfacesRepository
        .createQueryBuilder("iface")
        .leftJoinAndSelect("iface._item", "item")
        .leftJoinAndSelect("item.agent_host", "agent_host")
        .leftJoinAndSelect("item.hw_type_entity", "hw_type");

      qb = qb.andWhere("hw_type.class != 'storage'");

      if (itemIds.length > 0) {
        qb = qb.andWhere("iface.item_id IN (:...itemIds)", { itemIds });
      }

      if (word) {
        const normalizedMac = word.replace(/:/g, '');

        qb = qb.andWhere(
          "REPLACE(iface.mac::text, ':', '') ILIKE :pattern",
          { pattern: `%${normalizedMac}%` },
        );
      }

      const ids = await qb.getMany();

      const transformedItemIds = ids.map(item => item._item?.agent_host ? item._item.agent_host.item_id : item.item_id);

      if (transformedItemIds.length === 0) {
        return [];
      }

      // The DB query already filtered by IN(:...itemIds), so transformedItemIds is the intersection
      itemIds = [...new Set(transformedItemIds)];
    }

    if (queryValuesObject['healthStatus']) {

      word = queryValuesObject['healthStatus'];

      let whereCondition: any = {
        type: 'health',
      };

      if (word === 'ok') {
        whereCondition.status = 'ok';
      } else if (word === 'unknown') {
        whereCondition.status = In(['ok', 'unknown']);
      } else if (word !== Status.IGNORED) {
        whereCondition.status = word;
      }

      if (itemIds.length > 0) {
        whereCondition.item_id = In(itemIds)
      }

      const ignoredItemIds = new Set((await hostcfgRelationRepository.find({
        where: { _hostcfg: { ignore_health_status: true } },
        select: { item_id: true }
      })).map(relation => relation.item_id));
      const searchIgnored = word === Status.IGNORED;

      const healthStatusItems = (await healthStatusRepository.find({
        where: whereCondition
      })).filter(item => ignoredItemIds.has(item.item_id) === searchIgnored);

      let filteredHSItemIds: string[] = [];

      if (word === 'ok') {
        healthStatusItems.forEach(item => {
          if (!isOlderThanTwoHours(item.updatedAt)) {
            filteredHSItemIds.push(item.item_id);
          }
        });
      } else if (word === 'unknown') {
        healthStatusItems.forEach(item => {
          if (item.status === Status.UNKNOWN) {
            filteredHSItemIds.push(item.item_id);
          } else if (item.status === Status.OK && isOlderThanTwoHours(item.updatedAt)) {
            filteredHSItemIds.push(item.item_id);
          }
        });
      } else {
        filteredHSItemIds = healthStatusItems.map(item => item.item_id);
      }

      if (filteredHSItemIds.length === 0) {
        return [];
      }

      // Intersection: the DB query already filtered by In(itemIds) when applicable
      itemIds = [...new Set(filteredHSItemIds)];
    }

    if (itemIds.length > 0) {
      baseWhereClause.item_id = In(Array.from(new Set(itemIds)).filter(id => !excludedIds.has(id)))
    }

    if (queryValuesObject['hwType']) {
      if (typeof queryValuesObject['hwType'] === 'string') {
        queryValuesObject['hwType'] = new Array(queryValuesObject['hwType'])
      }
      const filteredHwTypes = queryValuesObject['hwType'].filter(hwType => !excludedHwTypes.includes(hwType))
      baseWhereClause.hw_type = In(filteredHwTypes)
    }

    if (queryValuesObject['className']) {
      if (typeof queryValuesObject['className'] === 'string') {
        queryValuesObject['className'] = new Array(queryValuesObject['className'])
      }

      baseWhereClause.hw_type_entity = {
        class: In(queryValuesObject['className'])
      }
    }

    if (queryValuesObject['subsystem']) {
      if (typeof queryValuesObject['subsystem'] === 'string') {
        queryValuesObject['subsystem'] = new Array(queryValuesObject['subsystem'])
      }
      baseWhereClause.subsystem = In(queryValuesObject['subsystem'])
    }

    if (queryValuesObject['search']) {
      word = queryValuesObject['search'];

      whereClause = [
        {
          ...baseWhereClause,
          label: ILike(`%${word}%`),
        }, {
          ...baseWhereClause,
          alias: ILike(`%${word}%`),
        }
      ];
    }

    if (queryValuesObject['regex']) {
      word = queryValuesObject['regex'];
      const regexPattern = `.*${word}.*`;
      whereClause = [
        {
          ...baseWhereClause,
          label: Raw(label => `${label} ~ :pattern`, { pattern: regexPattern })
        }, {
          ...baseWhereClause,
          alias: Raw(alias => `${alias} ~ :pattern`, { pattern: regexPattern }),
        }
      ];
    }

    if (whereClause.length === 0) {
      delete baseWhereClause.alias;
      whereClause = [
        baseWhereClause
      ]
    }

    const items = (await objectItemsRepository.find({
      where: whereClause,
      select: {
        item_id: true,
        label: true,
        hw_type: true,
        subsystem: true,
        alias: true,
      }
    })).sort((a, b) => {
      const aMatch = a.label === word;
      const bMatch = b.label === word;
      const res = +bMatch - +aMatch;

      if (res === 0) {
        const aStarts = a.label.startsWith(word);
        const bStarts = b.label.startsWith(word);
        return +bStarts - +aStarts;
      } else {
        return res;
      }
    });

    const ids = items.map(i => i.item_id);

    const hwTypes = [...new Set(items.map(i => i.hw_type))];
    const hwTypeEntitiesPromise = getDataSource().getRepository(HwType).findBy({ hw_type: In(hwTypes) });
    const healthStatusesPromise = healthStatusRepository.findBy({ item_id: Any(ids), type: StatusType.HEALTH });
    const agentsPromise = getDataSource().getRepository(AgentMapping).find({
      where: {
        item_id: Any(ids)
      },
      relations: { _agent: true }
    })
    const tagValueItemsPromise = getDataSource().getRepository(TagValueItem).find({
      where: { item_id: Any(ids) },
      relations: { tagValue: { tagLabel: true } }
    })

    const parentsRelationsPromise = getDataSource().getRepository(ItemRelation).find({
      where: {
        child: Any(ids),
        _parent: {
          subsystem: In(Object.values(rootSubsystems)),
          hw_type: In(hwTypes)
        }
      },
      relations: {
        _parent: true
      }
    })

    const storageMappingsPromise = storageMappingRepository.find({
      where: {
        item_id: Any(ids)
      }
    })

    /* const itemIpPromise = ids.length > 0
      ? itemIpRepository
        .createQueryBuilder('itemIp')
        .leftJoinAndSelect('itemIp._item', 'item')
        .leftJoinAndSelect('item.agent_host', 'agent_host')
        .where(new Brackets(qb => {
          qb.where('itemIp.item_id IN (:...ids)', { ids })
            .orWhere('agent_host.item_id IN (:...ids)', { ids });
        }))
        .getMany()
      : Promise.resolve([]); */

    const itemIpPromise = itemIpRepository.find({
        where: {
          item_id: Any(ids)
        }
      })

    const customLinksPromise = customLinksRepository.find({
      where: {
        item_id: Any(ids),
      },
      order: {
        label: 'ASC',
      },
    });

    const [hwTypeEntities, healthStatuses, agents, tagValueItems, parentsRelations, storageMappings, itemIps, customLinks] = await Promise.all([hwTypeEntitiesPromise, healthStatusesPromise, agentsPromise, tagValueItemsPromise, parentsRelationsPromise, storageMappingsPromise, itemIpPromise, customLinksPromise]);

    const properties = await itemPropertiesRepository.findBy({
      item_id: Any(Array.from(items.map(i => i.item_id).concat(agents.map(a => a.agent_id)))),
      property_name: In(['ip_address', 'mac_address', 'wwn', 'lun_id', 'power_state'])
    });

    const storageMappingsByItemId = storageMappings.reduce((acc, mapping) => {
      if (!acc[mapping.item_id]) {
        acc[mapping.item_id] = [];
      }
      acc[mapping.item_id].push(mapping);
      return acc;
    }, {} as { [item_id: string]: StorageMapping[]; });


    const hwTypeEntityByHwType = hwTypeEntities.reduce((acc, hwType) => {
      acc[hwType.hw_type] = hwType;
      return acc;
    }, {} as { [hwType: string]: HwType; });


    const agentMappyngByItemId = agents.reduce((acc, mapping) => {
      if (mapping._agent) {
        acc[mapping.item_id] = mapping._agent;
      }
      return acc;
    }, {});

    const tagValueItemsByItemId = tagValueItems.reduce((acc, tagValueItem) => {
      if (!acc[tagValueItem.item_id]) {
        acc[tagValueItem.item_id] = [];
      }
      acc[tagValueItem.item_id].push(tagValueItem);
      return acc;
    }, {} as { [item_id: string]: TagValueItem[] });

    const healthStatusByItemId = healthStatuses.reduce((acc, hs) => {
      if (!acc[hs.item_id]) {
        acc[hs.item_id] = [];
      }
      acc[hs.item_id].push(hs);
      return acc;
    }, {} as { [item_id: string]: HealthStatus[] });

    /*
      DIFFERENT APPROACH TO FETCH ROOT PARENTS
      THIS CAN ABSOLUTELY BE OPTIMISED TO HELL
      JUST NOT SURE HOW NOW
      MIGHT END UP DOING RAW QUERIES
    */

    /*const parents = await objectItemsRepository.find({
      where: {
        subsystem: In(Object.values(rootSubsystems)),
        children: { child: Any(items.map(i => i.item_id)) }
      },
      relations: {
        children: true
      }
    })

    const byChildMap = parents.reduce((acc, parent) => {
      for (const rel of parent.children) {
        if (!acc[rel.child]) {
          acc[rel.child] = [];
        }
        acc[rel.child].push(parent);
      }
      return acc;
    }, {} as { [child: string]: ObjectItem[] });*/

    const byChildMap = parentsRelations.reduce((acc, relation) => {
      if (!acc[relation.child]) {
        acc[relation.child] = [];
      }
      if (relation._parent) {
        acc[relation.child].push(relation._parent);
      }
      return acc;
    }, {} as { [child: string]: ObjectItem[] });

    const propertiesGroup = properties.reduce((acc, prop) => {
      if (!acc[prop.item_id]) {
        acc[prop.item_id] = [];
      }
      acc[prop.item_id].push({
        item_id: prop.item_id,
        property_name: prop.property_name,
        property_value: prop.property_value
      });
      return acc;
    }, {} as { [item_id: string]: ItemProperty[] });

    const itemIpsByItemId = itemIps.reduce((acc, itemIp) => {
      const rootItemId = itemIp._item?.agent_host ? itemIp._item.agent_host.item_id : itemIp.item_id;
      if (!acc[rootItemId]) {
        acc[rootItemId] = [];
      }
      acc[rootItemId].push(itemIp);
      return acc;
    }, {} as { [item_id: string]: ItemIp[]; });

    const customLinksByItemId = customLinks.reduce((acc, link) => {
      if (!link.item_id) {
        return acc;
      }
      if (!acc[link.item_id]) {
        acc[link.item_id] = [];
      }
      acc[link.item_id].push(link);
      return acc;
    }, {} as { [item_id: string]: CustomLink[]; });

    for (const item of items) {
      item.properties = propertiesGroup[item.item_id] || [];
      item.parents = byChildMap[item.item_id] ? byChildMap[item.item_id].map(parent => ({
        child: item.item_id,
        parent: parent.item_id,
        _parent: parent,
        origin: RelationOrigin.undefined
      })) : [];
      item.agent = agentMappyngByItemId[item.item_id];
      // BUG
      if (item.agent /* && item.agent._agent */) {
        item.properties = propertiesGroup[item.agent.item_id] || [];
        // BUG
        //item.agent._agent.properties = propertiesGroup[item.agent?.agent_id] || [];
      }
      item.hw_type_entity = hwTypeEntityByHwType[item.hw_type];
      item.tag_value_items = tagValueItemsByItemId[item.item_id] || [];
      item.health_status = healthStatusByItemId[item.item_id] || [];
      item.mappings = storageMappingsByItemId[item.item_id] || [];
      item._ips = itemIpsByItemId[item.item_id] || [];
      item.custom_links = customLinksByItemId[item.item_id] || [];
    }

    // Filtering by excluded subsystems
    const filteredItems = items.filter(item => {
      if (Object.keys(exclude).includes(item.hw_type_entity.class)) {
        if (exclude[item.hw_type_entity.class].subsystems) {
          if (exclude[item.hw_type_entity.class].subsystems.includes(item.subsystem)) {
            return false;
          }
        }
        if (exclude[item.hw_type_entity.class].hwTypes) {
          if (exclude[item.hw_type_entity.class].hwTypes[item.hw_type]) {
            if (exclude[item.hw_type_entity.class].hwTypes[item.hw_type].includes(item.subsystem)) {
              return false;
            }
          }
        }
      }

      return true
    })

    return filteredItems;
  }

  static async getMetrics(itemIds: string[], exclude: 'alerting' | 'customGroup' | 'exporter' | 'reporter' = undefined, withDeleted: boolean = undefined): Promise<IMetric[]> {
    let metrics: IMetric[] = [];

    const items = await getDataSource().getRepository(ObjectItem).find({ where: { item_id: In(itemIds) }, withDeleted: withDeleted });

    let hwTypes: string[] = [];
    let subsystem: string;
    for (const item of items) {
      if (!subsystem) {
        subsystem = item.subsystem;
      }
      if (!hwTypes.includes(item.hw_type)) {
        hwTypes.push(item.hw_type);
      }
    }

    for (const hwType of hwTypes) {
      const hMetrics = await MetricsWrapper.getMetrics(hwType, subsystem, exclude);
      if (metrics.length === 0) {
        metrics = hMetrics;
        continue;
      } else {
        for (const hMetric of hMetrics) {
          if (metrics.find(metric => metric.metric === hMetric.metric) === undefined) {
            metrics.push(hMetric);
          }
        }
      }
    }

    const agentMapping = await getDataSource().getRepository(AgentMapping).findBy({
      item_id: In(items.map(i => i.item_id)),
    })

    if (agentMapping.length > 0) {
      // add agent metrics
      metrics = await ItemGroupWrapper.addAgentMetrics(metrics, exclude, {
        linux: agentMapping.some(m => m.type === 'linux' || m.type === 'power'),
        as400: agentMapping.some(m => m.type === 'as400'),
        windows: agentMapping.some(m => m.type === 'windows'),
      });
    }

    return metrics;
  }

  static async getConfigurations(itemIds: string[]): Promise<IConfiguration> {
    let configuration: IConfiguration = {};

    const items = await getDataSource().getRepository(ObjectItem).findBy({ item_id: In(itemIds) });

    let hwTypes: string[] = [];
    let subsystem: string;
    for (const item of items) {
      if (!subsystem) {
        subsystem = item.subsystem;
      }
      if (!hwTypes.includes(item.hw_type)) {
        hwTypes.push(item.hw_type);
      }
    }

    for (const hwType of hwTypes) {
      const hConfiguration = await MetricsWrapper.getConfigurationFindClass(hwType, subsystem)
      configuration = { ...configuration, ...hConfiguration };
    }

    return configuration;
  }

  static async getConfigurationsByHwTypes(hwTypes: string[], subsystem: string): Promise<IConfiguration> {
    let configuration: IConfiguration = {};

    for (const hwType of hwTypes) {
      const hConfiguration = await MetricsWrapper.getConfigurationFindClass(hwType, subsystem);
      configuration = { ...configuration, ...hConfiguration };
    }

    return configuration;
  }

  static async removeDeviceInfo(ids: string[], softDelete: boolean = false): Promise<Boolean> {
    const logger = LoggerFactory('cleanup');

    if (!ids) {
      logger.log('error', `[removeDeviceInfo] Error no IDs specified.`);

      return false;
    }

    const items = await getDataSource().getRepository(ObjectItem).find({ where: { item_id: In(ids) } })
    const labels = items ? items.map(item => item.label) : ids;


    let hcfgrels = await getDataSource().getRepository(HostcfgRelation).find({ select: ["item_id"], where: { hostcfg_id: In(ids) } });
    let hostsIds = hcfgrels && hcfgrels.length > 0 ? hcfgrels.map(hcfgrel => hcfgrel.item_id) : [];
    const paramSize = 5000;
    let repetitions = (ids.length / paramSize);
    for (let index = 0; index <= repetitions; index++) {
      const bundle = Item.getBundle(hostsIds, index, paramSize);
      hostsIds.push(...ids);
      let children = await getDataSource().getRepository(ItemRelation).find({ select: ["child"], where: { parent: In(bundle) } });
      let childrenIds = children && children.length > 0 ? children.map(relation => relation.child) : [];

      //hostsIds.push(...childrenIds);
      await Item.itemDeleteWrapper(bundle, labels, logger, softDelete);
      await Item.itemDeleteWrapper(childrenIds, labels, logger, softDelete);
    }
    if (softDelete) {
      await getDataSource().getRepository(ObjectItem).softDelete(ids);
      logger.log('info', `[removeDeviceInfo] Quick removed info for: ${ids}`);
    }
    return true;
  }

  static getBundle(items: any[], index: number, multiplier: number): any[] {
    let start = index * multiplier
    let end = (index + 1) * multiplier;

    let bundle = items.slice(start, end < items.length ? end : items.length);

    return bundle;
  }

  static async itemDeleteWrapper(ids: string[], labels: string[], logger, softDelete: boolean = false) {
    if (softDelete) {
        await getDataSource().getRepository(DeleteLater).save(ids.map(id => ({
        item_id: id,
        createdAt: new Date(),
        updatedAt: new Date()
      } as DeleteLater
      )), { chunk: 5000 });
    } else {
      try {
          await getDataSource().getRepository(ObjectItem).delete({ item_id: In(ids) });
          getDataSource().getRepository(StorageGroupDevice).delete({ item_id: In(ids) });
          getDataSource().getRepository(Top).delete({ item_id: In(ids) });
          getDataSource().getRepository(Heatmap).delete({ item_id: In(ids) });
          getDataSource().getRepository(HealthStatus).delete({ item_id: In(ids) });
          logger.log('info', `[removeDeviceInfo] Removed info for: ${labels}`);
        } catch (error) {
          logger.log('error', `[removeDeviceInfo] Error removing info for: ${labels}, Error: ${error.message}`);
        }
      }
  }
}

function getAllSubsystems(exclude: ISubsystemExclude): string[] {
  const allSubsystems: string[] = [];

  for (const className of Object.keys(exclude)) {
    const classData = exclude[className];

    if (classData.subsystems) {
      allSubsystems.push(...classData.subsystems);
    }

    if (classData.hwTypes) {
      for (const hwType of Object.keys(classData.hwTypes)) {
        const subsystems = classData.hwTypes[hwType];
        allSubsystems.push(...subsystems);
      }
    }
  }

  return [...new Set(allSubsystems)];
}

export const excludedHwTypes = ['application', 'timescaledb']
export const exclude: ISubsystemExclude = {
  [ClassKey.STORAGE]: {
    subsystems: [
      'bluestore',
      'cache',
      'cpu',
      'ddboost',
      'drive',
      'lan',
      'mdisk',
      'mds',
      'mtree',
      'objecter',
      'osd',
      'port_mapping',
      'raid_group',
      'replication_group_link',
      'rgw',
      'rocksdb',
      'san',
      'system',
      'vvol'
    ]
  },
  [ClassKey.VIRTUALIZATION]: {
    subsystems: ['vm_folder'],
    hwTypes: {
      [HwTypeKey.LINUX]: ['disk_total', 'fs', 'job', 'lan', 'lan_error', 'san', 'san_error', 'san_resp', 'sea'],
      [HwTypeKey.NUTANIX]: ['disk', 'host_nic', 'host_vm', 'storage_container_vm', 'vdisk', 'vm_nic'],
      [HwTypeKey.MORPHEUS]: ['clouds', 'instances', 'storage', 'clusters', 'hosts', 'volume', 'datastores', 'network', 'vms', 'resourcePool', 'filesystem'],
      [HwTypeKey.PROXMOX]: ['node_vm'],
      [HwTypeKey.ORACLEVM]: ['server_disk', 'vm_disk'],
      [HwTypeKey.POWER]: [
        'cmcserver',
        'virtual_network',
        'virtual_switch',
        'client_network_adapter',
        'virtualfibrenpiv',
        'dedicated_vnic',
        'linkaggregation',
        'sharedstoragepool',
        'mempool',
        'fiber',
        'freelinkaggregation',
        'generic',
        'genericphysical',
        'genericv',
        'genericvirtual',
        'hea',
        'ioadapter',
        'iobus',
        'ioslot',
        'physicalvolume',
        'profileioslot',
        'sea',
        'sea_cfg',
        'sea_trunk',
        'sea_physical',
        'server_vm',
        'sriov',
        'sriovlogical',
        'sriovphysical',
        'virtualethernet',
        'trunk',
        'backingsea',
      ],
      [HwTypeKey.SOLARIS]: ['sanldom', 'netldom'],
      [HwTypeKey.VMWARE]: ['datastore_vm', 'esxi_vm'],
      [HwTypeKey.WINDOWS]: ['fixed_disk', 'job'],
      [HwTypeKey.XENSERVER]: ['volume', 'lan', 'pool']
    },
  },
  [ClassKey.CONTAINER]: {
    hwTypes: {
      [HwTypeKey.KUBERNETES]: ['pod', 'container'],
      [HwTypeKey.OPENSHIFT]: ['pod', 'container'],
    }
  },
  [ClassKey.BACKUP]: {
    hwTypes: {
      [HwTypeKey.VEEAM]: ['cloudrepository', 'backuprepositoryfolder', 'tenantbackuprepositoryfolder', 'backuprepository', 'cloudrepository', 'manager'],
      [HwTypeKey.COMMVAULT]: ['mediaagent', 'alert', 'event', 'storagepool', 'tapestorage', 'localstorage', 'library', 'client', 'agent', 'instance', 'jobtimeline', 'hypervbackup'],
      [HwTypeKey.VEEAMBR]: [...searchExcludedSubsystems],
    }
  },
  [ClassKey.TAPE]: {
    hwTypes: {
      [HwTypeKey.IBMTS3500]: ['powersupply', 'fcport', 'logicallibrary'],
      [HwTypeKey.IBMTS4300]: ['drives', 'ethernetport', 'events', 'library', 'event', 'unassigned_cartridges', 'cleaning_cartridges', 'robotic_accessors', 'accessor', 'data_cartridges', 'slots', 'ethernetports', 'logicallibraries', 'data_cartridges', ],
      [HwTypeKey.IBMTS4500]: ['library', 'frames', 'logicallibraries', 'drives', 'robotic_accessors', 'cleaning_cartridges', 'diagnostic_cartridges', 'data_cartridges_unassigned', 'ethernetports', 'data_cartridges',
        'powersupplies', 'powersupply', 'fcport', 'ethernetport', 'fcports', 'sasport', 'sasports', 'iostations', 'slots', 'events', 'event', 'accessor', 'frame', 'iostation', 'powersupply'],
      [HwTypeKey.QUANTUMSCALAR]: ['cartridges', 'library', 'drives', 'robotic_accessors', 'ethernetports', 'blades', 'towers', 'magazines', 'partitions', 'ie_stations', 'fcports', 'sasports', 'tower',
        'magazine', 'iestation', 'ie_station', 'blade', 'scsiports', 'ports', 'robot', 'data_cartridges', 'data_cartridges',  'diagnostic_cartridges', 'events', 'fcport', 'logicallibraries', 'unassigned_cartridges', 'event', 'media', 'port', 'cleaning_cartridges'],
      [HwTypeKey.CYBERNETICSVTL]: ['logicallibraries', 'drives', 'pools', 'data_cartridges', 'raids', 'storage_disks', 'physical_libraries', 'physical_tape_drives', 'physical_tapes'],
    }
  },
  [ClassKey.SERVERSP]: {
    hwTypes: {
      [HwTypeKey.HPEILO]: Serversp.excludedSubsystemsForSearch,
      [HwTypeKey.DIDRAC]: Serversp.excludedSubsystemsForSearch,
      [HwTypeKey.LXCLARITY]: Serversp.excludedSubsystemsForSearch,
      [HwTypeKey.HPEONEVIEW]: Serversp.excludedSubsystemsForSearch,
      [HwTypeKey.DELLOME]: Serversp.excludedSubsystemsForSearch,
    }
  },
  [ClassKey.LAN]: {
    hwTypes: {
      // BGP/OSPF neighbors have no detail page (0 search results); tunnel
      // interfaces have no menu/detail page, so they only yield dead links.
      [HwTypeKey.FORTIGATE]: ['bgpneighbor', 'ospfneighbor', 'tunnel'],
    }
  }
};


function isOlderThanTwoHours(dateFromDb: Date): boolean {
  const twoHoursMs = 2 * 60 * 60 * 1000;

  return Date.now() - dateFromDb.getTime() > twoHoursMs;
}

