import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { CreateCustomLinkColorDTO, CreateCustomLinkDTO, CustomLinkUpsertDTO, ItemCustomLink, UpdateCustomLinkColorDTO, UpdateCustomLinkDTO } from '@dto/customLinks.dto';
import { MicroserviceJobDTO } from '@dto/microserviceJob.dto';
import { SaveTargetDestination } from '@dto/targetDestination.dto';
import { CustomLink } from '@entity/customLink.entity';
import { Colors } from '@entity/colors.entity';
import { HostCfg } from '@entity/hostcfg.entity';
import { HostcfgRelation } from '@entity/hostcfgRelation.entity';
import { ItemProperty } from '@entity/itemProperty.entity';
import { ItemRelation } from '@entity/itemRelation.entity';
import { MailGroup } from '@entity/mailGroup.entity';
import { MicroserviceJobStatus } from '@entity/microserviceJobsStatus.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { AgentMapping } from '@entity/agentMapping.entity';
import { StorageMapping } from '@entity/storageMapping.entity';
import { TargetDestination } from '@entity/targetDestination.entity';
import { TargetDestinationHostcfg } from '@entity/targetDestinationHostcfg.entity';
import { Architecture, IHwType, ISubsystem } from '@xormon/service/architecture/Architecture';
import { In, IsNull, Not, Repository } from 'typeorm';
import { StorageGroupDevice } from '@entity/storageGroupDevice.entity';
import { Heatmap } from '@entity/heatmap.entity';
import { Top } from '@entity/top.entity';
import { MetricsWrapper } from '../metrics/MetricsWrapper';
import { getLinuxMappedIds, getLinuxMapping } from '../menu/menu/Linux';
import { URL } from '../menu/menu/URL';
import { AgentStatus } from '@dto/osAgent.dto';
import { Request } from 'express';
import { User } from '../users/User';
import { TaskStatus, TaskTypes } from '@const/taskQueue.constants';
import { TaskQueue } from '@entity/taskQueue.entity';
import { XormonException } from '@xormon/exception/xormon.exception';
import { ProxySync } from '@entity/proxySync.entity';
import { PROTO } from '@common/hostcfgs/hostcfgData.types';
import { RequestBuilder, RequestMethod } from '@xormon/request/request.builder';
import { ArchitectureService } from '../architecture/architecture.service';
import { addRootParent, isRootSubsystem, ObjectItemToArchItem } from '../metrics/Definitions';
import { Subsystem } from '@xormon/entity/subsystem.entity';
import { Item, Item as ItemInterface } from '@dto/architecture.dto';
import { pushCustomLinksToDestinations } from './CustomLinkProxySync';
import { PM } from "./PM";

@Injectable()
export class ConfigurationService {
  constructor(
    @InjectRepository(ItemProperty) private itemPropertiesRepository: Repository<ItemProperty>,
    @InjectRepository(HostCfg) private hostCfgRepository: Repository<HostCfg>,
    @InjectRepository(HostcfgRelation) private hostCfgRelationsRepository: Repository<HostcfgRelation>,
    @InjectRepository(MicroserviceJobStatus) private microservicesJobsStatusRepository: Repository<MicroserviceJobStatus>,
    @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
    @InjectRepository(ItemRelation) private itemRelationsRepository: Repository<ItemRelation>,
    @InjectRepository(AgentMapping) private agentMappingRepository: Repository<AgentMapping>,
    @InjectRepository(StorageMapping) private storageMappingRepository: Repository<StorageMapping>,
    @InjectRepository(TargetDestination) private targetDestinationRepository: Repository<TargetDestination>,
    @InjectRepository(TargetDestinationHostcfg) private targetDestinationHostcfgRepository: Repository<TargetDestinationHostcfg>,
    @InjectRepository(StorageGroupDevice) private storageGroupRepository: Repository<StorageGroupDevice>,
    @InjectRepository(Top) private topRepository: Repository<Top>,
    @InjectRepository(Heatmap) private heatmapRepository: Repository<Heatmap>,
    @InjectRepository(MailGroup) private mailGroupsRepository: Repository<MailGroup>,
    @InjectRepository(CustomLink) private customLinksRepository: Repository<CustomLink>,
    @InjectRepository(Subsystem) private subsystemsRepository: Repository<Subsystem>,
    @InjectRepository(Colors) private colorsRepository: Repository<Colors>,
    @InjectRepository(TaskQueue) private taskQueueRepository: Repository<TaskQueue>,
    @InjectRepository(ProxySync) private proxySyncRepository: Repository<ProxySync>,
    private readonly architectureService: ArchitectureService,
  ) { }

  async saveItemProperties(items: ItemProperty[]): Promise<number> {
    const insert = await this.itemPropertiesRepository.createQueryBuilder().insert().into(ItemProperty).values(items).orUpdate(['property_value'], ['item_id', 'property_name']).execute();
    return insert.generatedMaps.length;
  }

  async saveMicroservicesJobStatus(items: MicroserviceJobDTO): Promise<number> {
    const insert = await this.microservicesJobsStatusRepository.save(items);
    return insert.identification ? 1 : 0;
  }

  async getMicroservicesJobStatus(microservice: string, job: string, identification: string, pid: number) {
    return await this.microservicesJobsStatusRepository.findOneBy({
      microservice: microservice,
      job: job,
      identification: identification,
      pid: pid,
    });
  }

  async getMicroservicesJobsStatus(microservice?: string) {
    return microservice
      ? await this.microservicesJobsStatusRepository.findBy({ microservice: microservice })
      : await this.microservicesJobsStatusRepository.find();
  }

  async getMicroserviceJobStatus(ms: string, job: string, identification: string, pid: number) {
    return await this.microservicesJobsStatusRepository.findBy({
      microservice: ms,
      job: job,
      identification: identification,
      pid: pid
    })
  }

  async saveMicroserviceJobStatus(data: MicroserviceJobStatus[]): Promise<boolean> {
    try {
      await this.microservicesJobsStatusRepository.upsert(data, ['microservice', 'job', 'identification', 'pid']);
      return true;
    } catch (e) {
      console.error(e);
      return false;
    }
  }

  async updateHostcgDataUpdatedAt(hostcfg_id: string): Promise<void> {
    try {
      const hostcfg = await this.hostCfgRepository.findOneBy({ hostcfg_id: hostcfg_id });
      if (!hostcfg?.data_updated_at) {
        // first save
        PM.sendMessage('backend', {
          action: "refresh-top-menu"
        });
        PM.sendMessage('backend', {
          action: "refresh-menu"
        });
      }
      await this.hostCfgRepository.update({ hostcfg_id: hostcfg_id }, { data_updated_at: new Date(), updatedAt: () => '"updated_at"' });
    } catch (e) {
      console.error(`Failed to update hostcfg data updated at for ${hostcfg_id}: ${e}`);
    }
  }

  async getItemProperties(uuid: string, property_name: string): Promise<ItemProperty[]> {
    if (property_name) {
      return this.itemPropertiesRepository.findBy({ item_id: uuid, property_name: property_name });
    } else {
      return this.itemPropertiesRepository.findBy({ item_id: uuid });
    }
  }

  async getItemsProperties(uuids: string[], properties: string[]): Promise<ItemProperty[]> {
    return await this.itemPropertiesRepository.findBy({
      item_id: In(uuids),
      property_name: In(properties)
    })
  }

  async getPropertiesKey(uuid: string[]): Promise<string[]> {
    const properties = await this.itemPropertiesRepository
      .createQueryBuilder('itemProperty')
      .select('itemProperty.property_name', 'property_name')
      .distinct(true)
      .where('itemProperty.item_id IN (:...itemIds)', {
        itemIds: uuid
      })
      .getRawMany();

    return properties.map(property => property.property_name);
  }

  async checkObjectItemsByHWType(hw_type: string = null): Promise<ObjectItem> {
    return this.objectItemsRepository.findOneBy({ hw_type: hw_type });
  }

  async saveArchitecture(objectItems: ObjectItem[]): Promise<number> {
    //WIP idea for quicker saving of arch
    //const insert = await this.itemPropertiesRepository.createQueryBuilder().insert().into(ObjectItems).values(objectItems).orUpdate(['label'], ['item_id', 'label']).execute();
    //return insert.generatedMaps.length;

    const insert = await this.objectItemsRepository.save(objectItems);
    return insert.length;
  }

  async saveAgentMapping(agentMapping: AgentMapping[]): Promise<number> {
    const insert = await this.agentMappingRepository.save(agentMapping);
    return insert.length;
  }

  async saveStorageMapping(storageMapping: StorageMapping[]): Promise<number> {
    const insert = await this.storageMappingRepository.save(storageMapping);
    return insert.length;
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

  async saveItemRelations(itemRelations: ItemRelation[]): Promise<number> {
    const insert = await this.itemRelationsRepository.save(itemRelations);
    return insert.length;
  }

  async getClasses(active?: boolean) {
    return Architecture.getClasses();
  }

  async getHwTypes(active?: boolean): Promise<IHwType[]> {
    const hw_types = await Architecture.getHwTypes();
    const checks = await Promise.all(hw_types.map(ht => this.checkObjectItemsByHWType(ht.hw_type)));

    const hw_types_active: IHwType[] = [];
    for (let i = 0; i < hw_types.length; i++) {
      if (checks[i]) {
        hw_types[i].active = true;
        hw_types_active.push(hw_types[i]);
      }
    }

    return active ? hw_types_active : hw_types;
  }

  async getSubsystems(hw_type?: string): Promise<ISubsystem[]> {
    return hw_type ? Architecture.getSubsystems(hw_type) : Architecture.getSubsystems();
  }

  async getHwType(hw_type: string): Promise<IHwType> {
    return Architecture.getHwType(hw_type) ? Architecture.getHwType(hw_type) : null;
  }

  async getItemIds(): Promise<string[]> {
    return (await this.objectItemsRepository.find({ select: { item_id: true } })).map(item => item.item_id);
  }

  async getTargetDestinations(): Promise<TargetDestination[]> {
    return await this.targetDestinationRepository.find({
      relations: {
        _target_destination_hostcfgs: {
          _hostcfg: true
        }
      }
    });
  }

  async joinDestinationDevices(destination: SaveTargetDestination | string) {
    if (typeof destination === "string") {
      return (await this.hostCfgRepository.findBy(
        {
          hostcfg_id: In(
            await this.targetDestinationHostcfgRepository.findBy({ target_destination_id: destination })
          )
        }
      )).map(cfg => cfg.label).join(", ");
    }
    //null === ALL
    if (destination.hostcfg_ids === null) {
      return (await this.hostCfgRepository.find()).map(cfg => cfg.label).join(", ");
    }
    return (await this.hostCfgRepository.findBy({ hostcfg_id: In(destination.hostcfg_ids) })).map(cfg => cfg.label).join(", ");
  }

  async getTargetDestination(target_destination_id: string): Promise<TargetDestination> {
    return await this.targetDestinationRepository.findOne({
      relations: {
        _target_destination_hostcfgs: {
          _hostcfg: true
        }
      },
      where: {
        target_destination_id: target_destination_id
      }
    });
  }

  async saveTargetDestination(destination: SaveTargetDestination): Promise<TargetDestination> {
    const saved = await this.targetDestinationRepository.save({
      destination: destination.destination.split(":")[0],
      token: destination.token,
      port: destination.port,
      url: destination.url
    });
    if (destination.hostcfg_ids) {
      await this.targetDestinationHostcfgRepository.save(destination.hostcfg_ids.map(hostcfg => {
        return {
          target_destination_id: saved.target_destination_id,
          hostcfg_id: hostcfg
        }
      }))
    }
    return await this.targetDestinationRepository.findOne({
      relations: {
        _target_destination_hostcfgs: {
          _hostcfg: true
        }
      },
      where: {
        target_destination_id: saved.target_destination_id
      }
    })
  }

  async updateTargetDestination(target_destination_id: string, destination: SaveTargetDestination): Promise<TargetDestination> {
    let currentHostcfgs = (await this.targetDestinationHostcfgRepository.findBy({ target_destination_id: target_destination_id })).map((desti) => desti.hostcfg_id);
    if (currentHostcfgs.length === 0 && destination.hostcfg_ids.length) {
      currentHostcfgs = (await this.hostCfgRepository.find()).map(cfg => cfg.hostcfg_id);
    }
    const cfgsToDelete = destination.hostcfg_ids ? currentHostcfgs.filter((desti) => !destination.hostcfg_ids.includes(desti)) : [];

    if (destination.hostcfg_ids !== null) {
      await this.targetDestinationHostcfgRepository.delete({
        target_destination_id: target_destination_id,
        hostcfg_id: In(cfgsToDelete)
      });
    } else {
      await this.targetDestinationHostcfgRepository.delete({
        target_destination_id: target_destination_id
      });
    }
    if (cfgsToDelete.length > 0 && destination.url) {
      //await this.deleteMultipleCfgsOnTargetDestination(cfgsToDelete, destination);
    }
    if (destination.hostcfg_ids) {
      await this.targetDestinationHostcfgRepository.save(destination.hostcfg_ids.map(hostcfg => {
        return {
          hostcfg_id: hostcfg,
          target_destination_id: target_destination_id
        }
      }))
    }
    return (await this.targetDestinationRepository.save({
      target_destination_id: target_destination_id,
      hostcfg_ids: destination.hostcfg_ids,
      destination: destination.destination ? destination.destination.split(":")[0] : undefined,
      token: destination.token ? destination.token : undefined,
      port: destination.port ? destination.port : undefined,
      url: destination.url ? destination.url : undefined
    }));
  }

  async deleteHostcfgOnTargetDestination(hostcfg_id: string, desti: string, token: string): Promise<void> {
    console.log("deleting cfg on target destination with hostcfg_id:", hostcfg_id);
    new RequestBuilder(PROTO.HTTPS, `${desti}/api/configuration/v1/hostcfg/${hostcfg_id}`, RequestMethod.DELETE)
      .addAgent()
      .setHeaders({ Authorization: "Bearer " + token })
      .setRequestTimeout(5000)
      .processRequest()
  }

  async deleteMultipleCfgsOnTargetDestination(hostcfg_ids: string[], destination: SaveTargetDestination | TargetDestination): Promise<boolean> {
    let failedToDelete = false;
    const baseDestiUrl = destination.url.split("/dashboard")[0];
    const promiseArray = [];
    for (const id of hostcfg_ids) {
      //what if deleted before job to create hostcfg on desti ran, gonna leave the same error message for now
      promiseArray.push(this.deleteHostcfgOnTargetDestination(id, baseDestiUrl, destination.token));
    }
    for (const promise of promiseArray) {
      try {
        await promise;
      } catch (error) {
        console.error("Error deleting hostcfg on target destination", error);
        failedToDelete = true;
      }
    }
    return failedToDelete;
  }

  async deleteTargetDestination(target_destination_id: string): Promise<boolean> {
    return (await this.targetDestinationRepository.delete(target_destination_id)).affected === 1;
  }

  async getOSAgentStatus(request: Request, type: 'all' | 'linux' | 'as400' | 'windows' | 'solaris'| 'aix' | 'skytap' = 'all'): Promise<AgentStatus[]> {
    const typeTranslate = {
      'linux': ['Linux'],
      'as400': ['IBM i'],
      'windows': ['Windows / Hyper-V'],
      'solaris': ['Solaris (LDOM)', 'Solaris (Zone)', 'Solaris (CDOM)'],
      'aix': ['IBM Power', 'IBM Cloud'],
      'skytap': ['KCU (Skytap)'],
    }

    let servers = await this.objectItemsRepository.find({
      where: {
        hw_type: In(['linux', 'as400', 'windows', 'solaris']),
        subsystem: In(['server', 'cdom', 'osagent', 'osagent_zone']),
      }, relations: {
        properties: true,
        server_group_items: {
          _server_group: true
        }
      }
    });

    const user = await User.getUserByRequest(request);

    let agents: AgentStatus[] = [];
    servers.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    let ids = servers.map(item => item.item_id);
    const lastTimestamps = await (new MetricsWrapper([], ids)).getLastTimestamps();

    const mappedIds = await getLinuxMappedIds(true);
    const linuxMapping = await getLinuxMapping();

    // Solaris has no 'osagent' page: agent "Solaris_<id>_osagent" belongs either to LDOM/CDOM "Solaris_<id>" or is a standalone server
    const solarisDomainSubsystems: Record<string, string> = {};
    (await this.objectItemsRepository.find({
      select: { item_id: true, subsystem: true },
      where: { hw_type: 'solaris', subsystem: In(['ldom', 'cdom']) }
    })).forEach(item => solarisDomainSubsystems[item.item_id] = item.subsystem);

    for (const server of servers) {
      let url = "";
      if (server.hw_type === 'solaris' && server.subsystem === 'osagent') {
        const domainId = server.item_id.replace(/_osagent$/, '');
        url = solarisDomainSubsystems[domainId]
          ? URL.generate(server.hw_type, solarisDomainSubsystems[domainId], domainId)
          : URL.generate(server.hw_type, 'standalone', server.item_id);
      } else if (server.server_group_items && server.server_group_items[0]) {
        url = new URL().generateFromObject(server, undefined, undefined, user);
      } else {
        url = URL.generate(server.hw_type, server.subsystem, server.item_id);
      }
      let prefix = server.item_id.split('_');
      let agentType = "";

      if (prefix.length > 0 && prefix[0].toLowerCase() === 'linux') {
        agentType = "Linux";
      } else if (prefix.length > 0 && prefix[0].toLowerCase() === 'power') {
        agentType = "IBM Power"
      } else if (prefix.length > 0 && prefix[0].toLowerCase() === 'skytap') {
        agentType = "KCU (Skytap)"
      } else if (server.item_id.toLowerCase().startsWith("cloud_power_")) {
        agentType = "IBM Cloud"
      } else if (server.hw_type === 'windows') {
        agentType = "Windows / Hyper-V"
      } else if (server.hw_type === 'as400') {
        agentType = "IBM i"
      } else if (server.hw_type === 'solaris') {
        if (server.subsystem === 'osagent') {
          agentType = "Solaris (LDOM)";
        } else if (server.subsystem === 'osagent_zone') {
          agentType = "Solaris (Zone)";
        } else {
          agentType = "Solaris (CDOM)";
        }
      }

      let id = server.item_id;
      if (mappedIds.includes(server.item_id)) {
        const mapping = linuxMapping.find(item => item.agent_id === server.item_id);
        if (mapping) {
          const objectItem = await this.objectItemsRepository.findOne({ where: { item_id: mapping.item_id } });
          if (objectItem) {
            // Solaris zone_cdom has no own page, menu (ZonecdomFolder) links it to the zone page
            const pageType = objectItem.hw_type === 'solaris' && objectItem.subsystem === 'zone_cdom' ? 'zone' : objectItem.subsystem;
            const newURL = URL.generate(objectItem.hw_type, pageType, objectItem.item_id);
            id = objectItem.item_id;
            url = newURL;
          }
        }
      }
      const versionProp = server.properties.find(property => property.property_name === 'version');
      if (server.hw_type === 'solaris' && !versionProp) {
        continue;
      }
      const ipAddressProp = server.properties.find(property => property.property_name === 'ip_address');
      let agent: AgentStatus = {
        server: server.label,
        agent_type: agentType,
        version: versionProp ? versionProp.property_value : ' ',
        timestamp: lastTimestamps[server.item_id] ? new Date(lastTimestamps[server.item_id]).getTime() / 1000 : null,
        ip_address: ipAddressProp ? ipAddressProp.property_value : ' ',
        url: url,
        uuid: server.item_id,
      };

      if (type === 'all') {
        agents.push(agent);
      } else {
        if (typeTranslate[type].includes(agentType)) {
          agents.push(agent);
        }
      }
    }

    return agents;
  }

  public async pushTaskToQueue(task: TaskTypes) {

    const jobMap = {
      [TaskTypes.HEATMAP_STOR]: {
        taskType: TaskTypes.HEATMAP_STOR,
        taskLabel: 'Storage heatmap reload',
        taskName: "reloadHeatmap",
        priority: 16
      },
      [TaskTypes.HEATMAP_SAN]: {
        taskType: TaskTypes.HEATMAP_SAN,
        taskLabel: 'SAN heatmap reload',
        taskName: "reloadSanHetmap",
        priority: 16
      },
      [TaskTypes.HEATMAP_LAN]: {
        taskType: TaskTypes.HEATMAP_LAN,
        taskLabel: 'LAN heatmap reload',
        taskName: "reloadLanHetmap",
        priority: 16
      },
      [TaskTypes.HEATMAP_VIRTUALIZATION]: {
        taskType: TaskTypes.HEATMAP_VIRTUALIZATION,
        taskLabel: 'Virtualization & Container & Cloud heatmap reload',
        taskName: "reloadComputedHeatmap",
        priority: 16
      },
      [TaskTypes.HEATMAP_CAPACITY]: {
        taskType: TaskTypes.HEATMAP_CAPACITY,
        taskLabel: 'Storage capacity heatmap reload',
        taskName: "reloadStorCapacityHeatmap",
        priority: 16
      },
      [TaskTypes.TOP]: {
        taskType: TaskTypes.TOP,
        taskLabel: 'TOP reload',
        taskName: "top",
        priority: 16
      },
    }

    if (!jobMap[task]) {
      throw new XormonException("Task not found", 404);
    }

    const job = jobMap[task];

    return await this.taskQueueRepository.save({
      type: job.taskType,
      status: TaskStatus.PENDING,
      priority: job.priority
    });
  }

  public async getProxySync(): Promise<ProxySync[]> {
    return await this.proxySyncRepository.find();
  }

  public async getTargetDestinationsByHostcfg(hostcfg_id: string): Promise<TargetDestination[]> {
    const globalDestinations = await this.targetDestinationRepository.findBy({
      target_destination_id: Not(
        In(
          (await this.targetDestinationHostcfgRepository.find())
            .map(destinationHostcfg => destinationHostcfg.target_destination_id)
        )
      )
    });
    const hostcfgDestinations = await this.targetDestinationHostcfgRepository.find({
      where: { hostcfg_id: hostcfg_id },
      relations: {
        _target_destination: true
      }
    });

    return [...globalDestinations, ...hostcfgDestinations.map(destination => destination._target_destination)];
  }

  public syncCustomLinksForHostcfg(hostcfg_id: string | null | undefined): void {
    if (!hostcfg_id) {
      return;
    }

    Promise.all([
      this.customLinksRepository.find({ where: { hostcfg_id } }),
      this.getTargetDestinationsByHostcfg(hostcfg_id),
    ])
      .then(([links, destinations]) => pushCustomLinksToDestinations(hostcfg_id, links, destinations))
      .catch(error => console.error(`[CustomLinkProxySync] Failed to sync custom links for hostcfg ${hostcfg_id}`, error));
  }

  private resolveCustomLinkItem(link: CustomLink, expectedItemId?: string): ObjectItem | undefined {
    if (link._item) {
      return link._item;
    }

    const hostcfgItems = link._hostcfg?.relations
      ?.map((relation) => relation._item)
      .filter((item): item is ObjectItem => !!item);

    if (!hostcfgItems || hostcfgItems.length < 1) {
      return undefined;
    }

    if (!expectedItemId) {
      return hostcfgItems[0];
    }

    return hostcfgItems.find(item => item.item_id === expectedItemId) ?? hostcfgItems[0];
  }

  async getAllLinks(itemId: string | null): Promise<any> {
    const customLinks = await this.customLinksRepository.find({
      relations: {
        _item: {
          parents: true,
        },
      }
    });

    const subsystems = await this.subsystemsRepository.find();
    const hostcfgsWithoutItemId = [...new Set(customLinks
      .filter(link => link.item_id === null)
      .map(hostcfgLink => hostcfgLink.hostcfg_id)
      .filter((hostcfg_id): hostcfg_id is string => !!hostcfg_id))];

    if (hostcfgsWithoutItemId.length > 0) {
      await Promise.all(
        hostcfgsWithoutItemId.map(async (hostcfg_id) => {
          const rootParentForHostCfg = await this.getRootParentByHostcfgId(hostcfg_id);
          if (!rootParentForHostCfg?.item_id) {
            return;
          }

          return this.customLinksRepository.update(
            { hostcfg_id, item_id: IsNull() },
            { item_id: rootParentForHostCfg.item_id },
          );
        }),
      );
    }

    const afterUpdateHostcfgs = await this.customLinksRepository.find({
      relations: {
        _item: {
          parents: true,
        },
      }
    });

    const customLinksByItemId = afterUpdateHostcfgs.reduce((acc, link) => {
      if (!link.item_id) {
        return acc;
      }

      if (!acc[link.item_id]) {
        acc[link.item_id] = [];
      }

      acc[link.item_id].push(link);
      return acc;
    }, {} as Record<string, CustomLink[]>);

    const objectItems = await this.objectItemsRepository.find({
      relations: {
        parents: {
          _parent: true
        },
        hw_type_entity: true,
        custom_links: true
      }, where: {
        item_id: In(afterUpdateHostcfgs.map(item => item.item_id))
      }
    });

    const objectItemsArch = objectItems.map(item => {
      if (!item) {
        return null;
      }
      const result = {
        item_id: item.item_id,
        label: item.label,
        subsystem: item.subsystem,
        hw_type: item.hw_type,
        _hw_type: {
          label: item.hw_type_entity ? item.hw_type_entity.label : undefined
        },
        class: item.hw_type_entity ? item.hw_type_entity.class : undefined,
        parents: this.hasParents(item.parents)
          ? ObjectItemToArchItem(item.parents.filter(parent => parent._parent !== null && parent._parent !== undefined).map(parent => parent._parent))
          : undefined,
        custom_links: item.custom_links
      };
      return result;
    });

    const objectItemsArchWithParents = addRootParent(objectItemsArch);

    const itemsWithRootParent = objectItemsArchWithParents.map(item => {
      if (item.custom_links.length > 0) {
        item.custom_links = item.custom_links.map(({ hostcfg_id, ...rest }: any) => rest);
      }
      return this.buildItemLinkEntry(item);
    });

    if (itemId) {
      let itemWithRootParent = itemsWithRootParent.find(item => item.item_id === itemId);

      if (!itemWithRootParent) {
        const objectItem = await this.objectItemsRepository.findOne({
          relations: {
            parents: { _parent: true },
            hw_type_entity: true,
          },
          where: { item_id: itemId },
        });

        if (!objectItem) {
          return null;
        }

        const [archItem] = addRootParent([{
          item_id: objectItem.item_id,
          label: objectItem.label,
          subsystem: objectItem.subsystem,
          hw_type: objectItem.hw_type,
          _hw_type: {
            label: objectItem.hw_type_entity ? objectItem.hw_type_entity.label : undefined
          },
          class: objectItem.hw_type_entity ? objectItem.hw_type_entity.class : undefined,
          parents: this.hasParents(objectItem.parents ?? [])
            ? ObjectItemToArchItem((objectItem.parents ?? []).filter(parent => parent._parent !== null && parent._parent !== undefined).map(parent => parent._parent) as ObjectItem[])
            : undefined,
          custom_links: [],
        }]);

        itemWithRootParent = this.buildItemLinkEntry(archItem);
      }

      itemWithRootParent.show_custom_links_config = this.resolveShowCustomLinksConfig(subsystems, itemWithRootParent.hw_type, itemWithRootParent.subsystem);
      return itemWithRootParent;
    }

    return itemsWithRootParent.map(item => ({
      ...item,
      show_custom_links_config: this.resolveShowCustomLinksConfig(subsystems, item.hw_type, item.subsystem),
    }));
  }

  hasParents = (relations: ItemRelation[]): boolean => {
    return relations && relations.length && relations[0]._parent !== null && relations[0]._parent !== undefined;
  };

  private resolveShowCustomLinksConfig(subsystems: Subsystem[], hw_type?: string, subsystem?: string): boolean {
    return subsystems.find(elem => elem.hw_type === hw_type && elem.subsystem === subsystem)?.properties?.customLinks ?? false;
  }

  private buildItemLinkEntry(item: any) {
    return {
      item_id: item.item_id,
      label: item.label,
      subsystem: item.subsystem,
      hw_type: item.hw_type,
      class: item.class,
      url: URL.generate(item.hw_type, item.subsystem, item.item_id),
      root_parent_url: item.root_parent ? URL.generate(item.hw_type, item.root_parent.subsystem, item.root_parent.item_id) : undefined,
      root_parent: item.root_parent ? {
        item_id: item.root_parent?.item_id,
        label: item.root_parent?.label,
        subsystem: item.root_parent?.subsystem,
        hw_type: item.root_parent?.hw_type,
        class: item.class,
      } : undefined,
      custom_links: item.custom_links,
      show_custom_links_config: false,
    };
  }

  public async getRootParentsByHostcfgId(hostcfg_id: string): Promise<Item[]> {
    await this.assertHostcfgExists(hostcfg_id);

    const hostcfgRelations = await this.hostCfgRelationsRepository.find({
      where: { hostcfg_id },
      relations: {
        _item: {
          parents: {
            _parent: true,
          },
          hw_type_entity: true,
        },
      },
    });

    const items = hostcfgRelations
      .map((relation) => relation._item)
      .filter((item): item is ObjectItem => !!item);

    if (items.length < 1) {
      return [];
    }

    const rootedItems = addRootParent(ObjectItemToArchItem(items));

    return rootedItems
      .map((item) => item.root_parent ?? (isRootSubsystem(item.hw_type, item.subsystem) ? item : undefined))
      .filter((parent): parent is Item => !!parent)
      .filter((parent, index, arr) => arr.findIndex((candidate) => candidate.item_id === parent.item_id) === index);
  }

  public async getRootParentByHostcfgId(hostcfg_id: string): Promise<Item | null> {
    const rootParents = await this.getRootParentsByHostcfgId(hostcfg_id);
    return rootParents[0] ?? null;
  }

  private mapCustomLink(link: CustomLink, expectedItemId?: string): ItemCustomLink | null {
    const sourceItem = this.resolveCustomLinkItem(link, expectedItemId);
    const item = sourceItem ? addRootParent(ObjectItemToArchItem([sourceItem]))[0] : undefined;
    if (!item || !link.url) {
      return null;
    }

    const itemUrl = URL.generate(item.hw_type, item.subsystem, item.item_id);
    const rootParentUrl = item.root_parent
      ? URL.generate(item.hw_type, item.root_parent.subsystem, item.root_parent.item_id)
      : itemUrl;

    return {
      id: link.id,
      label: link.label,
      url: link.url,
      color: link.color,
      newTab: !!link.newTab,
      item: {
        item_id: item.item_id,
        label: item.label,
        hw_type: item.hw_type,
        class: item.class,
        subsystem: item.subsystem,
        root_parent: item.root_parent,
        url: itemUrl,
        root_parent_url: rootParentUrl,
      },
    };
  }

  private async assertItemExists(itemId: string): Promise<void> {
    const item = await this.architectureService.getItemWithParents(itemId);
    if (!item) {
      throw new XormonException('Item not found', HttpStatus.NOT_FOUND);
    }
  }

  private async assertHostcfgExists(hostcfgId: string): Promise<void> {
    const hostcfg = await this.hostCfgRepository.findOneBy({ hostcfg_id: hostcfgId });
    if (!hostcfg) {
      throw new XormonException('Hostcfg not found', HttpStatus.NOT_FOUND);
    }
  }

  private async validateCustomLinkTarget(target: { item_id?: string; hostcfg_id?: string; }): Promise<void> {
    const hasItem = !!target.item_id;
    const hasHostcfg = !!target.hostcfg_id;

    if (hasItem === hasHostcfg) {
      throw new XormonException('Exactly one of item_id or hostcfg_id must be provided', HttpStatus.BAD_REQUEST);
    }

    if (target.item_id) {
      await this.assertItemExists(target.item_id);
    }
    if (target.hostcfg_id) {
      await this.assertHostcfgExists(target.hostcfg_id);
    }
  }

  private async loadCustomLinks(itemId?: string): Promise<CustomLink[]> {
    let where: { item_id: string; } | { hostcfg_id: any; } | Array<{ item_id: string; } | { hostcfg_id: any; }> | undefined = undefined;

    if (itemId) {
      const hostcfgIds = (await this.hostCfgRelationsRepository.findBy({ item_id: itemId })).map(relation => relation.hostcfg_id);
      where = hostcfgIds.length > 0
        ? [{ item_id: itemId }, { hostcfg_id: In(hostcfgIds) }]
        : { item_id: itemId };
    }

    return this.customLinksRepository.find({
      relations: {
        _item: {
          parents: { _parent: true },
          hw_type_entity: true,
        },
        _hostcfg: {
          relations: {
            _item: {
              parents: { _parent: true },
              hw_type_entity: true,
            },
          },
        },
      },
      where,
      order: { label: 'ASC' },
    });
  }

  async getCustomLinks(itemId?: string): Promise<ItemCustomLink[]> {
    if (itemId) {
      await this.assertItemExists(itemId);
    }

    return (await this.loadCustomLinks(itemId))
      .map(link => this.mapCustomLink(link, itemId))
      .filter((link): link is ItemCustomLink => link !== null);
  }

  async createCustomLink(body: CreateCustomLinkDTO): Promise<ItemCustomLink> {
    await this.validateCustomLinkTarget(body);

    const link = await this.customLinksRepository.save({
      item_id: body.item_id,
      hostcfg_id: body.hostcfg_id,
      label: body.label,
      url: body.url,
      color: body.color,
      newTab: body.newTab ?? false,
    });

    const saved = await this.customLinksRepository.findOne({
      where: { id: link.id },
      relations: {
        _item: {
          parents: {
            _parent: true
          },
          hw_type_entity: true,
          hostcfg_relations: true,
        },
        _hostcfg: {
          relations: {
            _item: {
              parents: {
                _parent: true },
                hw_type_entity: true
              }
            }
          },
      },
    });

    const resolvedHostcfgId = saved?._item.hostcfg_relations[0]?.hostcfg_id ?? null;
    await this.customLinksRepository.update({ id: link.id }, { hostcfg_id: resolvedHostcfgId });
    this.syncCustomLinksForHostcfg(resolvedHostcfgId);

    const mapped = saved ? this.mapCustomLink(saved) : null;
    if (!mapped) {
      throw new XormonException('Failed to create custom link', HttpStatus.INTERNAL_SERVER_ERROR);
    }

    return mapped;
  }

  async updateCustomLink(id: string, body: Omit<UpdateCustomLinkDTO, 'id'>): Promise<ItemCustomLink> {
    const existing = await this.customLinksRepository.findOne({
      where: { id },
      relations: {
        _item: { parents: { _parent: true }, hw_type_entity: true },
        _hostcfg: { relations: { _item: { parents: { _parent: true }, hw_type_entity: true } } },
      },
    });

    if (!existing) {
      throw new XormonException('Custom link not found', HttpStatus.NOT_FOUND);
    }

    const previousHostcfgId = existing.hostcfg_id;

    if (body.item_id && body.hostcfg_id) {
      throw new XormonException('Only one target is allowed for custom link update', HttpStatus.BAD_REQUEST);
    }

    if (body.item_id && body.item_id !== existing.item_id) {
      await this.assertItemExists(body.item_id);
      existing.item_id = body.item_id;
      existing.hostcfg_id = null;
    }
    if (body.hostcfg_id && body.hostcfg_id !== existing.hostcfg_id) {
      await this.assertHostcfgExists(body.hostcfg_id);
      existing.hostcfg_id = body.hostcfg_id;
      existing.item_id = null;
    }
    if (body.label !== undefined) existing.label = body.label;
    if (body.url !== undefined) existing.url = body.url;
    if (body.color !== undefined) existing.color = body.color;
    if (body.newTab !== undefined) existing.newTab = body.newTab;

    await this.customLinksRepository.save(existing);

    const updated = await this.customLinksRepository.findOne({
      where: { id },
      relations: {
        _item: { parents: { _parent: true }, hw_type_entity: true },
        _hostcfg: { relations: { _item: { parents: { _parent: true }, hw_type_entity: true } } },
      },
    });

    const mapped = updated ? this.mapCustomLink(updated) : null;
    if (!mapped) {
      throw new XormonException('Failed to update custom link', HttpStatus.INTERNAL_SERVER_ERROR);
    }

    this.syncCustomLinksForHostcfg(previousHostcfgId);
    if (updated.hostcfg_id !== previousHostcfgId) {
      this.syncCustomLinksForHostcfg(updated.hostcfg_id);
    }

    return mapped;
  }

  async updateCustomLinksByItem(item_id: string, body: Omit<UpdateCustomLinkDTO, 'id'> | Omit<UpdateCustomLinkDTO, 'id'>[]): Promise<ItemCustomLink[]> {
    await this.assertItemExists(item_id);

    const links = Array.isArray(body) ? body : [body];
    for (const link of links) {
      if (!link.label || !link.url || !link.color) {
        throw new XormonException('Label, url and color are required for each custom link', HttpStatus.BAD_REQUEST);
      }
    }

    const itemHostcfgRelation = await this.hostCfgRelationsRepository.findOne({ where: { item_id } });
    const resolvedHostcfgId = itemHostcfgRelation?.hostcfg_id ?? null;

    const result = await this.customLinksRepository.manager.transaction(async (manager) => {
      const customLinksRepository = manager.getRepository(CustomLink);

      await customLinksRepository.delete({ item_id });

      const createdLinks: ItemCustomLink[] = [];
      for (const link of links) {
        const created = await customLinksRepository.save({
          item_id,
          hostcfg_id: null,
          label: link.label,
          url: link.url,
          color: link.color,
          newTab: link.newTab ?? false,
        });

        const saved = await customLinksRepository.findOne({
          where: { id: created.id },
          relations: {
            _item: {
              parents: {
                _parent: true
              },
              hw_type_entity: true,
              hostcfg_relations: true,
            },
            _hostcfg: {
              relations: {
                _item: {
                  parents: {
                    _parent: true
                  },
                  hw_type_entity: true,
                },
              },
            },
          },
        });

        const updated = await customLinksRepository.update(
          { id: created.id },
          { hostcfg_id: saved?._item.hostcfg_relations[0]?.hostcfg_id ?? null },
        );
        if (!updated.affected) {
          throw new XormonException('Failed to update custom link hostcfg_id', HttpStatus.INTERNAL_SERVER_ERROR);
        }

        const mapped = saved ? this.mapCustomLink(saved) : null;
        if (!mapped) {
          throw new XormonException('Failed to update custom links by item', HttpStatus.INTERNAL_SERVER_ERROR);
        }

        createdLinks.push(mapped);
      }

      return createdLinks;
    });

    this.syncCustomLinksForHostcfg(resolvedHostcfgId);

    return result;
  }

  async updateCustomLinksByHostcfg(hostcfg_id: string, body: CustomLinkUpsertDTO | CustomLinkUpsertDTO[]): Promise<ItemCustomLink[]> {
    await this.assertHostcfgExists(hostcfg_id);

    const links = Array.isArray(body) ? body : [body];
    for (const link of links) {
      if (!link.label || !link.url || !link.color) {
        throw new XormonException('Label, url and color are required for each custom link', HttpStatus.BAD_REQUEST);
      }
    }

    const result = await this.customLinksRepository.manager.transaction(async (manager) => {
      const customLinksRepository = manager.getRepository(CustomLink);

      await customLinksRepository.delete({ hostcfg_id });

      if (links.length < 1) {
        return [];
      }

      const createdLinks: ItemCustomLink[] = [];
      for (const link of links) {
        const created = await customLinksRepository.save({
          item_id: null,
          hostcfg_id,
          label: link.label,
          url: link.url,
          color: link.color,
          newTab: link.newTab ?? false,
        });

        const saved = await customLinksRepository.findOne({
          where: { id: created.id },
          relations: {
            _item: {
              parents: {
                _parent: true,
              },
              hw_type_entity: true,
            },
            _hostcfg: {
              relations: {
                _item: {
                  parents: {
                    _parent: true,
                  },
                  hw_type_entity: true,
                },
              },
            },
          },
        });

        const mapped = saved ? this.mapCustomLink(saved) : null;
        if (mapped) {
          createdLinks.push(mapped);
        }
      }

      return createdLinks;
    });

    this.syncCustomLinksForHostcfg(hostcfg_id);

    return result;
  }

  async deleteCustomLink(id: string): Promise<ItemCustomLink> {
    const existing = await this.customLinksRepository.findOne({
      where: { id },
      relations: {
        _item: { parents: { _parent: true }, hw_type_entity: true },
        _hostcfg: { relations: { _item: { parents: { _parent: true }, hw_type_entity: true } } },
      },
    });

    if (!existing) {
      throw new XormonException('Custom link not found', HttpStatus.NOT_FOUND);
    }

    await this.customLinksRepository.delete({ id });

    const mapped = this.mapCustomLink(existing);
    if (!mapped) {
      throw new XormonException('Failed to delete custom link', HttpStatus.INTERNAL_SERVER_ERROR);
    }

    this.syncCustomLinksForHostcfg(existing.hostcfg_id);

    return mapped;
  }

  async getCustomLinkColors(): Promise<Colors[]> {
    return await this.colorsRepository.find({
      order: { color: 'ASC' },
    });
  }

  async createCustomLinkColor(color: string, description?: string | null): Promise<Colors> {
    await this.colorsRepository.deleteAll();
    const [created] = await this.createCustomLinkColors([{ color, description }]);
    return created;
  }

  async createCustomLinkColors(body: CreateCustomLinkColorDTO[]): Promise<Colors[]> {
    await this.colorsRepository.deleteAll();
    return await this.colorsRepository.save(body);
  }

  async updateCustomLinkColor(id: string, color: string, description?: string | null): Promise<Colors> {
    await this.colorsRepository.deleteAll();
    const [updated] = await this.updateCustomLinkColors([{ id, color, description }]);
    return updated;
  }

  async updateCustomLinkColors(body: UpdateCustomLinkColorDTO[]): Promise<Colors[]> {
    /* if (body.some(item => !item.id)) {
      throw new XormonException('Color id is required', HttpStatus.BAD_REQUEST);
    } */
    await this.colorsRepository.deleteAll();

    return await this.colorsRepository.save(body);
  }

  async deleteCustomLinkColor(id: string): Promise<Colors> {
    const existing = await this.colorsRepository.findOneBy({ id });
    if (!existing) {
      throw new XormonException('Color not found', HttpStatus.NOT_FOUND);
    }

    await this.colorsRepository.delete({ id });
    return existing;
  }

  public async getAllHostcfgIds(): Promise<string[]> {
    return (await this.hostCfgRepository.find()).map(cfg => cfg.hostcfg_id);
  }

}
