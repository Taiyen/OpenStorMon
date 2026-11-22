import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE, TEXT_STYLE_CLASS, GRAPH_INTERVAL, TABLE_STYLE_CLASS } from '@const/pageResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@dto/menuResponse.dto';
import { ChartType, FourGraphBox, MultiGraphBox, Metric, Page, Tab, MetricAggregate, TextBox, MenuFormPageItem, SingleGraphBox, TopologyRequestBox, HtmlTextBox, LogRequestBox, GraphBaseInterval, GraphInterval, TopologyRequestItem, HealthCheckBox, PerformanceBox, GraphTableProperty, GraphTablePropertyItem, ProcessSnapshotBox } from '@dto/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemProperty } from '@entity/itemProperty.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { AgentMapping } from '@entity/agentMapping.entity';
import { Color } from '@const/color.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants';
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { ITableColumn, Table } from './Table';
import { URL } from './URL';
import { GraphBuilder } from './GraphBuilder';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { ItemPropertiesWrapper } from '@xormon/service/configuration/ItemPropertiesWrapper';
import { Heatmap } from './Heatmap';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { Request } from 'express';
import { Any, FindManyOptions, ILike, In, IsNull, MoreThan, Not } from 'typeorm';
import { IMetric, Item } from '@dto/architecture.dto';
import { ISubsystem } from '@xormon/service/architecture/Architecture';
import { ApplicationTasksPage } from './Xormon';
import { LsDiskLineT } from './Power';
import { getGroupFoldersMenu, UniversalGroupAbstractFolder, UniversalGroupAbstractPage } from './AbstractMenu';
import { ServerGroup } from '@entity/serverGroup.entity';
import { ServerGroupItems } from '@entity/serverGroupItems.entity';
import { User } from '@xormon/service/users/User';
import { Top } from './Top';
import { Mapping } from './Mapping';
import { Summary } from './Summary';
import { Topology } from './Topology';
import { License } from '@xormon/config/License';
import { LogWrapper } from './LogWrapper';
import { StorageMapping } from '@entity/storageMapping.entity';
import { CustomTop } from './CustomTop';
import { LogAix } from '@entity/logAix.entity';
import { Advisor } from '@xormon/service/menu/menu/Advisor';
import { Status } from "@dto/healthStatus.dto";
import { STATUS } from "@const/healthStatus.constants";
import { HealthStatus as HealthStatusEntity, StatusType } from "@entity/healthStatus.entity";
import { HealthStatus } from "./HealthStatus";
import { MPDefault, MetricWithDefault, TabFactory, TabOptions } from "./TabFactory";
import { ItemRelation } from "@entity/itemRelation.entity";
import type { HasPerformanceIngredients } from '../MenuHandler';
import { ProcessSnapshot } from "@entity/processSnapshot.entity";

export const mergeAgentTabs = (tabs: Tab[], agentTabs: Tab[]): Tab[] => {
  // remove os agent summary
  agentTabs = agentTabs.filter(tab => !tab.title.includes("Summary"));

  // merge tabs
  for (const tab of agentTabs) {
    const sourceTab = tabs.find(t => t.title === tab.title);
    if (sourceTab) {
      if (sourceTab.title === 'Volumes') {
        // skip volumes tab, source tab already has
        continue;
      }
      if (sourceTab.title === 'Topology') {
        // merge topologies
        const agentTopologyBox = tab.content?.filter(c => c.type === BOX_TYPE.TopologyRequestBox).map(c => c as TopologyRequestBox)[0];
        const pageTopologyBox = sourceTab.content?.filter(c => c.type === BOX_TYPE.TopologyRequestBox).map(c => c as TopologyRequestBox)[0];
        if (agentTopologyBox && pageTopologyBox) {
          for (const topologyIndex in agentTopologyBox.topologies) {
            const topology = agentTopologyBox.topologies[topologyIndex];
            if (pageTopologyBox.topologies && pageTopologyBox.topologies?.find(t => t.type === topology.type) == undefined) {
              pageTopologyBox.topologies.push(topology);
            }
          }
        }
      } else if (sourceTab.subTabs && tab.subTabs) {
        sourceTab.subTabs.push(...tab.subTabs.map(subTab => {
          return {
            ...subTab,
            title: sourceTab.subTabs.find(t => t.title === subTab.title) !== undefined
              ? subTab.title + ' OS'
              : subTab.title
          };
        }));
      } else if (!sourceTab.subTabs && tab.subTabs) {
        // merge subtabs into source tab
        sourceTab.subTabs = [
          Object.assign({}, sourceTab),
          ...tab.subTabs.map(subTab => {
            return {
              ...subTab,
              title: subTab.title === sourceTab.title
                ? subTab.title + ' OS'
                : subTab.title
            };
          })];
        sourceTab.content = [];
      } else if (!sourceTab.subTabs && !tab.subTabs) {
        // merge tabs into subtabs
        sourceTab.subTabs = [
          Object.assign({}, sourceTab), {
            ...tab,
            title: tab.title + ' OS',
          }
        ];
        sourceTab.content = [];
      }
      //} else {
      //  data.data.tabs.push({
      //    ...tab,
      //    title: tab.title + ' OS',
      //  })
    } else {
      tabs.push(tab);
    }
  }

  return tabs;
};

export const getLinuxGpuAgents = async (): Promise<Set<string>> => {
  const rels = await getDataSource().getRepository(ItemRelation).findBy({
    _parent: {
      hw_type: 'linux',
      subsystem: 'server'
    },
    _child: {
      hw_type: 'gpu'
    }
  });
  return new Set(rels.map(rel => rel.parent));
};

const psiHelp = {
  text: 'How it works?',
  url: 'https://xormon.com/Linux-pressure.php',
};

export const getDatabaseAgent = async (dbItemId: string): Promise<ObjectItem> => {
  const dbProperties = await getDataSource().getRepository(ItemProperty).findBy({
    item_id: dbItemId,
    property_name: In(['ip_address', 'hostname'])
  });

  if (dbProperties.length < 1) {
    return null;
  }

  const ipAddress = dbProperties.find((p) => p.property_name === 'ip_address')?.property_value;
  const hostname = dbProperties.find((p) => p.property_name === 'hostname')?.property_value;

  const agent = await getDataSource().getRepository(ObjectItem).findOne({
    relations: {
      properties: true,
    },
    where: {
      properties: [{
        property_name: 'ip_address',
        property_value: ipAddress
      }, {
        property_name: 'hostname',
        property_value: hostname
      }],
      hw_type: 'linux',
      subsystem: 'server',
    },
  });

  return agent ?? null;
};

export const getLinuxMapping = async (): Promise<AgentMapping[]> => {
  return await getDataSource().getRepository(AgentMapping).find();
};

export const getLinuxMappedIds = async (linuxId?: boolean): Promise<string[]> => {
  return (await getDataSource().getRepository(AgentMapping).find())
    .map(mapping => linuxId ? mapping.agent_id : mapping.item_id);
};

export const getLinuxMappedItemsMap = async (where: FindManyOptions<AgentMapping> = undefined): Promise<Record<string, ObjectItem>> => {
  const mappings = await getDataSource().getRepository(AgentMapping).find(where);
  //console.log("mappings:", mappings);
  const itemIds = mappings.map(mapping => mapping.item_id);
  //console.log("itemIds:", itemIds);
  const items = await getDataSource().getRepository(ObjectItem).findBy({ item_id: Any(itemIds) });
  //console.log("items:", items);
  const mapIds: Record<string, string> = {};
  for (const mapping of mappings) {
    mapIds[mapping.item_id] = mapping.agent_id;
  }
  const mapItems: Record<string, ObjectItem> = {};
  for (const item of items) {
    mapItems[mapIds[item.item_id]] = item;
  }
  return mapItems;
};

export const getLinuxExcludedIds = async (): Promise<string[]> => {
  let excluded = await getLinuxMappedIds(true);
  const selfMonitoringServer = await getSelfMonitoringAgent();
  if (selfMonitoringServer) {
    excluded.push(selfMonitoringServer.item_id);
  }
  return excluded;
};

export const getLinuxCustomGroupMetrics = (): { [subsystem: string]: Partial<IMetric>[]; } => {
  return {
    server: [
      {
        ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'linux', 'server', 'mem_used')
      }
    ],
    lan: [
      {
        ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'linux', 'lan', 'recv_bytes')
      },
      {
        ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'linux', 'lan', 'trans_bytes')
      }
    ],
    san: [
      {
        ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'linux', 'san', 'recv_bytes')
      },
      {
        ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'linux', 'san', 'trans_bytes')
      },
      {
        ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'linux', 'san', 'iops_in')
      },
      {
        ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'linux', 'san', 'iops_out')
      }
    ],
  };
};

export const getLinuxCustomGroupSubsystems = (): ISubsystem[] => {
  return [
    {
      subsystem: 'server',
      label: 'Server'
    },
    {
      subsystem: 'lan',
      label: 'Interface'
    },
    {
      subsystem: 'san',
      label: 'Interface'
    }
  ];
};

export const getLinuxMappedChildren = async (itemIds: string[], subsystem: string): Promise<Item[]> => {
  return (await getDataSource().getRepository(ObjectItem).find({
    where: {
      subsystem: subsystem,
      parents: {
        parent: In(itemIds)
      }
    },
    relations: {
      parents: true
    }
  })).map(item => {
    return {
      item_id: item.item_id,
      label: item.label
    };
  });
};

export const getLinuxServers = async (itemIds: string[]): Promise<Item[]> => {
  return (await getDataSource().getRepository(ObjectItem).findBy({
    item_id: In(itemIds)
  })).map(item => {
    return {
      item_id: item.item_id,
      label: item.label
    };
  });
};

export const getSelfMonitoringAgent = async (): Promise<ObjectItem> => {
  return await getDataSource().getRepository(ObjectItem).findOne({
    relations: {
      properties: true
    },
    where: {
      hw_type: 'linux',
      subsystem: 'server',
      properties: {
        property_name: 'selfmonitoring',
        property_value: "yes"
      }
    },
    order: {
      updatedAt: "DESC"
    }
  });
};

// menu folders
export class LinuxFolder extends UniversalGroupAbstractFolder {
  hwType: string = 'linux';
  children?: Array<MenuItem>;
  agentMappingRepository = getDataSource().getRepository(AgentMapping);
}

export class LinuxSubsystemFolder extends LinuxFolder {
  subsystem: string;
  itemId: string;

  constructor(itemId?: string) {
    super();
    if (itemId !== null) {
      this.itemId = itemId;
    }
  }
}

export class LinuxRootFolder extends LinuxFolder {

  serverGroupsRepository = getDataSource().getRepository(ServerGroup);
  serverGroupItemsRepository = getDataSource().getRepository(ServerGroupItems);

  async getChildren(request?: Request) {
    let menuItems = [];

    let subsystem = 'server';
    let servers = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: subsystem,
      item_id: Not(In((await getLinuxExcludedIds())))
    });
    const server_ids = servers.map((item) => item.item_id);
    const mappings = await this.agentMappingRepository.findBy({ agent_id: In(server_ids) });
    const mapped_server_ids = mappings.map((mapping) => mapping.agent_id);
    servers = servers.filter(item => !item.item_id.startsWith("nohmc_") && !mapped_server_ids.includes(item.item_id));
    if (servers.length >= 1) {
      menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
      menuItems.push(new MenuLink('Totals', this.hwType + '/totals', 'totals'));
      menuItems.push(new MenuLink('Advisor', this.hwType + '/advisor', 'advisor'));
      menuItems.push(new MenuLink('TOP', this.hwType + '/top', 'top'));
      menuItems.push(new MenuLink('Filesystem', this.hwType + '/filesystem', 'filesystem'));
      menuItems.push(new MenuLink('Error Log', this.hwType + '/logs', 'logs'));
      menuItems.push(new MenuLink('Topology', this.hwType + '/topology', 'topology'));
      menuItems.push(new MenuLink('Health Status', this.hwType + '/health-status', 'health-status'));

      //menuItems.push(new MenuLink('Multipath', this.hwType + '/multipath', 'multipath'));
      //menuItems.push(new MenuLink('Collection status', this.hwType + '/status', 'status'));
    }

    const { groupItems, filterIds } = await getGroupFoldersMenu(this.request, 'linux/group', 'group', LinuxGroupFolder, undefined, this.hwType);
    menuItems.push(...groupItems);

    servers = servers.filter(d => !filterIds.has(d.item_id));
    servers.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (let server of servers) {
      let path = this.hwType + '/server?item_id=' + server.item_id;
      menuItems.push(new MenuLink(server.label, path, 'server', server.item_id));
    }
    this.children = menuItems;

    return menuItems;
  }

  async getChildrenAcl() {
    const menuItems = [];
    let servers = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: "server",
      item_id: Not(In((await getLinuxExcludedIds())))
    });
    for (let server of servers) {
      let path = this.hwType + '/server?item_id=' + server.item_id;
      menuItems.push(new MenuLink(server.label, path, 'server', server.item_id));
    }
    return menuItems;
  }
}

export class LinuxPage extends UniversalGroupAbstractPage {
  hwType: string = 'linux';
  rootFolder: Newable<UniversalGroupAbstractFolder> = LinuxRootFolder;
  agentMappingRepository = getDataSource().getRepository(AgentMapping);
  storageMappingRepository = getDataSource().getRepository(StorageMapping);
  processSnapshotRepository = getDataSource().getRepository(ProcessSnapshot);
}

export abstract class LinuxSingleItemPage extends LinuxPage {
  subsystem: string;
  itemId: string;
}

export class LinuxStatusPage extends LinuxPage {
  /**
   * @param changeOrders status columns first (Health Status pages)
   * @param onlyUnmappedLinux only Linux agents (Linux_...) not mapped to another item (VM/LPAR)
   */
  async getPage(changeOrders = false, onlyUnmappedLinux = false) {
    let tabs: Tab[] = [];

    const threeHoursAgo = new Date(new Date().getTime() - 3 * 60 * 60 * 1000);

    let table = changeOrders ?
      new Table()
        .addHeader({ value: 'Data', styleClass: TABLE_STYLE_CLASS.healthStatus })
        .addHeader({ value: 'Health', styleClass: TABLE_STYLE_CLASS.healthStatus })
        .addHeader({ value: 'Last perf data', number: true, unit: UNIT.timestamp })
        .addHeader({ value: 'Server' })
        .addHeader({ value: 'Agent type' })
        .addHeader({ value: 'Agent version' })
        .addHeader({ value: 'IP Address' })
      :
      new Table()
        .addHeader({ value: 'Server' })
        .addHeader({ value: 'Agent type' })
        .addHeader({ value: 'Agent version' })
        .addHeader({ value: 'Data', styleClass: TABLE_STYLE_CLASS.healthStatus })
        .addHeader({ value: 'Health', styleClass: TABLE_STYLE_CLASS.healthStatus })
        .addHeader({ value: 'Last perf data', number: true, unit: UNIT.timestamp })
        .addHeader({ value: 'IP Address' });

    //exactly the same as table
    let gpuTable = changeOrders ?
      new Table()
        .addHeader({ value: 'Data', styleClass: TABLE_STYLE_CLASS.healthStatus })
        .addHeader({ value: 'Health', styleClass: TABLE_STYLE_CLASS.healthStatus })
        .addHeader({ value: 'Last perf data', number: true, unit: UNIT.timestamp })
        .addHeader({ value: 'Server' })
        .addHeader({ value: 'Agent type' })
        .addHeader({ value: 'Agent version' })
        .addHeader({ value: 'IP Address' })
      :
      new Table()
        .addHeader({ value: 'Server' })
        .addHeader({ value: 'Agent type' })
        .addHeader({ value: 'Agent version' })
        .addHeader({ value: 'Data', styleClass: TABLE_STYLE_CLASS.healthStatus })
        .addHeader({ value: 'Health', styleClass: TABLE_STYLE_CLASS.healthStatus })
        .addHeader({ value: 'Last perf data', number: true, unit: UNIT.timestamp })
        .addHeader({ value: 'IP Address' });

    let ibmiTable = changeOrders ?
      new Table()
        .addHeader({ value: 'Data', styleClass: TABLE_STYLE_CLASS.healthStatus })
        .addHeader({ value: 'Last perf data', number: true, unit: UNIT.timestamp })
        .addHeader({ value: 'Agent type' })
        .addHeader({ value: 'Agent version' })
        .addHeader({ value: 'IP Address' })
        .addHeader({ value: 'License expiration' })
      :
      new Table()
        .addHeader({ value: 'Server' })
        .addHeader({ value: 'Agent type' })
        .addHeader({ value: 'Agent version' })
        .addHeader({ value: 'Data', styleClass: TABLE_STYLE_CLASS.healthStatus })
        .addHeader({ value: 'Last perf data', number: true, unit: UNIT.timestamp })
        .addHeader({ value: 'IP Address' })
        .addHeader({ value: 'License expiration' });

    let servers = await this.objectItemsRepository.find({
      where: {
        hw_type: In(['linux', 'as400', 'windows', 'solaris']),
        subsystem: In(['server', 'cdom', 'osagent', 'osagent_zone']),
      }, relations: {
        properties: true,
        health_status: true,
        server_group_items: {
          _server_group: true
        }
      }
    });

    const gpuAgents = await getLinuxGpuAgents();

    const selfMonitoringAgent = await getSelfMonitoringAgent();
    if (selfMonitoringAgent) {
      servers = servers.filter(s => s.item_id !== selfMonitoringAgent.item_id);
    }
    if (onlyUnmappedLinux) {
      servers = servers.filter(s => s.hw_type === 'linux' && s.item_id.toLowerCase().startsWith('linux_'));
      const mappedIds = new Set((await this.agentMappingRepository.findBy({ agent_id: In(servers.map(s => s.item_id)) })).map(m => m.agent_id));
      servers = servers.filter(s => !mappedIds.has(s.item_id));
    }
    servers = await this.filterAgentServers(servers);

    servers.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    let ids = servers.map(item => item.item_id);
    const lastTimestamps = await (new MetricsWrapper([], ids)).getLastTimestamps();

    const getAgentUrl = await this.getAgentUrlResolver();

    for (const server of servers) {
      const url = await getAgentUrl(server);
      const agentType = LinuxStatusPage.getAgentType(server);
      const versionProp = server.properties.find(property => property.property_name === 'version');
      if (server.hw_type === 'solaris' && !versionProp) {
        continue;
      }
      const ipAddressProp = server.properties.find(property => property.property_name === 'ip_address');
      let status = !lastTimestamps[server.item_id] || threeHoursAgo > lastTimestamps[server.item_id] ? "error" : 'ok';
      const health = LinuxStatusPage.getAgentHealth(server);

      if (changeOrders) {
        const row = [
          { order: 0, value: status, bgStatus: status as Status, tooltip: status === 'ok' ? 'Ok' : 'No data received in last 3 hours' },
          { order: 1, value: health.status, bgStatus: health.status, tooltip: health.tooltip },
          { order: 2, value: lastTimestamps[server.item_id] ? new Date(lastTimestamps[server.item_id]).getTime() / 1000 : null },
          { order: 3, value: server.label, url: url },
          { order: 4, value: agentType },
          { order: 5, value: versionProp ? versionProp.property_value : ' ' },
          { order: 6, value: ipAddressProp ? ipAddressProp.property_value : ' ' }
        ];
        table.addRow(row);
        if (gpuAgents.has(server.item_id)) {
          gpuTable.addRow(row);
        }
      } else {
        const row = [
          { order: 0, value: server.label, url: url },
          { order: 1, value: agentType },
          { order: 2, value: versionProp ? versionProp.property_value : ' ' },
          { order: 3, value: status, bgStatus: status as Status, tooltip: status === 'ok' ? 'Ok' : 'No data received in last 3 hours' },
          { order: 4, value: health.status, bgStatus: health.status, tooltip: health.tooltip },
          { order: 5, value: lastTimestamps[server.item_id] ? new Date(lastTimestamps[server.item_id]).getTime() / 1000 : null },
          { order: 6, value: ipAddressProp ? ipAddressProp.property_value : ' ' }
        ];
        table.addRow(row);
        if (gpuAgents.has(server.item_id)) {
          gpuTable.addRow(row);
        }
      }

      if (server.hw_type === 'as400') {
        const licenseDate = server.properties.find(property => property.property_name === 'version_date');
        if (changeOrders) {
          ibmiTable.addRow([
            { order: 0, value: status, bgStatus: status as Status, tooltip: status === 'ok' ? 'Ok' : 'No data received in last 3 hours' },
            { order: 1, value: lastTimestamps[server.item_id] ? new Date(lastTimestamps[server.item_id]).getTime() / 1000 : null },
            { order: 2, value: server.label, url: url },
            { order: 3, value: agentType },
            { order: 4, value: versionProp ? versionProp.property_value : ' ' },
            { order: 5, value: ipAddressProp ? ipAddressProp.property_value : ' ' },
            { order: 6, value: licenseDate ? licenseDate.property_value : ' ' },
          ]);
        } else {
          ibmiTable.addRow([
            { order: 0, value: server.label, url: url },
            { order: 1, value: agentType },
            { order: 2, value: versionProp ? versionProp.property_value : ' ' },
            { order: 3, value: status, bgStatus: status as Status, tooltip: status === 'ok' ? 'Ok' : 'No data received in last 3 hours' },
            { order: 4, value: lastTimestamps[server.item_id] ? new Date(lastTimestamps[server.item_id]).getTime() / 1000 : null },
            { order: 5, value: ipAddressProp ? ipAddressProp.property_value : ' ' },
            { order: 6, value: licenseDate ? licenseDate.property_value : ' ' },
          ]);
        }
      }
    }

    if (changeOrders) {
      // worst Data status first, then worst Health status, then by server (rows are already sorted by label)
      const score = HealthStatus.getScoreForSorting();
      for (const statusTable of [table, gpuTable]) {
        statusTable.getRows().sort((a, b) =>
          (score[b[0].value[0] as string] ?? 0) - (score[a[0].value[0] as string] ?? 0)
          || (score[b[1].value[0] as string] ?? 0) - (score[a[1].value[0] as string] ?? 0));
      }
      ibmiTable.sortByValues(0, ['error', 'ok'], true);
    }

    tabs.push({
      title: 'Status',
      content: [
        table.generateBox()
      ],
    });

    tabs.push({
      title: 'IBMi Status',
      content: [
        ibmiTable.generateBox()
      ],
    });

    tabs.push({
      title: 'Linux GPU Status',
      content: [
        gpuTable.generateBox()
      ],
    });

    this.page = new Page("Data collection status", tabs);
    return this.page;
  }

  async filterAgentServers(servers: ObjectItem[]): Promise<ObjectItem[]> {
    if (!this.request) {
      return servers;
    }
    const linuxMapping = await getLinuxMapping();
    const filteredServers = await ACLCheck.filterObjectItemsWithRequest(this.request, servers);
    const mappedServers = new Set<String>((await ACLCheck.filterObjectItemsWithRequest(this.request, await this.objectItemsRepository.findBy({
      item_id: Any(linuxMapping.map(s => s.item_id))
    }))).map(i => i.item_id));
    const filteredMappings = linuxMapping.filter(m => mappedServers.has(m.item_id));
    const idsLeft = new Set<string>([...filteredServers.map(s => s.item_id), ...filteredMappings.map(s => s.agent_id)]);
    return servers.filter(s => idsLeft.has(s.item_id));
  }

  async getAgentUrlResolver(): Promise<(server: ObjectItem) => Promise<string>> {
    const mappedIds = await getLinuxMappedIds(true);
    const linuxMapping = await getLinuxMapping();
    const user = await User.getUserByRequest(this.request);

    // Solaris has no 'osagent' page: agent "Solaris_<id>_osagent" belongs either to LDOM/CDOM "Solaris_<id>" or is a standalone server
    const solarisDomainSubsystems: Record<string, string> = {};
    (await this.objectItemsRepository.find({
      select: { item_id: true, subsystem: true },
      where: { hw_type: 'solaris', subsystem: In(['ldom', 'cdom']) }
    })).forEach(item => solarisDomainSubsystems[item.item_id] = item.subsystem);

    return async (server: ObjectItem) => {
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
      if (server.item_id.split('_')[0].toLowerCase() === 'nohmc') {
        url = URL.generate("power", 'agentstandalone', server.item_id);
      }

      if (mappedIds.includes(server.item_id)) {
        const mapping = linuxMapping.find(item => item.agent_id === server.item_id);
        if (mapping) {
          const objectItem = await this.objectItemsRepository.findOne({ where: { item_id: mapping.item_id } });
          if (objectItem) {
            // Solaris zone_cdom has no own page, menu (ZonecdomFolder) links it to the zone page
            const pageType = objectItem.hw_type === 'solaris' && objectItem.subsystem === 'zone_cdom' ? 'zone' : objectItem.subsystem;
            url = URL.generate(objectItem.hw_type, pageType, objectItem.item_id);
          }
        }
      }
      return url;
    };
  }

  static getAgentHealth(server: ObjectItem): { status: Status, tooltip: string } {
    return LinuxStatusPage.getAgentHealthFromRow(server.health_status?.find(s => s.type === StatusType.HEALTH));
  }

  static getAgentHealthFromRow(hs?: HealthStatusEntity): { status: Status, tooltip: string } {
    if (!hs) {
      return { status: STATUS.UNSUPPORTED, tooltip: 'Old agent, no health status available' };
    }
    const status = hs.status as Status;
    if (status !== STATUS.CRITICAL && (!hs.updatedAt || new Date().getTime() - new Date(hs.updatedAt).getTime() > HealthStatus.LAST_DATA_UPDATE_LIMIT)) {
      return { status: STATUS.UNKNOWN, tooltip: 'No current health status' };
    }
    return { status, tooltip: hs.data || (status === STATUS.OK ? 'Ok' : '') };
  }

  static getAgentType(server: ObjectItem): string {
    const prefix = server.item_id.split('_')[0].toLowerCase();
    if (prefix === 'linux') {
      return "Linux";
    } else if (prefix === 'power' || prefix === 'nohmc') {
      return "IBM Power";
    } else if (prefix === 'skytap') {
      return "KCU (Skytap)";
    } else if (server.item_id.toLowerCase().startsWith("cloud_power_")) {
      return "IBM Cloud";
    } else if (server.hw_type === 'windows') {
      return "Windows / Hyper-V";
    } else if (server.hw_type === 'as400') {
      return "IBM i";
    } else if (server.hw_type === 'solaris') {
      if (server.subsystem === 'osagent') {
        return "Solaris (LDOM)";
      } else if (server.subsystem === 'osagent_zone') {
        return "Solaris (Zone)";
      }
      return "Solaris (CDOM)";
    }
    return "";
  }
}

export class LinuxHealthstatusPage extends LinuxPage {
  title: string = 'Health Status';

  async getPage() {
    const statusPage = await new LinuxStatusPage(null, this.request).getPage(true, true);
    this.page = new Page(this.title, [{
      title: 'Health Status',
      content: statusPage.tabs[0].content,
      help: {
        text: 'How it works?',
        url: 'https://xormon.com/healthstatus.php'
      }
    }]);
    return this.page;
  }
}

export class LinuxTotalsPage extends LinuxPage {

  async getPage() {
    let servers = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: "server",
      item_id: Not(In(await getLinuxExcludedIds()))
    });

    servers = await ACLCheck.filterObjectItemsWithRequest(this.request, servers);

    const server_ids = servers.map((item) => item.item_id);
    const mappings = await this.agentMappingRepository.findBy({ agent_id: In(server_ids) });
    const mapped_server_ids = mappings.map((mapping) => mapping.agent_id);
    servers = servers.filter(item => !item.item_id.startsWith("nohmc_") && !mapped_server_ids.includes(item.item_id));

    const ids = servers.map(i => i.item_id);

    let title = "Totals";

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, 'server', ids);
    const options = { setAggregated: true };

    tabFactory.addTab('CPU', { metric: 'cpu_util', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, options);
    tabFactory.addTab('Memory Used %', { metric: 'mem_util', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, options);
    tabFactory.addTab('Memory Used', { metric: 'mem_used', type: CHART_TYPE.area, stacked: true, order: 0 }, options);
    tabFactory.addTab('Memory Free', { metric: 'mem_free', type: CHART_TYPE.area, stacked: true, order: 0 }, options);

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }

}

export class LinuxTopologyPage extends LinuxPage {
  title: string = 'Topology';

  async getPage() {
    let title = 'Topology';
    let tabs: Tab[] = [];

    const topologyTab = await Topology.getTopologyRequestTab(this.hwType, 'server');

    tabs.push(topologyTab);

    this.page = new Page(title, tabs);
    return this.page;
  }
}

/*export class LinuxMultipathPage extends LinuxPage {

  async getPage(){
    const title = "Mutlipath";
    const tabs: Tab[] = [];

    let lsdiskTable = new Table()
      .addHeader({ value: 'System' })
      .addHeader({ value: 'Disk name' })
      .addHeader({ value: 'Disk size[MB]' })
      .addHeader({ value: 'Path properties', trim: false, newLines: true })
      .addHeader({ value: 'Path info', trim: false, newLines: true })
      .addHeader({ value: 'Path status', trim: false, newLines: true })
      .addHeader({ value: 'Status' });

    let servers = await this.objectItemsRepository.find({
      relations: {
        properties: true
      },
      where: {
        hw_type: this.hwType,
        subsystem: "server",
        item_id: Not(In(await getLinuxExcludedIds())),
        properties: {
          property_name: "LSDISK"
        }
      }
    })
    console.log(servers);
    const server_ids = servers.map((item) => item.item_id)
    const mappings = await this.agentMappingRepository.findBy({ agent_id: In(server_ids) });
    const mapped_server_ids = mappings.map((mapping) => mapping.agent_id);
    servers = servers.filter((item) => !mapped_server_ids.includes(item.item_id));
    console.log(servers);
    for (const item of servers) {

      if (item.properties[0]) {
        let lsdiskLines: { [item_id: string]: LsDiskLineT } = JSON.parse(item.properties[0].property_value);

        let itemIdMultiLine: {
          [key:string]: LsDiskLineT
        } = {};

        for (const itemId in lsdiskLines) {


          const line = lsdiskLines[itemId];

          itemIdMultiLine[line.label] = itemIdMultiLine[line.label] ? itemIdMultiLine[line.label] : {
            path_info: "",
            path_prop: "",
            path_stat: "",
            status: "",
            statusColor: "",
            disk_size: ""
          };

          if (line.status.includes('OK')) {
            itemIdMultiLine[line.label].statusColor = Color.palette.green;
          }
          else if (line.status.includes('Critical')) {
            itemIdMultiLine[line.label].statusColor = Color.palette.red;
          }
          else if (line.status.includes('Warning')) {
            itemIdMultiLine[line.label].statusColor = Color.palette.yellow;
          }

          itemIdMultiLine[line.label].path_prop = !itemIdMultiLine[line.label].path_prop ? line.path_prop : itemIdMultiLine[line.label].path_prop + "\n" + line.path_prop;
          itemIdMultiLine[line.label].path_info = !itemIdMultiLine[line.label].path_info ? line.path_info : itemIdMultiLine[line.label].path_info + "\n" + line.path_info;
          itemIdMultiLine[line.label].path_stat = !itemIdMultiLine[line.label].path_stat ? line.path_stat : itemIdMultiLine[line.label].path_stat + "\n" + line.path_stat;
          itemIdMultiLine[line.label].status = line.status;
          itemIdMultiLine[line.label].disk_size = line.disk_size;
        }

        for(const key in itemIdMultiLine){
          lsdiskTable.addRow([
            { order: 0, value: item.label, url: URL.generate('power', 'vm', item.item_id.replace("power_", "")) },
            { order: 1, value: key },
            { order: 2, value: +itemIdMultiLine[key].disk_size },
            { order: 3, value: itemIdMultiLine[key].path_prop },
            { order: 4, value: itemIdMultiLine[key].path_info },
            { order: 5, value: itemIdMultiLine[key].path_stat },
            { order: 6, value: itemIdMultiLine[key].status.trim(), bgColor: itemIdMultiLine[key].statusColor },
          ]);
        }
      }
    }
    lsdiskTable.sortByValues(6, ['Critical', 'Warning', 'OK'], true);
    tabs.push({
      title: 'Multipath',
      content: [
        lsdiskTable.generateBox(),
      ],
    });

    this.page = new Page(title, tabs);

    return this.page;
  }


}*/

export class LinuxGroupconfigurationPage extends LinuxPage {
  async getPage() {

    const menuFormPageItem: MenuFormPageItem = {
      hwType: "linux",
      subsystem: "server",
      class: ClassKey.VIRTUALIZATION
    };

    this.page = new Page("Linux Groups Configuration", [], { title: "Linux", hwTypes: [menuFormPageItem] });
    return this.page;
  }
}

export class LinuxHeatmapPage extends LinuxPage {

  private lgItemsRepository = getDataSource().getRepository(ServerGroupItems);

  async getPage() {
    let tabs: Tab[] = [];

    tabs.push({
      title: 'Heatmap',
      content:
        Object.values(await new Heatmap('linux', 'server', true)
          .virtHeatmapBox(this.request))
      ,
    });

    let serverTable = new Table()
      .addHeader({ value: 'Server' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' })
      .addHeader({ value: 'Memory', unit: UNIT.percent, number: true, styleClass: 'heatmap' });

    let servers = await this.objectItemsRepository.find({
      where: {
        hw_type: 'linux',
        subsystem: 'server',
        item_id: Not(In(await getLinuxExcludedIds()))
      },
      relations: {
        heatmaps: true,
      }
    });
    servers = servers.filter(server => !server.item_id.startsWith("nohmc_"));

    const lgItems = await this.lgItemsRepository.find({
      where: {
        _server_group: {
          user_id: (await User.getUserByRequest(this.request)).user_id
        }
      },
      relations: {
        _server_group: true
      }
    });

    // ACL filter
    servers = await ACLCheck.filterObjectItemsWithRequest(this.request, servers);
    servers = servers.filter(server => !server.item_id.startsWith("nohmc_"));

    for (const server of servers) {
      const cpu = server.heatmaps.find(heatmap => heatmap.metric === 'cpu_util');
      const memory = server.heatmaps.find(heatmap => heatmap.metric === 'mem_util');

      const inLG = lgItems.find((it => server.item_id === it.item_id));
      serverTable.addRow([
        { order: 0, value: server.label, url: URL.generate('linux', 'server', server.item_id, undefined, undefined, inLG ? inLG.server_group_id : undefined) },
        { order: 1, value: cpu !== undefined ? cpu.value : null },
        { order: 2, value: memory !== undefined ? memory.value : null },
      ]);
    }

    serverTable.sortByIndex(1);
    serverTable.setBoxExport("linux_heatmap_server_export");

    tabs.push({
      title: 'Table',
      content: [serverTable.generateBox()],
    });

    this.page = new Page("Heatmap", tabs);
    return this.page;
  }
}

export class LinuxTopPage extends LinuxPage {
  title: string = 'VM TOP';
  withItemId: boolean = true;
  async getPage() {

    let servers = await this.objectItemsRepository.find({
      where: {
        hw_type: 'linux',
        subsystem: 'server',
        item_id: Not(In(await getLinuxExcludedIds()))
      }
    });
    servers = servers.filter(server => !server.item_id.startsWith("nohmc_"));


    const top = new Top();
    top.setItemIds(servers.map(i => i.item_id));
    top.setSubsystem('linux', 'server');
    top.setAcl(this.request);

    const tabs = await top.genTabs();

    const customTop = CustomTop.generateRequestBox(
      this.hwType,
      'server',
      undefined,
      undefined,
      undefined,
      true,
      true
    );

    tabs.push({
      title: 'Custom',
      content: [customTop],
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export class LinuxLogsPage extends LinuxPage {
  async getPage() {
    return LogWrapper.generateOsAgentLogPage(this.hwType);
  }
}

export class LinuxFilesystemPage extends LinuxPage {
  title: string = 'Filesystem';

  async getPage() {
    let title = 'Filesystem';
    let tabs: Tab[] = [];

    const excludeIDs = await getLinuxExcludedIds();
    let fs_usage = await this.objectItemsRepository.find({
      where: {
        hw_type: "linux",
        subsystem: 'fs',
        parents: {
          parent: this.itemId ? this.itemId : Not(Any(excludeIDs))
        }
      },
      relations: {
        parents: true
      }
    });

    // FS header
    let fsTable = new Table()
      .addHeader({ value: 'System' })
      .addHeader({ value: 'Filesystem' })
      .addHeader({ value: 'Total[GB]', number: true })
      .addHeader({ value: 'Used[GB]', number: true })
      .addHeader({ value: 'Available[GB]', number: true })
      .addHeader({ value: 'Usage[%]', number: true })
      .addHeader({ value: 'Mounted on' });

    const items = await this.objectItemsRepository.find({
      where: {
        hw_type: 'linux',
        subsystem: 'server',
      },
      relations: {
        parents: true
      }
    });

    if (fs_usage.length >= 1) {
      const linuxItemIds = [
        ...new Set(
          fs_usage.flatMap(fs =>
            fs.parents
              ?.filter(p => p.parent?.startsWith("Linux_"))
              .map(p => p.parent) || []
          )
        )
      ];
      const itemProperties = await this.itemPropertiesRepository.find({
        where: {
          property_name: 'FS',
          item_id: In(linuxItemIds),
        }
      });

      for (const itemProperty of itemProperties) {
        let fsLines: { [item_id: string]: { total: string; used: string; label: string; available: string; usage: string; mounted_on: string; }; } = JSON.parse(itemProperty.property_value);
        for (const itemId in fsLines) {
          const line = fsLines[itemId];
          const linuxItemId = itemProperty.item_id;
          const lpar = items.find(i => i.item_id === linuxItemId);
          const lparLabel = lpar?.label ?? "Unknown";
          fsTable.addRow([
            { order: 0, value: lparLabel, url: URL.generate('linux', 'server', itemProperty.item_id) },
            { order: 1, value: line.label },
            { order: 2, value: line.total ? +line.total.replace(/^(\d+\.\d).*$/, '$1') : "" },
            { order: 3, value: line.used ? +line.used.replace(/^(\d+\.\d).*$/, '$1') : "" },
            { order: 4, value: line.available ? +line.available.replace(/^(\d+\.\d).*$/, '$1') : "" },
            { order: 5, value: line.usage ? +line.usage : "" },
            { order: 6, value: line.mounted_on },
          ]);
        }
      }

      fsTable.sortByIndex(5);

      tabs.push({
        title: "Table",
        content: [
          fsTable.generateBox()
        ]
      });

      const itemIds = fs_usage.map(fs_usage_p => fs_usage_p.item_id);
      const linuxItemIdsGraph = itemIds.filter(id => id.startsWith("Linux_"));
      const filesystem_label = await ItemPropertiesWrapper.getProperty(linuxItemIdsGraph, 'filesystem');

      const lparLabels = linuxItemIdsGraph.map(itemId => {
        const fsItem = fs_usage.find(fs => fs.item_id === itemId);
        const systemParent = fsItem?.parents?.find(p =>
          p.parent?.startsWith("Linux_")
        );
        const parentId = systemParent?.parent ?? null;
        const parentItem = items.find(i => i.item_id === parentId);
        return {
          label: parentItem?.label ?? "Unknown",
          itemId: parentItem?.item_id ?? "Unknown"
        };
      });

      const fsTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, 'fs', linuxItemIdsGraph);
      const fsOptions = {
        setAggregated: true,
        label: 'Mounted On',
        minInterval: 60,
        properties: [
          {
            label: "Filesystem",
            search: true,
            values: filesystem_label
          },
          {
            label: "System",
            values: Object.fromEntries(
              lparLabels.map((item, index) => {
                return [
                  linuxItemIdsGraph[index],
                  {
                    value: item.label,
                    url: item.itemId !== "Unknown" ? URL.generate('linux', "server", item.itemId) : undefined
                  }
                ];
              })
            ),
            showInGraph: true
          }
        ]
      };

      fsTabFactory.addTab('Total', { metric: 'fs_total', type: CHART_TYPE.area, stacked: true, order: 0 }, fsOptions);
      fsTabFactory.addTab('Used', { metric: 'fs_used', type: CHART_TYPE.area, stacked: true, order: 0 }, fsOptions);
      fsTabFactory.addTab('Available', { metric: 'fs_available', type: CHART_TYPE.area, stacked: true, order: 0 }, fsOptions);
      fsTabFactory.addTab('Usage %', { metric: 'fs_usage', type: CHART_TYPE.line, stacked: false, order: 1 }, fsOptions);

      tabs.push(...fsTabFactory.getTabs());
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class LinuxServerPage extends LinuxSingleItemPage implements HasPerformanceIngredients {
  subsystem: string = 'server';
  serverGroupItemsRepository = getDataSource().getRepository(ServerGroupItems);
  constructor(
    public itemId: string,
    public request: Request,
    public groupId?: string
  ) {
    super(itemId, request);
  };

  async buildBoxIngredients(): Promise<{ itemIds: string[]; properties: GraphTableProperty[]; filterProperties: string[]; builder: GraphBuilder; }> {
    const jobs = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'job',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });

    const jobIds = jobs.map(job => job.item_id);
    const jobPropertyValues = await ItemPropertiesWrapper.getProperties(jobIds, ['command', 'user']);
    const jobCommands: Record<string, GraphTablePropertyItem> = {};
    const jobUsers: Record<string, GraphTablePropertyItem> = {};
    for (const jobId of jobIds) {
      jobCommands[jobId] = { value: jobPropertyValues[jobId]?.command };
      jobUsers[jobId] = { value: jobPropertyValues[jobId]?.user };
    }
    const jobStartProperty = await GraphBuilder.addCreatedAtAsProperty('Start', jobIds);

    const usernameProperty: GraphTableProperty = { label: 'Username', values: jobUsers };
    const processProperty: GraphTableProperty = { label: 'Process', values: jobCommands };
    const filterProperties = ['Username'];
    const properties = [usernameProperty, processProperty, jobStartProperty];

    const builder = new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, 'job')
      .addMetric('time_difference', CHART_TYPE.area, true, 1, Color.metric.cpu.used, METRIC_AGGREGATE.items)
      .addMetric('rss', CHART_TYPE.area, true, 1, Color.metric.memory.used, METRIC_AGGREGATE.items)
      .addItems(jobIds)
      .setAggregated()
      .addProperty(usernameProperty)
      .addProperty(processProperty)
      .addProperty(jobStartProperty)
      .setFilterProperties(filterProperties)
      .setTimeRanges([GRAPH_INTERVAL.day, GRAPH_INTERVAL.week, GRAPH_INTERVAL.month])
      .setNameColumnLabel('PID')
      .addUrl();

    return { itemIds: jobIds, properties, filterProperties, builder };
  }

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'VM ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [];

    let topologies: TopologyRequestItem[] = [];

    if (item?.item_id.startsWith('nohmc_')) {
      title = 'LPAR ' + (item !== null ? item.label : this.itemId);

      const summary = await (new Summary(this.itemId, this.request, 'standalone-power-lpar')).gen();
      if (summary) {
        tabs.push(summary);
      }
    } else {
      const summary = await (new Summary(this.itemId, this.request, undefined, this.groupId)).gen();
      if (summary) {
        tabs.push(summary);
      }
    }

    const cpuTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, 'server', [this.itemId]);
    const memoryTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, 'server', [this.itemId]);

    if (this.itemId.startsWith('skytap_') || this.itemId.startsWith('cloud_power_')) {
      cpuTabFactory.addSubtab('CPU', 'os-cpu-cores', 'CPU Core', [
        { metric: 'phys_processors', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.linux.processors },
        { metric: 'cpu_physical', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.linux.cpu.physical },
        { metric: 'cpu_core', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.linux.cpu.core },
      ], {
        help: {
          url: "https://xormon.com/IBM-Power-CPU-monitoring.php",
          text: "How it works?"
        },
        skipNull: true,
      });
    }

    if (this.itemId.startsWith('Linux_')) {
      cpuTabFactory.addSubtab('CPU', 'os-cpu', 'CPU OS', [
        { metric: 'cpu_idle', type: CHART_TYPE.area, stacked: true, order: 4, color: Color.linux.metric.cpu.idle },
        { metric: 'cpu_usr', type: CHART_TYPE.area, stacked: true, order: 3, color: Color.linux.metric.cpu.usr },
        { metric: 'cpu_sys', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.linux.metric.cpu.sys },
        { metric: 'cpu_wait', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.linux.metric.cpu.wait },
        { metric: 'cpu_stolen', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.linux.metric.cpu.stolen },
      ]);
      cpuTabFactory.addSubtab('CPU', 'os-cpu-percent', 'CPU OS %', {
        metric: 'cpu_util', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.linux.metric.cpu.util
      });
    }
    else if (this.itemId.startsWith('Solaris_')) { // Solaris agent on zone
      // CPU OS / CPU Queue are intentionally NOT built here anymore - Zone's
      // own page (Solaris.ts ZonePage) already builds them natively from
      // osagent_zone metrics (plus a CPU Queue % tab this legacy path never
      // had). Building them here too just duplicated them, since
      // AgentMappingInterceptor unconditionally merges this page into
      // ZonePage's response and mergeAgentTabs() appends ' OS' to any
      // colliding title instead of skipping it (see 'CPU OS OS' bug).

      // Solaris zone does not always have Memory OS data
      const lastValuesMemOs = await (new MetricsWrapper(['mem_free', 'mem_used', 'mem_in_use_client'], [this.itemId])).getLastHourValueFromTable();
      //console.log ("lastValuesMemOs:",lastValuesMemOs)
      const allValuesNull = Object.values(lastValuesMemOs[this.itemId] || {}).every(value => value === null);

      if (lastValuesMemOs && Object.keys(lastValuesMemOs).length >= 1 && !allValuesNull) {
        // built via a separate factory since this is Solaris osagent_zone
        // metrics, not linux/server - kept as one subtab under the same
        // Memory group via addContentSubtab.
        const solarisMemoryFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent_zone', [this.itemId]);
        const solarisMemoryBox = solarisMemoryFactory.buildBox([
          { metric: 'mem_free', type: CHART_TYPE.line, stacked: true, order: 1, color: Color.linux.metric.memory.free },
          { metric: 'mem_in_use_client', type: CHART_TYPE.line, stacked: true, order: 1, color: Color.linux.metric.memory.client },
          { metric: 'mem_used', type: CHART_TYPE.line, stacked: true, order: 1, color: Color.linux.metric.memory.used },
        ], BOX_TYPE.FourGraphBox);
        memoryTabFactory.addContentSubtab('Memory', 'os-memory', 'Memory OS', [solarisMemoryBox]);
      }

    }
    else {
      cpuTabFactory.addSubtab('CPU', 'os-cpu', 'CPU OS', [
        { metric: 'cpu_sys', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.linux.metric.cpu.sys },
        { metric: 'cpu_usr', type: CHART_TYPE.area, stacked: true, order: 3, color: Color.linux.metric.cpu.usr },
        { metric: 'cpu_wait', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.linux.metric.cpu.wait },
        { metric: 'cpu_idle', type: CHART_TYPE.area, stacked: true, order: 4, color: Color.linux.metric.cpu.idle },
      ]);
      cpuTabFactory.addSubtab('CPU', 'os-cpu-percent', 'CPU OS %', {
        metric: 'cpu_util', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.linux.metric.cpu.util
      });
    }

    if (this.itemId.startsWith('Linux_')) {
      const metricsWrapper = await (new MetricsWrapper(['logical_processors'], [this.itemId])).getLastDailyValuesFromTable();
      const maxCpuCore = metricsWrapper[this.itemId]?.['logical_processors'];

      await cpuTabFactory.addSubtabWithPredictions('CPU', 'os-cpu-cores', 'CPU Core', [
        { metric: 'logical_processors', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.linux.processors },
        { metric: 'cpu_core', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.linux.cpu.core },
      ], [
        { metric: 'cpu_core', color: Color.palette.redDark, order: 0, command: 'predict_cpu', frequency: '20m', interval: 'month', max: maxCpuCore },
        { metric: 'cpu_core', color: Color.palette.redDark, order: 0, command: 'predict_cpu', frequency: '6h', interval: 'year', max: maxCpuCore },
      ], { skipNull: true });
    }

    if (this.itemId.startsWith('Linux_')) {
      cpuTabFactory.addSubtab('CPU', 'os-cpu-queue', 'CPU Queue', [
        { metric: 'logical_processors', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.linux.processors },
        { metric: 'load_avrg', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.primary },
        { metric: 'blocked_processes', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.secondary },
      ]);
      cpuTabFactory.addSubtab('CPU', 'os-cpu-queue-perc', 'CPU Queue %', {
        metric: 'load_avrg_perc', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.primary
      });
    }

    if (this.itemId.startsWith('power_') || this.itemId.startsWith('cloud_power') || this.itemId.startsWith('skytap_')) {
      cpuTabFactory.addSubtab('CPU', 'os-cpu-queue', 'CPU Queue', [
        { metric: 'logical_processors', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.linux.processors },
        { metric: 'load_avrg', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.linux.cpu.load },
        { metric: 'blocked_processes', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.linux.cpu.blocked.processes },
        { metric: 'blocked_raw', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.linux.cpu.blocked.raw },
        { metric: 'blocked_direct', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.linux.cpu.blocked.direct },
      ]);
      cpuTabFactory.addSubtab('CPU', 'os-cpu-queue-perc', 'CPU Queue %', {
        metric: 'load_avrg_perc', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.primary
      });
    }
    // Same factory as the other CPU subtabs, otherwise a second top-level 'CPU' tab is created
    cpuTabFactory.addContentSubtab('CPU', 'os-performance', 'Performance', [{
      type: BOX_TYPE.PerformanceBox,
      metrics: [
        new LinuxMetrics.Metric('server', 'load_avrg_perc')
          .getGraph(CHART_TYPE.line, false, 1, Color.metric.primary),
      ],
      uuids: [this.itemId],
      aggregated: false,
    } as PerformanceBox]);
    tabs.push(...cpuTabFactory.getTabs());

    // Standalone linux
    if (this.itemId.startsWith('Linux_')) {
      memoryTabFactory.addSubtab('Memory', 'os-memory', 'Memory OS', [
        { metric: 'mem_total', type: CHART_TYPE.line, stacked: false, order: 8, color: Color.linux.metric.memory.total },
        { metric: 'mem_free', type: CHART_TYPE.line, stacked: true, order: 5, color: Color.linux.metric.memory.free },
        { metric: 'mem_used', type: CHART_TYPE.line, stacked: true, order: 2, color: Color.linux.metric.memory.used },
        { metric: 'mem_fs_cache', type: CHART_TYPE.line, stacked: true, order: 4, color: Color.linux.metric.memory.cache },
      ]);
    }
    if (this.itemId.startsWith('Linux_')) {
      memoryTabFactory.addSubtab('Memory', 'os-memory', 'Memory %', {
        metric: 'mem_util', type: CHART_TYPE.line, stacked: false, order: 4, color: Color.linux.metric.memory.util
      });
    }
    // Linux on power
    if (this.itemId.startsWith('power_') || this.itemId.startsWith('cloud_power') || this.itemId.startsWith('nohmc_')) {
      // "Pinned" (mem2) is only reported by AIX agents - collector sets has_pinned=1/0
      const hasPinned = await this.itemPropertiesRepository.findOne({
        where: {
          item_id: this.itemId,
          property_name: 'has_pinned',
          property_value: '1',
        },
      });

      memoryTabFactory.addSubtab('Memory', 'os-memory', 'Memory', [
        { metric: 'mem_total', type: CHART_TYPE.line, stacked: false, order: 8, color: Color.linux.metric.memory.total },
        ...(hasPinned ? [{ metric: 'mem2', type: CHART_TYPE.line, stacked: false, order: 7, color: Color.linux.metric.memory.mem2 }] : []),
        { metric: 'mem_free', type: CHART_TYPE.line, stacked: true, order: 5, color: Color.linux.metric.memory.free },
        { metric: 'mem_used', type: CHART_TYPE.line, stacked: true, order: 2, color: Color.linux.metric.memory.used },
        { metric: 'mem_fs_cache', type: CHART_TYPE.line, stacked: true, order: 4, color: Color.linux.metric.memory.cache },
      ]);
    }

    if (this.itemId.startsWith('power_') || this.itemId.startsWith('cloud_power') || this.itemId.startsWith('nohmc_')) {
      memoryTabFactory.addSubtab('Memory', 'os-memory', 'Memory %', {
        metric: 'mem_util', type: CHART_TYPE.line, stacked: false, order: 4, color: Color.linux.metric.memory.util
      });
    }

    // Solaris zone's own page (Solaris.ts ZonePage) already builds 'Paging
    // In/Out' / 'Paging %' natively from the same pgs1/pgs2/pgs4 metrics, so
    // skip this generic duplicate for Solaris_ agents - same 'CPU OS OS'-style
    // collision otherwise (mergeAgentTabs appends ' OS' instead of skipping).
    if (!this.itemId.startsWith('Solaris_')) {
      memoryTabFactory.addSubtab('Memory', 'os-paging1', 'Paging In/Out', [
        { metric: 'pgs2', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.secondary },
        { metric: 'pgs1', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.primary },
      ]);

      /*    const pgs = await ItemPropertiesWrapper.getProperty(this.itemId, 'pgs');
                properties: [
                  {
                   label: "from",
                   values: pgs,
                 },
                ]
      */
      memoryTabFactory.addSubtab('Memory', 'os-paging2', 'Paging %', {
        metric: 'pgs4', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary
        //new LinuxOldMetrics.Paging4Metric().init(),
      });
      /*             new LinuxOldMetrics.Paging3Metric().init(), */
    }

    const pgsDevices = await getLinuxMappedChildren([this.itemId], 'pgs_device');
    if (pgsDevices && pgsDevices.length > 0) {
      memoryTabFactory.setSubsystem('pgs_device');
      memoryTabFactory.setItems(pgsDevices.map(d => d.item_id));
      memoryTabFactory.addSubtab('Memory', 'os-paging-device', 'Paging Device %', {
        metric: 'paging_usage_percent', default: MPDefault.LINE_AGGR
      }, { setAggregated: true });
      memoryTabFactory.setSubsystem('server');
      memoryTabFactory.setItems([this.itemId]);
    }

    tabs.push(...memoryTabFactory.getTabs());

    const selfMonitoringItem = await getSelfMonitoringAgent();
    const isSelfMonitoring = selfMonitoringItem && selfMonitoringItem.item_id === this.itemId;

    const { itemIds: jobIds, builder: jobBuilder } = await this.buildBoxIngredients();

    if (jobIds.length >= 1) {
      const jobBox = await jobBuilder.generatePerformanceBox();

      tabs.push({
        title: 'Job',
        content: [jobBox],
        help: {
          text: 'How it works?',
          url: 'https://xormon.com/job-top.php'
        }
      });
    }

    const latestSnapshot = await this.processSnapshotRepository.findOne({
      where: { item_id: this.itemId },
      order: { timestamp: 'DESC' },
    });

    if (latestSnapshot) {
      const processSnapshotBox: ProcessSnapshotBox = {
        type: BOX_TYPE.ProcessSnapshotBox,
        item_id: this.itemId,
        latestTimestamp: latestSnapshot.timestamp.getTime(),
      };
      tabs.push({
        title: 'PS Snap',
        content: [processSnapshotBox],
      });
    }

    const subTabsNfs: Tab[] = [];


    let nfs_iostat_items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'nfs_iostat',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });

    if (nfs_iostat_items.length >= 1) {
      const itemIds = nfs_iostat_items.map(n => n.item_id);
      const nfsLabels = await ItemPropertiesWrapper.getProperty(itemIds, 'label');

      // NFS subtabs are all forced to the 'day' interval (GRAPH_INTERVAL.day)
      // rather than TabFactory's default - built via buildBox + a manual
      // `interval` override on the resulting box, since addSubtab has no
      // option for that non-standard FourGraphBox.interval field.
      const nfsTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, 'nfs_iostat', itemIds);
      const nfsOptions = { setAggregated: true, label: 'Mount' };
      const buildNfsBox = (mp: MetricWithDefault[]) => {
        const box = nfsTabFactory.buildBox(mp, BOX_TYPE.FourGraphBox, undefined, nfsOptions);
        (box as unknown as { interval: string; }).interval = GRAPH_INTERVAL.day;
        return box;
      };

      nfsTabFactory.addContentSubtab('NFS', undefined, 'Data', [
        buildNfsBox([
          { metric: 'read_data', type: CHART_TYPE.line, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
          { metric: 'write_data', type: CHART_TYPE.line, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
        ]),
      ]);

      nfsTabFactory.addContentSubtab('NFS', undefined, 'IO', [
        buildNfsBox([
          { metric: 'read_iops', type: CHART_TYPE.line, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
          { metric: 'write_iops', type: CHART_TYPE.line, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
        ]),
      ]);

      nfsTabFactory.addContentSubtab('NFS', undefined, 'Latency', [
        buildNfsBox([
          { metric: 'read_exec_ms', type: CHART_TYPE.line, stacked: false, order: -1, aggregate: METRIC_AGGREGATE.items },
          { metric: 'write_exec_ms', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
        ]),
      ]);

      nfsTabFactory.addContentSubtab('NFS', undefined, 'Retrans', [
        buildNfsBox([
          { metric: 'read_retrans', type: CHART_TYPE.line, stacked: false, order: -1, aggregate: METRIC_AGGREGATE.items },
          { metric: 'write_retrans', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
        ]),
      ]);

      if (await this.itemPropertiesRepository.findOne({
        where: {
          item_id: In(itemIds),
          property_name: 'has_queue_tab',
          property_value: "1"
        }
      })) {
        nfsTabFactory.addContentSubtab('NFS', undefined, 'Queue Wait', [
          buildNfsBox([
            { metric: 'read_queue_ms', type: CHART_TYPE.line, stacked: false, order: -1, aggregate: METRIC_AGGREGATE.items },
            { metric: 'write_queue_ms', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
          ]),
        ]);
      }

      if (await this.itemPropertiesRepository.findOne({
        where: {
          item_id: In(itemIds),
          property_name: 'has_errors_tab',
          property_value: "1"
        }
      })) {
        nfsTabFactory.addContentSubtab('NFS', undefined, 'Errors', [
          buildNfsBox([
            { metric: 'read_errors', type: CHART_TYPE.line, stacked: false, order: -1, aggregate: METRIC_AGGREGATE.items },
            { metric: 'write_errors', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
          ]),
        ]);
      }
      tabs.push(...nfsTabFactory.getTabs());
    }

    // check data - IO,DATA,LATENCY does not always have a data
    const diskTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, 'server', [this.itemId]);
    const itemProperties_disk = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'disk-total' } });
    if (itemProperties_disk) {
      diskTabFactory.addSubtab('Disk', 'os-disk-io', 'IO', [
        { metric: 'read_iops', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.iops.read },
        { metric: 'write_iops', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.iops.write },
      ]);
    }
    if (itemProperties_disk) {
      diskTabFactory.addSubtab('Disk', 'os-disk-data', 'Data', [
        { metric: 'read_data', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.data.throughput.read },
        { metric: 'write_data', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.data.throughput.write },
      ]);
    }
    if (itemProperties_disk) {
      diskTabFactory.addSubtab('Disk', 'os-disk-latency', 'Latency', [
        { metric: 'read_latency', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.data.latency.read },
        { metric: 'write_latency', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.data.latency.write },
      ]);
    }

    const itemProperties_diskTable = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'disk_table' } });
    if (itemProperties_diskTable?.property_value) {
      let diskTableParsed: { [key: string]: { path_disk: string; disk_space: number; }; } | null = null;
      try {
        diskTableParsed = JSON.parse(itemProperties_diskTable.property_value);
      } catch {
        diskTableParsed = null;
      }
      if (diskTableParsed && typeof diskTableParsed === 'object') {
        const capacityTable = new Table()
          .addHeader({ value: 'Disk name' })
          .addHeader({ value: 'Disk size [GiB]', number: true, decimal: 1 });
        for (const key in diskTableParsed) {
          const disk = diskTableParsed[key];
          const name = disk.path_disk ?? '-';
          const sizeGiB = disk.disk_space ? +(disk.disk_space / 1024 ** 3).toFixed(1) : 0;
          capacityTable.addRow([
            { order: 0, value: name },
            { order: 1, value: sizeGiB },
          ]);
        }
        diskTabFactory.addContentSubtab('Disk', 'os-disk-capacity', 'Capacity', [capacityTable.generateBox()]);
      }
    }

    if (diskTabFactory.getTabs().length >= 1) {
      tabs.push(...diskTabFactory.getTabs());
    }

    let lans = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'lan',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });

    let sans = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'san',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });
    const sanTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, 'san', sans.map(san => san.item_id));
    if (sans.length >= 1) {
      sanTabFactory.addSubtab('SAN', 'os-san', 'SAN', [
        { metric: 'recv_bytes', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
        { metric: 'trans_bytes', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
      ], { setAggregated: true });

      sanTabFactory.addSubtab('SAN', 'os-san-frames', 'SAN Frames', [
        { metric: 'iops_in', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
        { metric: 'iops_out', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
      ], { setAggregated: true });
    }

    if (sans.length >= 1) {
      sanTabFactory.addSubtab('SAN', 'os-san-latency', 'SAN Latency', [
        { metric: 'resp_t_r', type: CHART_TYPE.line, stacked: false, order: -1, aggregate: METRIC_AGGREGATE.items },
        { metric: 'resp_t_w', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
      ], { setAggregated: true });
    }

    if (sans.length >= 1) {
      const lastValuesSan = await (new MetricsWrapper(['san_error'], sans.map(san => san.item_id))).getLastDailyValuesFromTable();
      if (Object.keys(lastValuesSan).length >= 1) {
        for (const key in lastValuesSan) {
          const sanError = lastValuesSan[key]?.san_error;
          if (sanError !== null && sanError >= 0) {
            const fcsSanIds = sans.filter(san => san.label.startsWith("fcs")).map(san => san.item_id);
            sanTabFactory.setItems(fcsSanIds);
            sanTabFactory.addSubtab('SAN', 'os-san-error', 'SAN Error', {
              metric: 'san_error', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items
            }, { setAggregated: true });
            sanTabFactory.setItems(sans.map(san => san.item_id));
            break;
          }
        }
      }
    }

    if (sans.length >= 1) {
      const lastValuesSan = await (new MetricsWrapper(['rx_power'], sans.map(san => san.item_id))).getLastDailyValuesFromTable();
      if (Object.keys(lastValuesSan).length >= 1) {
        for (const key in lastValuesSan) {
          const sanPower = lastValuesSan[key]?.rx_power;
          if (sanPower !== null) { // san_power value is negative
            const fcsSanIds = sans.filter(san => san.label.startsWith("fcs")).map(san => san.item_id);
            sanTabFactory.setItems(fcsSanIds);
            sanTabFactory.addSubtab('SAN', 'os-san-power', 'SAN Power', [
              { metric: 'rx_power', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
              { metric: 'tx_power', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
            ], { setAggregated: true });
            sanTabFactory.setItems(sans.map(san => san.item_id));
            break;
          }
        }
      }
    }

    if (sanTabFactory.getTabs().length >= 1) {
      tabs.push(...sanTabFactory.getTabs());
    }

    const lanTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, 'lan', lans.map(lan => lan.item_id));
    if (lans.length >= 1) {

      let itemProperties = await ItemPropertiesWrapper.getInterfaceAsProperties(lans.map(lan => lan.item_id));
      const lanOptions = { setAggregated: true, properties: [{ label: "IP", values: itemProperties['ips'] }] };

      const lanTrafficBox = lanTabFactory.buildBox([
        { metric: 'recv_bytes', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
        { metric: 'trans_bytes', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
      ], BOX_TYPE.FourGraphBox, undefined, lanOptions);
      const lanPacketsBox = lanTabFactory.buildBox([
        { metric: 'recv_packets', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
        { metric: 'trans_packets', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
      ], BOX_TYPE.FourGraphBox, undefined, lanOptions);

      lanTabFactory.addContentSubtab('LAN', 'os-lan', 'LAN', [
        lanTrafficBox,
        { type: BOX_TYPE.TextBox, styleClass: TEXT_STYLE_CLASS.h2, text: "Packets" } as TextBox,
        lanPacketsBox,
      ]);
    }

    if (lans.length >= 1) {
      const lastValuesLan = await (new MetricsWrapper(['lan_error'], lans.map(lan => lan.item_id))).getLastDailyValuesFromTable();
      if (Object.keys(lastValuesLan).length >= 1) {
        for (const key in lastValuesLan) {
          const lanError = lastValuesLan[key]?.lan_error;
          if (lanError !== null && lanError >= 0) {
            lanTabFactory.addSubtab('LAN', 'os-lan-error', 'LAN Error', {
              metric: 'lan_error', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items
            }, { setAggregated: true });
            break;
          }
        }
      }
    }

    if (lanTabFactory.getTabs().length >= 1) {
      tabs.push(...lanTabFactory.getTabs());
    }

    const gpus = await this.objectItemsRepository.find({
      where: {
        subsystem: 'gpu',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });

    if (gpus.length >= 1) {
      const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.GPU, "gpu", gpus.map(gpu => gpu.item_id));
      tabFactory.addSubtab("GPU", "os-gpu", "GPU [%]",
        [{ metric: "gpu_util", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }]
        , { setAggregated: true }
      );
      tabFactory.addSubtab("GPU", "os-gpu-memory_util", "Memory [%]",
        [{ metric: "memory_util_gpu", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }]
        , { setAggregated: true }
      );
      tabFactory.addSubtab("GPU", "os-gpu-memory_activity", "Memory Activity [%]",
        [{ metric: "memory_activity", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }]
        , { setAggregated: true }
      );
      tabFactory.addSubtab("GPU", "os-gpu-memory", "Memory Total", [
        { metric: "memory_total", order: 0, color: Color.metric.memory.total, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], { setAggregated: true });
      tabFactory.addSubtab("GPU", "os-gpu-memory", "Memory Used", [
        { metric: "memory_used", order: 1, color: Color.metric.memory.used, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], { setAggregated: true });
      tabFactory.addSubtab("GPU", "os-gpu-memory", "Memory Reserved", [
        { metric: "memory_reserved", order: 2, color: Color.metric.memory.reserved, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], { setAggregated: true });
      tabFactory.addSubtab("GPU", "os-gpu-memory", "Memory Free", [
        { metric: "memory_free", order: 3, color: Color.metric.memory.free, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items }
      ], { setAggregated: true });
      tabFactory.addSubtab("GPU", "os-gpu-temp", "Temperature", [
        { metric: "temperature", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }
      ], { setAggregated: true });
      tabFactory.addSubtab("GPU", "os-gpu-encoder", "Encoder", [
        { metric: "encoder_utilization", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }
      ], { setAggregated: true });
      tabFactory.addSubtab("GPU", "os-gpu-decoder", "Decoder", [
        { metric: "decoder_utilization", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }
      ], { setAggregated: true });
      tabFactory.addSubtab("GPU", "os-gpu-power", "Power", [
        { metric: "power_usage", order: 0, color: Color.palette.red, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items }
      ], { setAggregated: true });
      tabFactory.addSubtab("GPU", "os-gpu-graphics-clock", "Graphics Clock", [
        { metric: "graphics_clock", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }
      ], { setAggregated: true });
      tabFactory.addSubtab("GPU", "os-gpu-sm-clock", "SM Clock", [
        { metric: "sm_clock", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }
      ], { setAggregated: true });
      tabFactory.addSubtab("GPU", "os-gpu-memory-clock", "Memory Clock", [
        { metric: "memory_clock", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }
      ], { setAggregated: true });
      tabFactory.addSubtab("GPU", "os-gpu-pcie-rx", "PCIe RX", [
        { metric: "pcie_rx", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }
      ], { setAggregated: true });
      tabFactory.addSubtab("GPU", "os-gpu-pcie-tx", "PCIe TX", [
        { metric: "pcie_tx", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }
      ], { setAggregated: true });

      tabs.push(...tabFactory.getTabs());

    }

    const docker_containers = await this.objectItemsRepository.find({
      where: {
        hw_type: "docker",
        subsystem: 'container',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });

    if (docker_containers.length >= 1) {
      const tabFactory = new TabFactory(ClassKey.CONTAINER, HwTypeKey.DOCKER, "container", docker_containers.map(container => container.item_id));
      tabFactory.addSubtab("Docker", "docker-cpu-util", "CPU [%]",
        [{ metric: "cpu_usage", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }]
        , { setAggregated: true }
      );
      tabFactory.addSubtab("Docker", "docker-memory-used", "Memory Used", [
        { metric: "memory_used", order: 1, color: Color.metric.memory.used, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], { setAggregated: true });
      tabFactory.addSubtab("Docker", "docker-memory-free", "Memory Free", [
        { metric: "memory_free", order: 2, color: Color.metric.memory.free, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items }
      ], { setAggregated: true });
      tabFactory.addSubtab("Docker", "docker-memory-available", "Memory Available", [
        { metric: "memory_available", order: 0, color: Color.metric.memory.available, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], { setAggregated: true });
      tabFactory.addSubtab("Docker", "docker-read-io", "Read", [
        { metric: "read_bytes", order: 0, color: Color.metric.data.throughput.read, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], { setAggregated: true });
      tabFactory.addSubtab("Docker", "docker-write-io", "Write", [
        { metric: "write_bytes", order: 0, color: Color.metric.data.throughput.write, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], { setAggregated: true });
      tabFactory.addSubtab("Docker", "docker-read-io", "Read IO", [
        { metric: "read_io", order: 0, color: Color.metric.iops.read, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], { setAggregated: true });
      tabFactory.addSubtab("Docker", "docker-write-io", "Write IO", [
        { metric: "write_io", order: 0, color: Color.metric.iops.write, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], { setAggregated: true });
      tabFactory.addSubtab("Docker", "docker-lan-in", "LAN In", [
        { metric: "rx_bytes", order: 0, color: Color.metric.network.throughput.read, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], { setAggregated: true });
      tabFactory.addSubtab("Docker", "docker-lan-out", "LAN Out", [
        { metric: "tx_bytes", order: 0, color: Color.metric.network.throughput.write, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], { setAggregated: true });
      tabFactory.addSubtab("Docker", "docker-size", "Size", [
        { metric: "size_root_fs", order: 0, color: Color.metric.primary, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], { setAggregated: true });
      tabFactory.addSubtab("Docker", "docker-size-rw", "Size RW", [
        { metric: "size_rw", order: 0, color: Color.metric.primary, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], { setAggregated: true });


      let volumeItems = await this.objectItemsRepository.find({
        where: {
          hw_type: "docker",
          subsystem: 'volume',
          parents: {
            parent: this.itemId
          }
        },
        relations: {
          parents: true
        }
      });

      if (volumeItems.length >= 1) {
        const volumeTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.DOCKER, "volume", volumeItems.map(volume => volume.item_id));
        volumeTabFactory.addSubtab("Docker", "docker-volume-size", "Volumes", [
          { metric: "size", order: 0, color: Color.metric.primary, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
        ], { setAggregated: true });
      }

      tabs.push(...tabFactory.getTabs());

    }

    let seas = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'sea',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });

    if (seas.length >= 1) {
      const seaTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, 'sea', seas.map(sea => sea.item_id));
      const seaTrafficBox = seaTabFactory.buildBox([
        { metric: 'trans_bytes', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
        { metric: 'recv_bytes', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
      ], BOX_TYPE.FourGraphBox, undefined, { setAggregated: true });
      const seaPacketsBox = seaTabFactory.buildBox([
        { metric: 'trans_packets', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
        { metric: 'recv_packets', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
      ], BOX_TYPE.FourGraphBox, undefined, { setAggregated: true });
      seaTabFactory.addContentTab('SEA', [
        seaTrafficBox,
        { type: BOX_TYPE.TextBox, styleClass: TEXT_STYLE_CLASS.h2, text: "Packets" } as TextBox,
        seaPacketsBox,
      ], { tabId: 'os-sea' });
      tabs.push(...seaTabFactory.getTabs());
    }

    const itemProperties_ame = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'ame_ratio' } });
    if ((this.itemId.startsWith('power_') || this.itemId.startsWith('cloud_power')) && itemProperties_ame) {
      const ameTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, 'server', [this.itemId]);
      ameTabFactory.addTab('AME', [
        { metric: 'ame_compres', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
        { metric: 'ame_deficit', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
      ], { tabId: 'os-ame' });
      tabs.push(...ameTabFactory.getTabs());
    }

    let wlms = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'wlm',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });
    if (wlms.length >= 1) {
      const wlmItemIds = wlms.filter(wlm => wlm.label.indexOf("TOTAL") === -1).map(wlm => wlm.item_id);
      const wlmTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, 'wlm', wlmItemIds);
      wlmTabFactory.addSubtab('WLM', 'os-wlm-cpu', 'CPU', {
        metric: 'wlm_cpu', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items
      }, { setAggregated: true });
      wlmTabFactory.addSubtab('WLM', 'os-wlm-mem', 'MEM', {
        metric: 'wlm_mem', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items
      }, { setAggregated: true });
      wlmTabFactory.addSubtab('WLM', 'os-wlm-dkio', 'DKIO', {
        metric: 'wlm_dkio', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items
      }, { setAggregated: true });

      tabs.push(...wlmTabFactory.getTabs());
    }

    // ====== ZFS =======
    if (this.itemId.startsWith('Linux_')) {
      // Check if ZFS exists
      const hasZfs = await this.itemPropertiesRepository.findOne({
        where: {
          item_id: this.itemId,
          property_name: 'zfs-pool',
        },
      });

      if (hasZfs) {
        const zfsTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, 'zfs_pool', []);
        // NOTE: ZFS graphs are all forced to the 'day' interval (GRAPH_INTERVAL.day),
        // same non-standard FourGraphBox.interval override as NFS above - built via
        // buildBox + a manual interval assignment.
        const buildZfsBox = (subsystem: string, itemIds: string[], mp: MetricWithDefault[] | MetricWithDefault, options: TabOptions = {}) => {
          zfsTabFactory.setSubsystem(subsystem);
          zfsTabFactory.setItems(itemIds);
          const box = zfsTabFactory.buildBox(mp, BOX_TYPE.FourGraphBox, undefined, options);
          (box as unknown as { interval: string; }).interval = GRAPH_INTERVAL.day;
          return box;
        };
        const zfsConf = await this.itemPropertiesRepository.findOne({
          where: {
            item_id: this.itemId,
            property_name: 'ZFS',
          },
        });

        const zfsPools = await this.objectItemsRepository.find({
          where: {
            hw_type: this.hwType,
            subsystem: 'zfs_pool',
            parents: { parent: this.itemId },
          },
          relations: { parents: true },
        });

        const poolIds = zfsPools.map(p => p.item_id);

        const zfsVolumes = await this.objectItemsRepository.find({
          where: {
            hw_type: this.hwType,
            subsystem: 'zfs_volume',
            parents: { parent: In(poolIds) },
          },
          relations: { parents: true },
        });

        const volumeIds = zfsVolumes.map(v => v.item_id);

        const zfsDisks = await this.objectItemsRepository.find({
          where: {
            hw_type: this.hwType,
            subsystem: 'zfs_disk',
            parents: { parent: In(volumeIds) },
          },
          relations: { parents: true },
        });

        const diskIds = zfsDisks.map(d => d.item_id);

        async function loadZfsProps(items: any[]) {
          if (items.length === 0) return {};

          const ids = items.map(i => i.item_id);

          const data = await this.itemPropertiesRepository.find({
            where: [
              { property_name: ILike(`%size%`), item_id: In(ids) },
              { property_name: ILike(`%health%`), item_id: In(ids) }
            ]
          });

          const map: Record<string, Record<string, string>> = {};

          for (const row of data) {
            if (!map[row.item_id]) map[row.item_id] = {};
            if (row.property_name.includes('size'))
              map[row.item_id].size = row.property_value || 'UNKNOWN';
            if (row.property_name.includes('health'))
              map[row.item_id].health = row.property_value || 'UNKNOWN';
          }

          return map;
        }

        const poolProps = await loadZfsProps.call(this, zfsPools);
        const diskProps = await loadZfsProps.call(this, zfsDisks);

        // TABLE
        if (zfsConf?.property_value) {

          const zfsData = JSON.parse(zfsConf.property_value);

          const poolMirrorDiskTable = new Table()
            .addHeader({ value: 'Pool' })
            .addHeader({ value: 'VDEV / Volume' })
            .addHeader({ value: 'Disks' })
            .addHeader({ value: 'Size [GiB]' })
            .addHeader({ value: 'Health' });

          for (const poolName of Object.keys(zfsData)) {

            const poolItemId = `${this.itemId}.${poolName}`;
            const poolSize = poolProps[poolItemId]?.size || 'UNKNOWN';
            const poolHealth = poolProps[poolItemId]?.health || 'UNKNOWN';

            const vdevs = zfsData[poolName].vdevs || {};

            // pool withou volume
            if (Object.keys(vdevs).length === 0) {
              poolMirrorDiskTable.addRow([
                { order: 0, value: poolName },
                { order: 1, value: '-' },
                { order: 2, value: '-' },
                { order: 3, value: poolSize },
                { order: 4, value: poolHealth },
              ]);
              continue;
            }

            // pool with dev
            for (const vdevName of Object.keys(vdevs)) {

              const rawDisks = vdevs[vdevName] || [];

              const disks = Array.isArray(rawDisks)
                ? rawDisks
                : Object.values(rawDisks);

              // volume without disks
              if (disks.length === 0) {
                poolMirrorDiskTable.addRow([
                  { order: 0, value: poolName },
                  { order: 1, value: vdevName },
                  { order: 2, value: '-' },
                  { order: 3, value: poolSize },
                  { order: 4, value: poolHealth },
                ]);
                continue;
              }

              poolMirrorDiskTable.addRow([
                { order: 0, value: poolName },
                { order: 1, value: vdevName },
                { order: 2, value: disks.join(', ') },
                { order: 3, value: poolSize },
                { order: 4, value: poolHealth },
              ]);
            }
          }
          const diskTable = new Table()
            .addHeader({ value: 'Disk' })
            .addHeader({ value: 'VDEV / Volume' })
            .addHeader({ value: 'Pool' })
            .addHeader({ value: 'Size [GiB]' })
            .addHeader({ value: 'Health' });

          for (const poolName of Object.keys(zfsData)) {

            const poolItemId = `${this.itemId}.${poolName}`;
            const poolSize = poolProps[poolItemId]?.size || 'UNKNOWN';
            const poolHealth = poolProps[poolItemId]?.health || 'UNKNOWN';

            const vdevs = zfsData[poolName].vdevs;

            for (const vdevName of Object.keys(vdevs)) {

              const disks = vdevs[vdevName];

              for (const diskName of disks) {

                const diskItemId = `${this.itemId}.${diskName}`;
                const diskSize = diskProps?.[diskItemId]?.size || 'UNKNOWN';
                const diskHealth = diskProps?.[diskItemId]?.health || 'UNKNOWN';

                diskTable.addRow([
                  { order: 0, value: diskName },
                  { order: 1, value: vdevName },
                  { order: 2, value: poolName },
                  { order: 3, value: diskSize },
                  { order: 4, value: diskHealth },
                ]);
              }
            }
          }

          zfsTabFactory.addContentSubtab('ZFS', 'os-zfs-config', 'CFG', [
            poolMirrorDiskTable.generateBox(),
            diskTable.generateBox()
          ]);
        }

        // GRAPHS
        zfsTabFactory.addContentSubtab('ZFS', 'os-zfs-pool-io', 'Pool IO', [buildZfsBox('zfs_pool', poolIds, [
          { metric: 'read_iops', type: CHART_TYPE.line, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
          { metric: 'write_iops', type: CHART_TYPE.line, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
        ], { setAggregated: true, label: 'Pool' })]);

        zfsTabFactory.addContentSubtab('ZFS', 'os-zfs-pool-data', 'Pool Data', [buildZfsBox('zfs_pool', poolIds, [
          { metric: 'read_data', type: CHART_TYPE.line, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
          { metric: 'write_data', type: CHART_TYPE.line, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
        ], { setAggregated: true, label: 'Pool' })]);

        const zfsVolumeParent = { label: 'Pool', subsystem: 'zfs_pool' };

        zfsTabFactory.addContentSubtab('ZFS', 'os-zfs-volume-io', 'VDEV IO', [buildZfsBox('zfs_volume', volumeIds, [
          { metric: 'read_iops', type: CHART_TYPE.line, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
          { metric: 'write_iops', type: CHART_TYPE.line, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
        ], { setAggregated: true, label: 'VDEV', parent: zfsVolumeParent })]);

        zfsTabFactory.addContentSubtab('ZFS', 'os-zfs-volume-data', 'VDEV Data', [buildZfsBox('zfs_volume', volumeIds, [
          { metric: 'read_data', type: CHART_TYPE.line, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
          { metric: 'write_data', type: CHART_TYPE.line, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
        ], { setAggregated: true, label: 'VDEV', parent: zfsVolumeParent })]);

        zfsTabFactory.addContentSubtab('ZFS', 'os-zfs-disk-io', 'Disk IO', [buildZfsBox('zfs_disk', diskIds, [
          { metric: 'read_iops', type: CHART_TYPE.line, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
          { metric: 'write_iops', type: CHART_TYPE.line, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
        ], { setAggregated: true, label: 'Disk', parent: zfsVolumeParent })]);

        zfsTabFactory.addContentSubtab('ZFS', 'os-zfs-disk-data', 'Disk Data', [buildZfsBox('zfs_disk', diskIds, [
          { metric: 'read_data', type: CHART_TYPE.line, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
          { metric: 'write_data', type: CHART_TYPE.line, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
        ], { setAggregated: true, label: 'Disk', parent: zfsVolumeParent })]);

        zfsTabFactory.addContentSubtab('ZFS', 'os-zfs-pool-size', 'Pool Size', [buildZfsBox('zfs_pool', poolIds, {
          metric: 'memory_size', type: CHART_TYPE.line, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items
        }, { setAggregated: true, label: 'Pool' })]);

        zfsTabFactory.addContentSubtab('ZFS', 'os-zfs-pool-alloc', 'Pool Alloc', [buildZfsBox('zfs_pool', poolIds, {
          metric: 'memory_allocated', type: CHART_TYPE.line, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items
        }, { setAggregated: true, label: 'Pool' })]);

        zfsTabFactory.addContentSubtab('ZFS', 'os-zfs-pool-free', 'Pool Free', [buildZfsBox('zfs_pool', poolIds, {
          metric: 'memory_free', type: CHART_TYPE.line, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items
        }, { setAggregated: true, label: 'Pool' })]);

        zfsTabFactory.addContentSubtab('ZFS', 'os-zfs-pool-percent', 'Pool Used %', [buildZfsBox('zfs_pool', poolIds, {
          metric: 'capacity_used_percent', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items
        }, { setAggregated: true, label: 'Pool' })]);

        zfsTabFactory.addContentSubtab('ZFS', 'os-zfs-pool-frag-percent', 'Pool Fragmentation %', [buildZfsBox('zfs_pool', poolIds, {
          metric: 'fragmentation_percent', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items
        }, { setAggregated: true, label: 'Pool' })]);

        zfsTabFactory.addContentSubtab('ZFS', 'os-zfs-volume-mem-alloc', 'VDEV Mem Alloc', [buildZfsBox('zfs_volume', volumeIds, {
          metric: 'memory_allocated', type: CHART_TYPE.line, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items
        }, { setAggregated: true, label: 'VDEV', parent: zfsVolumeParent })]);

        zfsTabFactory.addContentSubtab('ZFS', 'os-zfs-volume-mem-free', 'VDEV Mem Free', [buildZfsBox('zfs_volume', volumeIds, {
          metric: 'memory_free', type: CHART_TYPE.line, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items
        }, { setAggregated: true, label: 'VDEV', parent: zfsVolumeParent })]);

        zfsTabFactory.addContentSubtab('ZFS', 'os-zfs-cache', 'Cache %', [buildZfsBox('server', [this.itemId], [
          { metric: 'hit_percent', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
          { metric: 'ioh_percent', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
          { metric: 'miss_percent', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
          { metric: 'l2hit_percent', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
          { metric: 'l2miss_percent', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
          { metric: 'l2miss_pref', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
        ], { label: 'Cache' })]);

        tabs.push(...zfsTabFactory.getTabs());
      }
    }

    // PSI
    if (this.itemId.startsWith('Linux_') || this.itemId.startsWith('power_')) {
      const hasPsi = await this.itemPropertiesRepository.findOne({
        where: {
          item_id: this.itemId,
          property_name: 'psi-stat',
        },
      });
      if (hasPsi) {
        const psiTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, 'server', [this.itemId]);
        psiTabFactory.addSubtab('Pressure', 'psi-cpu', 'CPU', [
          { metric: 'psi_cpu_full', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
          { metric: 'psi_cpu_some', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
        ], { help: psiHelp });
        psiTabFactory.addSubtab('Pressure', 'psi-mem', 'Memory', [
          { metric: 'psi_memory_full', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
          { metric: 'psi_memory_some', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
        ], { help: psiHelp });
        psiTabFactory.addSubtab('Pressure', 'psi-io', 'IO', [
          { metric: 'psi_io_full', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
          { metric: 'psi_io_some', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
        ], { help: psiHelp });
        tabs.push(...psiTabFactory.getTabs());
      }
    }

    // ====== FILESYSTEM ======

    const subTabs: Tab[] = [];

    let fs_usage = await this.objectItemsRepository.find({
      where: {
        hw_type: "linux",
        subsystem: 'fs',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });

    const itemProperties = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'FS' } });
    let fsTable = new Table()
      .addHeader({ value: 'Filesystem' })
      .addHeader({ value: 'Total[GB]', number: true })
      .addHeader({ value: 'Used[GB]', number: true })
      .addHeader({ value: 'Available[GB]', number: true })
      .addHeader({ value: 'Usage[%]', number: true })
      .addHeader({ value: 'Mounted on' });
    if (itemProperties) {
      let fsLines: { [item_id: string]: { total: string; used: string; label: string; available: string; usage: string; mounted_on: string; }; } = JSON.parse(itemProperties.property_value);
      for (const itemId in fsLines) {
        const line = fsLines[itemId];
        fsTable.addRow([
          { order: 0, value: line.label },
          { order: 1, value: line.total ? +line.total.replace(/^(\d+\.\d).*$/, '$1') : "" },
          { order: 2, value: line.used ? +line.used.replace(/^(\d+\.\d).*$/, '$1') : "" },
          { order: 3, value: line.available ? +line.available.replace(/^(\d+\.\d).*$/, '$1') : "" },
          { order: 4, value: line.usage ? +line.usage : "" },
          { order: 5, value: line.mounted_on },
        ]);
      }

      fsTable.sortByIndex(4);

      subTabs.push({
        title: "Table",
        content: [
          fsTable.generateBox()
        ]
      });
    }

    const properties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId } });
    const itemPropertiesVolumes = properties.find(p => p.property_name === 'volgroup_list');

    let volumeTable = new Table()
      .addHeader({ value: 'Volume group' })
      .addHeader({ value: 'Filesystem', newLines: true })
      .addHeader({ value: 'LUN ID', newLines: true })
      .addHeader({ value: 'Disk', newLines: true });
    // .addHeader({ value: 'Volume', newLines: true })
    // .addHeader({ value: 'Pool', newLines: true })
    // .addHeader({ value: 'Storage', newLines: true })

    let hdiskTable = new Table()
      .addHeader({ value: 'Disk' })
      .addHeader({ value: 'LUN ID' })
      .addHeader({ value: 'Volume' })
      .addHeader({ value: 'Pool' })
      .addHeader({ value: 'Storage' });
    let lvmTab = null;
    if (itemPropertiesVolumes) {
      let volumeData: {
        [volume_group: string]: {
          logical_volumes?: { [lv: string]: { filesystem?: string; disks?: string[]; }; };
          disks?: Record<string, string> | string[];
          filesystems?: string[];
          lun_id?: string[];
          "disk-lun_id"?: Record<string, string>;
        };
      } = JSON.parse(itemPropertiesVolumes.property_value);

      const isNewFormat = Object.values(volumeData).some(vg => 'logical_volumes' in vg);
      if (isNewFormat) {
        volumeTable = new Table()
          .addHeader({ value: 'Volume group' })
          .addHeader({ value: 'Logical Volume' })
          .addHeader({ value: 'Filesystem' })
          .addHeader({ value: 'LUN ID' })
          .addHeader({ value: 'Disk' });
      }

      const volIds = isNewFormat
        ? Object.keys(volumeData).flatMap(key => Object.values(volumeData[key].disks as Record<string, string> || {})).filter(id => id && id !== '-')
        : Object.keys(volumeData).flatMap(key => volumeData[key].lun_id || []).filter(Boolean);
      const lowerCaseVolIds = volIds.map(id => id.toLowerCase());
      const wwnItems = await this.storageMappingRepository.findBy([{ wwn: In(volIds.map(w => w.toUpperCase())) }, { wwn: In(lowerCaseVolIds) }]);
      const volumes = await this.objectItemsRepository.find({
        where: {
          subsystem: 'volume',
          item_id: In(wwnItems.map(item => item.item_id)),
        },
        relations: {
          parents: {
            _parent: true
          },
          mappings: true
        }
      });

      const vol_id_map: {
        [volume_id: string]: {
          volume: ObjectItem,
          pool: ObjectItem,
          storage: ObjectItem,
        };
      } = {};

      for (const volume of volumes) {
        const parent = volume.parents?.find(parent => parent?._parent?.subsystem === 'device');
        const pool = volume.parents?.find(parent => parent?._parent?.subsystem === 'pool');
        if (parent && volume.mappings) {
          const lunId = volume.mappings.find(m => lowerCaseVolIds.includes(m.wwn.toLowerCase()));
          if (lunId) {
            vol_id_map[lunId.wwn.toLowerCase()] = {
              volume: volume,
              pool: pool ? pool._parent : undefined,
              storage: parent._parent
            };
          }
        }
      }

      for (const vg of Object.keys(volumeData).sort()) {
        const volume = volumeData[vg];

        if (isNewFormat) {
          for (const lv of Object.keys(volume.logical_volumes || {}).sort()) {
            const lvData = volume.logical_volumes[lv];
            const fs = lvData.filesystem || '-';
            for (const disk of (lvData.disks || [])) {
              const lun = (volume.disks as Record<string, string> || {})[disk] || '-';
              volumeTable.addRow([
                { order: 0, value: vg },
                { order: 1, value: lv },
                { order: 2, value: fs },
                { order: 3, value: lun },
                { order: 4, value: disk },
              ]);
            }
          }
          for (const hd of Object.keys(volume.disks as Record<string, string> || {})) {
            const lun = (volume.disks as Record<string, string>)[hd];
            if (lun && lun !== '-') {
              const vol = vol_id_map[lun.toLowerCase()];
              if (vol) {
                hdiskTable.addRow([
                  { order: 0, value: hd },
                  { order: 1, value: lun },
                  { order: 2, value: vol.volume.label, url: URL.generate(vol.volume.hw_type, "volume", vol.volume.item_id) },
                  { order: 3, value: vol.pool ? vol.pool.label : "", url: vol.pool ? URL.generate(vol.pool.hw_type, "pool", vol.pool.item_id) : undefined },
                  { order: 4, value: vol.storage.label, url: URL.generate(vol.storage.hw_type, "device", vol.storage.item_id) }
                ]);
              }
            }
          }
        } else {
          const fsCell = (volume.filesystems || []).map(fs => `${fs}`).join('\n');

          const diskLunMap = volume["disk-lun_id"];
          const disksForCell = diskLunMap ? Object.keys(diskLunMap) : (volume.disks as string[] || []);
          const diskCell = disksForCell.map(disk => `${disk}`).join('\n');
          const lunCell = diskLunMap
            ? disksForCell.map(disk => `${diskLunMap[disk] || '-'}`).join('\n')
            : (volume.lun_id || []).map(lun => `${lun}`).join('\n');

          if (volume["disk-lun_id"]) {
            for (const hd of Object.keys(volume["disk-lun_id"])) {
              const lun = volume["disk-lun_id"][hd];
              if (lun) {
                const vol = vol_id_map[lun.toLowerCase()];
                if (vol) {
                  hdiskTable.addRow([
                    { order: 0, value: hd },
                    { order: 1, value: lun },
                    { order: 2, value: vol.volume.label, url: URL.generate(vol.volume.hw_type, "volume", vol.volume.item_id) },
                    { order: 3, value: vol.pool ? vol.pool.label : "", url: vol.pool ? URL.generate(vol.pool.hw_type, "pool", vol.pool.item_id) : undefined },
                    { order: 4, value: vol.storage.label, url: URL.generate(vol.storage.hw_type, "device", vol.storage.item_id) }
                  ]);
                }
              }
            }
          }

          volumeTable.addRow([
            { order: 0, value: vg },
            { order: 1, value: fsCell },
            { order: 2, value: lunCell },
            { order: 3, value: diskCell },
          ]);
        }
      }

      lvmTab = {
        title: "LVM",
        tabId: 'os-lvm',
        content: [
          volumeTable.generateBox(),
          hdiskTable.generateBox()
        ]
      };

      if (properties.find(p => p.property_name === 'volgroup_list')) {
        topologies.push({
          label: "LVM / Filesystem",
          type: "linux-volume",
          hw_type: 'vmware',
          item_id: this.itemId ? this.itemId : undefined
        });
      }
      subTabs.push(lvmTab);
    }

    const itemPropertiesLinuxVolumes = properties.find(p => p.property_name === 'linux_volgroup_list');

    if (itemPropertiesLinuxVolumes) {
      let volumeData: {
        [volume_group: string]: {
          logical_volumes?: { [lv: string]: { filesystem?: string; disks?: string[]; }; };
          disks?: Record<string, string>;
        };
      } = JSON.parse(itemPropertiesLinuxVolumes.property_value);

      let linuxVolumeTable = new Table()
        .addHeader({ value: 'Volume group' })
        .addHeader({ value: 'Logical Volume' })
        .addHeader({ value: 'Filesystem' })
        .addHeader({ value: 'LUN ID' })
        .addHeader({ value: 'Disk' });

      let linuxHdiskTable = new Table()
        .addHeader({ value: 'Disk' })
        .addHeader({ value: 'LUN ID' })
        .addHeader({ value: 'Volume' })
        .addHeader({ value: 'Pool' })
        .addHeader({ value: 'Storage' });

      const volIds = Object.keys(volumeData).flatMap(key => Object.values(volumeData[key].disks || {})).filter(id => id && id !== '-');
      const lowerCaseVolIds = volIds.map(id => id.toLowerCase());
      const wwnItems = await this.storageMappingRepository.findBy([
        { wwn: In(volIds.map(w => w.toUpperCase())) },
        { wwn: In(lowerCaseVolIds) }
      ]);

      const volumes = await this.objectItemsRepository.find({
        where: {
          subsystem: 'volume',
          item_id: In(wwnItems.map(item => item.item_id)),
        },
        relations: {
          parents: {
            _parent: true
          },
          mappings: true
        }
      });

      const vol_id_map: {
        [volume_id: string]: {
          volume: ObjectItem,
          pool: ObjectItem,
          storage: ObjectItem,
        };
      } = {};

      for (const volume of volumes) {
        const parent = volume.parents?.find(p => p?._parent.subsystem === 'device');
        const pool = volume.parents?.find(p => p?._parent.subsystem === 'pool');
        if (parent && volume.mappings) {
          const lunId = volume.mappings.find(m => lowerCaseVolIds.includes(m.wwn.toLowerCase()));
          if (lunId) {
            vol_id_map[lunId.wwn.toLowerCase()] = {
              volume: volume,
              pool: pool ? pool._parent : undefined,
              storage: parent._parent
            };
          }
        }
      }

      for (const vg of Object.keys(volumeData).sort()) {
        const volume = volumeData[vg];

        for (const lv of Object.keys(volume.logical_volumes || {}).sort()) {
          const lvData = volume.logical_volumes[lv];
          const fs = lvData.filesystem || '-';
          for (const disk of (lvData.disks || [])) {
            const lun = (volume.disks || {})[disk] || '-';
            linuxVolumeTable.addRow([
              { order: 0, value: vg },
              { order: 1, value: lv },
              { order: 2, value: fs },
              { order: 3, value: lun },
              { order: 4, value: disk },
            ]);
          }
        }

        for (const hd of Object.keys(volume.disks || {})) {
          const lun = volume.disks[hd];
          if (lun && lun !== '-') {
            const vol = vol_id_map[lun.toLowerCase()];
            if (vol) {
              linuxHdiskTable.addRow([
                { order: 0, value: hd },
                { order: 1, value: lun },
                { order: 2, value: vol.volume.label, url: URL.generate(vol.volume.hw_type, "volume", vol.volume.item_id) },
                { order: 3, value: vol.pool ? vol.pool.label : "", url: vol.pool ? URL.generate(vol.pool.hw_type, "pool", vol.pool.item_id) : undefined },
                { order: 4, value: vol.storage.label, url: URL.generate(vol.storage.hw_type, "device", vol.storage.item_id) }
              ]);
            }
          }
        }
      }

      lvmTab = {
        title: "LVM",
        tabId: 'os-lvm',
        content: [
          linuxVolumeTable.generateBox(),
          linuxHdiskTable.generateBox()
        ]
      };

      // --- Topology tab ---
      if (topologies.findIndex(t => t.type === 'linux-volume') === -1) {
        topologies.push({
          label: "LVM / Filesystem",
          type: "linux-volume",
          hw_type: 'vmware',
          item_id: this.itemId ? this.itemId : undefined
        });
      }
      if (properties.find(p => p.property_name === 'disk_wwn_topo')) {
        topologies.push({
          label: "Disk - Volume",
          type: "linux-disk-volume",
          item_id: this.itemId ? this.itemId : undefined
        });
        topologies.push({
          label: "Multipath",
          type: "linux-disk-volume-multipath",
          item_id: this.itemId ? this.itemId : undefined
        });
      }
    }
    if (fs_usage.length >= 1) {

      const itemIds = fs_usage.map(fs_usage_p => fs_usage_p.item_id);
      //const mountedOn = await ItemPropertiesWrapper.getProperty(itemIds, 'mounted_on');
      const filesystem_label = await ItemPropertiesWrapper.getProperty(itemIds, 'filesystem');


      // Same 'day'-interval override hack as NFS/ZFS above.
      const fsGraphTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, 'fs', fs_usage.map(fs_usage_p => fs_usage_p.item_id));
      const fsGraphOptions = {
        setAggregated: true, label: 'Mounted on', minInterval: 60,
        properties: [{ label: "Filesystem", values: filesystem_label }]
      };
      const buildFsGraphBox = (mp: MetricWithDefault[] | MetricWithDefault) => {
        const box = fsGraphTabFactory.buildBox(mp, BOX_TYPE.FourGraphBox, undefined, fsGraphOptions);
        (box as unknown as { interval: string; }).interval = GRAPH_INTERVAL.day;
        return box;
      };

      subTabs.push({
        title: 'Total',
        tabId: 'os-fs-total',
        content: [buildFsGraphBox({ metric: 'fs_total', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items })],
      });

      subTabs.push({
        title: 'Used',
        tabId: 'os-fs-used',
        content: [buildFsGraphBox({ metric: 'fs_used', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items })],
      });

      subTabs.push({
        title: 'Available',
        tabId: 'os-fs-available',
        content: [buildFsGraphBox({ metric: 'fs_available', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items })],
      });

      subTabs.push({
        title: 'Usage %',
        tabId: 'os-fs-usage',
        content: [buildFsGraphBox({ metric: 'fs_usage', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items })],
      });
    }

    // Topology tab
    if (topologies.length > 0) {
      let content: Array<HtmlTextBox | TopologyRequestBox> = [];
      const isFree = !(await License.checkTechnology('linux'));
      if (isFree) {
        content.push(
          Topology.getTopologyLicenseBox('Linux')
        );
      } else {
        content.push({
          type: BOX_TYPE.TopologyRequestBox,
          topologies: topologies
        } as TopologyRequestBox);
      }

      tabs.push({
        title: 'Topology',
        content: content,
      });
    }

    tabs.push({
      title: 'FS',
      content: [],
      subTabs: subTabs
    });

    if (lvmTab) {
      tabs.push(lvmTab);
    }

    // Logs
    if (this.itemId.startsWith('power_') || this.itemId.startsWith('cloud_power') || this.itemId.startsWith('skytap_')) {
      const idWithoutPrefix = this.itemId.replace(/^(power_|cloud_power_|skytap_)/, '');

      if ((await getDataSource().getRepository(LogAix).findOne({
        where: {
          item_id: this.itemId
        }
      })) !== null) {
        tabs.push({
          title: 'ErrLog',
          content: [{
            type: BOX_TYPE.LogRequestBox,
            item_ids: [this.itemId],
            show: {
              item: false,
              parent: false,
              severity: true
            },
            source: 'aix'
          } as LogRequestBox],
          help: {
            url: "https://xormon.com/error-log-monitoring.php",
            text: "How it works?",
          },
        });
      }

      // OLD AIX LOGS
      // const logTable = await LogWrapper.aixTable(this.request, this.hwType, idWithoutPrefix);
      // if (logTable) {
      //   tabs.push({
      //     title: 'ErrLog',
      //     content: [logTable],
      //   });
      // }
    } else if (this.itemId.startsWith('Linux_')) {
      const availaibleProps = properties.find(p => p.property_name === 'syslog');
      tabs.push({
        title: 'Logs',
        content: [{
          type: BOX_TYPE.LogRequestBox,
          item_ids: [this.itemId],
          show: {
            item: false,
            parent: false,
            severity: true
          },
          source: "linux",
          available: availaibleProps ? availaibleProps.property_value === 'false' ? false : true : true //needs to be true if no property is found, because the default is true
        } as LogRequestBox],
      });
    }

    // Multipath Linux
    const itemPropertiesMultiLin = await this.itemPropertiesRepository.findOne({
      where: {
        item_id: this.itemId,
        property_name: 'MULTILIN',
        _item: {
          updatedAt: MoreThan(new Date(Date.now() - 24 * 60 * 60 * 1000)) // only show if updated in the last 24h
        }
      },
      relations: {
        _item: true
      }
    });
    if (itemPropertiesMultiLin) {
      let LinuxMultiTable = new Table()
        .addHeader({ value: 'WWID', trim: false })
        .addHeader({ value: 'Alias', trim: false })
        .addHeader({ value: 'Attributes', trim: false })
        .addHeader({ value: 'Paths', trim: false, linuxMpath: true });
      let MultipathLines: { [item_id: string]: { wwid: string; alias: string; attributes: string; paths: string; status?: string; }; } = JSON.parse(itemPropertiesMultiLin.property_value);
      // older agents don't send the status - show the column only when at least one disk has it
      const hasStatus = Object.values(MultipathLines).some((line) => !!line.status);
      if (hasStatus) {
        LinuxMultiTable.addHeader({ value: 'Status' });
      }
      for (const itemId in MultipathLines) {
        const line = MultipathLines[itemId];
        let formattedPaths = line.paths.replace(/\//g, '\n').trimEnd();
        const row: ITableColumn[] = [
          { order: 0, value: line.wwid },
          { order: 1, value: line.alias },
          { order: 2, value: line.attributes },
          { order: 3, value: formattedPaths },
        ];
        if (hasStatus) {
          const status = (line.status ?? '').trim();
          let statusColor: string | undefined;
          if (status.includes('OK')) {
            statusColor = Color.linux.status.ok;
          }
          else if (status.includes('Critical')) {
            statusColor = Color.linux.status.critical;
          }
          else if (status.includes('Warning')) {
            statusColor = Color.linux.status.warning;
          }
          row.push({ order: 4, value: status, bgColor: statusColor });
        }
        LinuxMultiTable.addRow(row);
      }
      tabs.push({
        title: 'Multipath',
        content: [
          LinuxMultiTable.generateBox(),
        ],
      });
    }

    // Multipath AIX
    const itemPropertiesLS = await this.itemPropertiesRepository.findOne({
      where: {
        item_id: this.itemId,
        property_name: 'LSDISK',
        _item: {
          updatedAt: MoreThan(new Date(Date.now() - 24 * 60 * 60 * 1000)) // only show if updated in the last 24h
        }
      }, relations: {
        _item: true
      }
    });
    if (itemPropertiesLS) {
      let lsdiskTable = new Table()
        .addHeader({ value: 'Disk name' })
        .addHeader({ value: 'Disk size[MB]' })
        .addHeader({ value: 'Path properties', trim: false, newLines: true })
        .addHeader({ value: 'Path info', trim: false, newLines: true })
        .addHeader({ value: 'Path status', trim: false, newLines: true })
        .addHeader({ value: 'Status' });

      let lsdiskLines: LsDiskLineT = JSON.parse(itemPropertiesLS.property_value);

      let itemIdMultiLine: {
        [key: string]: LsDiskLineT;
      } = {};

      for (const itemId in lsdiskLines) {
        const line = lsdiskLines[itemId];

        itemIdMultiLine[line.label] = itemIdMultiLine[line.label] ? itemIdMultiLine[line.label] : {
          path_info: "",
          path_prop: "",
          path_stat: "",
          status: "",
          statusColor: "",
          disk_size: ""
        };

        if (line && line.status) {
          if (line.status.includes('OK')) {
            itemIdMultiLine[line.label].statusColor = Color.linux.status.ok;
          }
          else if (line.status.includes('Critical')) {
            itemIdMultiLine[line.label].statusColor = Color.linux.status.critical;
          }
          else if (line.status.includes('Warning')) {
            itemIdMultiLine[line.label].statusColor = Color.linux.status.warning;
          }
        } else {
          line.status = "";
        }

        itemIdMultiLine[line.label].path_prop = !itemIdMultiLine[line.label].path_prop ? line.path_prop : itemIdMultiLine[line.label].path_prop + "\n" + line.path_prop;
        itemIdMultiLine[line.label].path_info = !itemIdMultiLine[line.label].path_info ? line.path_info : itemIdMultiLine[line.label].path_info + "\n" + line.path_info;
        itemIdMultiLine[line.label].path_stat = !itemIdMultiLine[line.label].path_stat ? line.path_stat : itemIdMultiLine[line.label].path_stat + "\n" + line.path_stat;
        itemIdMultiLine[line.label].status = line.status;
        itemIdMultiLine[line.label].disk_size = line.disk_size;

      }

      for (const key in itemIdMultiLine) {
        lsdiskTable.addRow([
          { order: 0, value: key },
          { order: 1, value: +itemIdMultiLine[key].disk_size },
          { order: 2, value: itemIdMultiLine[key].path_prop },
          { order: 3, value: itemIdMultiLine[key].path_info },
          { order: 4, value: itemIdMultiLine[key].path_stat },
          { order: 5, value: itemIdMultiLine[key].status.trim(), bgColor: itemIdMultiLine[key].statusColor },
        ]);
      }

      lsdiskTable.sortByValues(5, ['Critical', 'Warning', 'OK'], true);
      if (itemPropertiesLS) {
        tabs.push({
          title: 'Multipath',
          content: [
            lsdiskTable.generateBox(),
          ],
        });
      }
    }

    // Mapping table
    let mapping = await Mapping.getMappingTab(this.itemId);
    if (mapping) {
      tabs.push(mapping);
    }

    // other self monitoring tabs
    if (isSelfMonitoring) {
      const tasksPage = await (new ApplicationTasksPage()).getPage();
      tabs = tabs.concat(tasksPage.tabs);

      //if (await this.objectItemsRepository.findOneBy({ hw_type: 'database', subsystem: 'schema' })) {
      //  const dbSizePage = await (new DatabaseTotalPage()).getPage();
      //  tabs = tabs.concat(dbSizePage.tabs);
      //}

      let jobs: { hypertable_name: string; job_id: number; last_run_started_at: string; last_successful_finish: string; last_run_status: string; last_run_duration; next_start: string; total_runs: number; total_successes: number; total_failures: number; }[] = [];
      try {
        jobs = await this.objectItemsRepository.query(`
        select
          hypertable_schema,
          hypertable_name,
          job_id,
          to_char(
            last_run_started_at, 'YYYY-MM-DD HH24:MI:SS'
          ) as last_run_started_at,
          to_char(
            last_successful_finish, 'YYYY-MM-DD HH24:MI:SS'
          ) as last_successful_finish,
          last_run_status,
          job_status,
          last_run_duration,
          to_char(
            next_start, 'YYYY-MM-DD HH24:MI:SS'
          ) as next_start,
          total_runs,
          total_successes,
          total_failures
        from
          timescaledb_information.job_stats
        order by
          last_run_duration desc
        limit
          50
        `);
      } catch (error) {
        console.warn(error);
      }
      const toSeconds = (interval: { minutes: number; seconds: number; milliseconds: number; }): number => {
        let seconds = 0;
        if (interval.seconds) {
          seconds += interval.seconds;
        }
        if (interval.milliseconds) {
          seconds += (interval.milliseconds / 1000);
        }
        if (interval.minutes) {
          seconds += (interval.minutes * 60);
        }
        return (Math.round(seconds * 100) / 100);
      };

      let jobsTable = new Table()
        .addHeader({ value: 'Table' })
        .addHeader({ value: 'Job' })
        .addHeader({ value: 'Last run started' })
        .addHeader({ value: 'Last successful finish' })
        .addHeader({ value: 'Last run status' })
        .addHeader({ value: 'Last run duration' })
        .addHeader({ value: 'Next start' })
        .addHeader({ value: 'Total runs' })
        .addHeader({ value: 'Total successes' })
        .addHeader({ value: 'Total failures' });

      for (const job of jobs) {
        jobsTable.addRow([
          { order: 0, value: job.hypertable_name },
          { order: 1, value: job.job_id },
          { order: 2, value: job.last_run_started_at },
          { order: 3, value: job.last_successful_finish },
          { order: 4, value: job.last_run_status },
          { order: 5, value: job.last_run_duration ? toSeconds(job.last_run_duration) : null },
          { order: 6, value: job.next_start },
          { order: 7, value: job.total_runs },
          { order: 8, value: job.total_successes },
          { order: 9, value: job.total_failures },
        ]);
      }

      tabs.push({
        title: 'DB Jobs',
        content: [
          jobsTable.generateBox(),
          {
            type: BOX_TYPE.TextBox,
            text: "Top 50 jobs by duration"
          } as TextBox
        ],
      });

      // Health check box — inserted as second tab
      tabs.splice(1, 0, {
        title: 'Health Check',
        content: [{
          type: BOX_TYPE.HealthCheckBox,
        } as HealthCheckBox]
      });
    }

    this.page = new Page(title, tabs);
    return this.page;
  }

}

export class LinuxMetrics {
  static Metric = class extends Metric {
    constructor(subsystem: string, metric: string) {
      super();
      this.metric = metric;

      const definition = MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, subsystem, metric);
      if (definition) {
        Object.assign(this, definition);
      }
    }
    getGraph(type: ChartType, stacked?: boolean, order?: number, color?: string) {
      this.type = type;
      this.stacked = stacked ? stacked : false;
      this.order = order ? order : 0;
      this.color = color ? color : undefined;
      return this;
    }
    getAggrGraph(type: ChartType, stacked?: boolean, order?: number, aggregate?: MetricAggregate) {
      this.type = type;
      this.stacked = stacked ? stacked : false;
      this.order = order ? order : 0;
      this.aggregate = aggregate ? aggregate : METRIC_AGGREGATE.items;
      return this;
    }
  };
}

// Plain metric params for the 'server' subsystem, fed through GraphBuilder.addMetric()
// (which merges in the registry definition and resolves the color) rather than
// hand-written Metric subclasses.
export const LinuxOldMetrics: Record<string, Partial<Metric> & { metric: string; }> = {
  cpuSys: { type: CHART_TYPE.area, stacked: true, metric: 'cpu_sys', order: 2, color: Color.linux.metric.cpu.sys },
  cpuUsr: { type: CHART_TYPE.area, stacked: true, metric: 'cpu_usr', order: 3, color: Color.linux.metric.cpu.usr },
  cpuWait: { type: CHART_TYPE.area, stacked: true, metric: 'cpu_wait', order: 1, color: Color.linux.metric.cpu.wait },
  cpuStolen: { type: CHART_TYPE.area, stacked: true, metric: 'cpu_stolen', order: 0, color: Color.linux.metric.cpu.stolen },
  cpuIdle: { type: CHART_TYPE.area, stacked: true, metric: 'cpu_idle', order: 4, color: Color.linux.metric.cpu.idle },
  cpuUtilPercent: { type: CHART_TYPE.line, stacked: false, metric: 'cpu_util', order: 2, color: Color.linux.metric.cpu.util },

  // LAN
  sendBytes: { type: CHART_TYPE.line, stacked: true, metric: 'send_bytes', order: 3, color: Color.metric.network.throughput.write },
  receivedBytes: { type: CHART_TYPE.line, stacked: true, metric: 'received_bytes', order: 3, color: Color.metric.network.throughput.read },

  // MEM
  memoryTotal: { type: CHART_TYPE.line, stacked: false, metric: 'mem_total', order: 8, color: Color.linux.metric.memory.total },
  memory2: { type: CHART_TYPE.line, stacked: false, metric: 'mem2', order: 7, color: Color.linux.metric.memory.mem2 },
  memoryFree: { type: CHART_TYPE.line, stacked: true, metric: 'mem_free', order: 5, color: Color.linux.metric.memory.free },
  memory4: { type: CHART_TYPE.line, stacked: true, metric: 'mem4', order: 3, color: Color.linux.metric.memory.mem4 },
  memoryUsed: { type: CHART_TYPE.line, stacked: true, metric: 'mem_used', order: 2, color: Color.linux.metric.memory.used },
  memoryFSCache: { type: CHART_TYPE.line, stacked: true, metric: 'mem_fs_cache', order: 4, color: Color.linux.metric.memory.cache },
  memoryUtilPercent: { type: CHART_TYPE.line, stacked: false, metric: 'mem_util', order: 4, color: Color.linux.metric.memory.util },
  memoryWTSize: { type: CHART_TYPE.line, stacked: true, metric: 'wtsize', order: 6, color: Color.linux.metric.memory.wtsize },

  // PGS
  paging1: { type: CHART_TYPE.line, stacked: true, metric: 'pgs1', order: 5, color: Color.linux.metric.pages.pgs1 },
  paging2: { type: CHART_TYPE.line, stacked: true, metric: 'pgs2', order: 5, color: Color.linux.metric.pages.pgs2 },
  paging3: { type: CHART_TYPE.line, stacked: true, metric: 'pgs3', order: 5, color: Color.linux.metric.pages.pgs3 },
  paging4: { type: CHART_TYPE.line, stacked: true, metric: 'pgs4', order: 5, color: Color.linux.metric.pages.pgs4 },
};

/**
 * Builds a merged (registry definition + declared params) metrics array for the
 * Linux 'server' subsystem, keyed into LinuxOldMetrics.
 */
export function buildLinuxMetrics(...keys: (keyof typeof LinuxOldMetrics)[]): Metric[] {
  const gb = new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, 'server');
  for (const key of keys) {
    const m = LinuxOldMetrics[key];
    gb.addMetric(m.metric, m.type, m.stacked, m.order, m.color);
  }
  return gb.getMetrics() as Metric[];
}

//Linux server groups

export class LinuxgroupsFolder extends UniversalGroupAbstractFolder {
  children?: Array<MenuItem>;

  objectItemsRepository = getDataSource().getRepository(ObjectItem);
  serverGroupRepository = getDataSource().getRepository(ServerGroup);
}

export class LinuxgroupsSubsystemFolder extends LinuxgroupsFolder {
  subsystem: string;
  itemId: string;
}

export class LinuxgroupsPage extends UniversalGroupAbstractPage {
  page: Page;
  objectItemsRepository = getDataSource().getRepository(ObjectItem);
  serverGroupRepository = getDataSource().getRepository(ServerGroup);
  itemPropertiesRepository = getDataSource().getRepository(ItemProperty);

  withItemId = true;
  rootFolder = LinuxRootFolder;
}

export class LinuxGroupFolder extends LinuxgroupsSubsystemFolder {

  subsystem: string = "group";

  //useFirst is if you want to find the linux server just by itemId, it will not add group id to the url so it will match on frontend
  async getChildren() {
    let menuItems = [];



    const sGroup = await this.serverGroupRepository.findOne({
      where: {
        server_group_id: this.itemId,
        server_group_items: {
          isPrimary: true,
          item_id: Not(In(await getLinuxExcludedIds())),
          _item: {
            deletedAt: IsNull(),
            hw_type: "linux"
          }
        }
      },
      relations: {
        server_group_items: {
          _item: true
        }
      }
    });
    if (sGroup) {
      sGroup.server_group_items = sGroup.server_group_items?.filter(sgi => !sgi.item_id.startsWith('nohmc_'));
      if (sGroup.server_group_items && sGroup.server_group_items.length) {
        menuItems.push(
          new MenuLink(
            'Totals',
            'linux/servergroup-totals?item_id=' + this.itemId + '&group_id=' + this.itemId,
            'server-totals',
            undefined,
            true
          )
        );
      }
      for (const { _item: item } of sGroup.server_group_items.filter(sgi => sgi._item !== null)) {
        menuItems.push(
          new MenuLink(
            item.label,
            "linux/server?item_id=" + item.item_id + "&group_id=" + this.itemId,
            "server",
            item.item_id
          )
        );
      }
    }

    this.children = menuItems;

    return menuItems;
  }
}

export class LinuxServergrouptotalsPage extends LinuxgroupsPage {

  async getPage() {

    let title = "Totals";

    let servers = (await this.serverGroupRepository.findOne({
      where: {
        server_group_id: this.itemId,
        server_group_items: {
          isPrimary: true,
          item_id: Not(In(await getLinuxExcludedIds()))
        }
      },
      relations: {
        server_group_items: {
          _item: true
        },
      }
    })).server_group_items.filter(sgi => sgi._item !== null).map(sIt => sIt._item);

    const ids = (await ACLCheck.filterObjectItemsWithRequest(this.request, servers)).map(it => it.item_id);

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, 'server', ids);
    const options = { setAggregated: true };

    tabFactory.addTab('CPU', { metric: 'cpu_util', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, options);
    tabFactory.addTab('Memory Used %', { metric: 'mem_util', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, options);
    tabFactory.addTab('Memory Used', { metric: 'mem_used', type: CHART_TYPE.area, stacked: true, order: 0 }, options);
    tabFactory.addTab('Memory Free', { metric: 'mem_free', type: CHART_TYPE.area, stacked: true, order: 0 }, options);

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }

}


export class LinuxServergroupPage extends LinuxgroupsPage implements HasPerformanceIngredients {
  subsystem: string = 'server';

  constructor(
    public itemId: string,
    public request: Request,
    public groupId?: string
  ) {
    super(itemId, request);
  };

  async buildBoxIngredients(): Promise<{ itemIds: string[]; properties: GraphTableProperty[]; filterProperties: string[]; builder: GraphBuilder; }> {
    const jobs = await this.objectItemsRepository.find({
      where: {
        hw_type: "linux",
        subsystem: 'job',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });

    const jobIds = jobs.map(job => job.item_id);
    const jobPropertyValues = await ItemPropertiesWrapper.getProperties(jobIds, ['command', 'user']);
    const jobCommands: Record<string, GraphTablePropertyItem> = {};
    const jobUsers: Record<string, GraphTablePropertyItem> = {};
    for (const jobId of jobIds) {
      jobCommands[jobId] = { value: jobPropertyValues[jobId]?.command };
      jobUsers[jobId] = { value: jobPropertyValues[jobId]?.user };
    }
    const jobStartProperty = await GraphBuilder.addCreatedAtAsProperty('Start', jobIds);

    const usernameProperty: GraphTableProperty = { label: 'Username', values: jobUsers };
    const processProperty: GraphTableProperty = { label: 'Process', values: jobCommands };
    const filterProperties = ['Username'];
    const properties = [usernameProperty, processProperty, jobStartProperty];

    const builder = new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, 'job')
      .addMetric('time_difference')
      .addMetric('rss')
      .addItems(jobIds)
      .setAggregated()
      .addProperty(usernameProperty)
      .addProperty(processProperty)
      .addProperty(jobStartProperty)
      .setFilterProperties(filterProperties)
      .setTimeRanges([GRAPH_INTERVAL.day, GRAPH_INTERVAL.week, GRAPH_INTERVAL.month])
      .setNameColumnLabel('PID')
      .addUrl();

    return { itemIds: jobIds, properties, filterProperties, builder };
  }

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: "linux",
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'VM ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [];
    const sgTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, 'server', [this.itemId]);
    if (this.itemId.startsWith('Linux_')) {
      sgTabFactory.addTab('CPU OS', [
        { metric: 'cpu_idle', type: CHART_TYPE.area, stacked: true, order: 4, color: Color.linux.metric.cpu.idle },
        { metric: 'cpu_usr', type: CHART_TYPE.area, stacked: true, order: 3, color: Color.linux.metric.cpu.usr },
        { metric: 'cpu_sys', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.linux.metric.cpu.sys },
        { metric: 'cpu_wait', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.linux.metric.cpu.wait },
        { metric: 'cpu_stolen', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.linux.metric.cpu.stolen },
      ]);
    }
    else {
      sgTabFactory.addTab('CPU OS', [
        { metric: 'cpu_sys', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.linux.metric.cpu.sys },
        { metric: 'cpu_usr', type: CHART_TYPE.area, stacked: true, order: 3, color: Color.linux.metric.cpu.usr },
        { metric: 'cpu_wait', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.linux.metric.cpu.wait },
        { metric: 'cpu_idle', type: CHART_TYPE.area, stacked: true, order: 4, color: Color.linux.metric.cpu.idle },
      ]);
    }

    if (this.itemId.startsWith('Linux_')) {
      sgTabFactory.addTab('CPU Queue', [
        { metric: 'logical_processors', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.linux.processors },
        { metric: 'load_avrg', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.linux.cpu.load },
        { metric: 'blocked_processes', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.linux.cpu.blocked.processes },
      ]);
    }
    tabs.push(...sgTabFactory.getTabs());
    sgTabFactory.clearFactory();

    const { itemIds: jobIds, builder: jobBuilder } = await this.buildBoxIngredients();

    if (jobIds.length >= 1) {
      const jobBox = await jobBuilder.generatePerformanceBox();

      tabs.push({
        title: 'Job',
        content: [jobBox],
        help: {
          text: 'How it works?',
          url: 'https://xormon.com/job-top.php'
        }
      });
    }
  

    if (this.itemId.startsWith('Linux_')) {
      sgTabFactory.addTab('Memory', [
        { metric: 'mem_free', type: CHART_TYPE.line, stacked: true, order: 5, color: Color.linux.metric.memory.free },
        { metric: 'mem_used', type: CHART_TYPE.line, stacked: true, order: 2, color: Color.linux.metric.memory.used },
        { metric: 'mem_fs_cache', type: CHART_TYPE.line, stacked: true, order: 4, color: Color.linux.metric.memory.cache },
      ]);
    }

    sgTabFactory.addTab('Paging In/Out', [
      { metric: 'pgs2', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.linux.metric.pages.pgs2 },
      { metric: 'pgs1', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.linux.metric.pages.pgs1 },
    ]);

    /*    const pgs = await ItemPropertiesWrapper.getProperty(this.itemId, 'pgs');
              properties: [
                {
                 label: "from",
                 values: pgs,
               },
              ]
    */
    sgTabFactory.addTab('Paging %', {
      metric: 'pgs4', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.linux.metric.pages.pgs4
      //new LinuxOldMetrics.Paging4Metric().init(),
    });
    /*             new LinuxOldMetrics.Paging3Metric().init(), */
    tabs.push(...sgTabFactory.getTabs());
    sgTabFactory.clearFactory();

    let lans = await this.objectItemsRepository.find({
      where: {
        hw_type: "linux",
        subsystem: 'lan',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });
    if (lans.length >= 1) {
      const sgLanTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, 'lan', lans.map(lan => lan.item_id));
      const sgLanTrafficBox = sgLanTabFactory.buildBox([
        { metric: 'recv_bytes', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
        { metric: 'trans_bytes', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
      ], BOX_TYPE.FourGraphBox, undefined, { setAggregated: true });
      const sgLanPacketsBox = sgLanTabFactory.buildBox([
        { metric: 'recv_packets', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
        { metric: 'trans_packets', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
      ], BOX_TYPE.FourGraphBox, undefined, { setAggregated: true });
      sgLanTabFactory.addContentTab('LAN', [
        sgLanTrafficBox,
        { type: BOX_TYPE.TextBox, styleClass: TEXT_STYLE_CLASS.h2, text: "Packets" } as TextBox,
        sgLanPacketsBox,
      ]);
      tabs.push(...sgLanTabFactory.getTabs());
    }

    let sans = await this.objectItemsRepository.find({
      where: {
        hw_type: "linux",
        subsystem: 'san',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });
    if (sans.length >= 1) {
      const sgSanTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, 'san', sans.map(san => san.item_id));
      sgSanTabFactory.addTab('SAN', [
        { metric: 'recv_bytes', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
        { metric: 'trans_bytes', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
      ], { setAggregated: true });

      sgSanTabFactory.addTab('SAN IO', [
        { metric: 'iops_in', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
        { metric: 'iops_out', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
      ], { setAggregated: true });
      tabs.push(...sgSanTabFactory.getTabs());
      sgSanTabFactory.clearFactory();

      sgSanTabFactory.addTab('SAN Latency', [
        { metric: 'resp_t_r', type: CHART_TYPE.line, stacked: false, order: -1, aggregate: METRIC_AGGREGATE.items },
        { metric: 'resp_t_w', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
      ], { setAggregated: true });
      tabs.push(...sgSanTabFactory.getTabs());
    }

    let seas = await this.objectItemsRepository.find({
      where: {
        hw_type: "linux",
        subsystem: 'sea',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });
    if (seas.length >= 1) {
      const sgSeaTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, 'sea', seas.map(sea => sea.item_id));
      const sgSeaTrafficBox = sgSeaTabFactory.buildBox([
        { metric: 'trans_bytes', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
        { metric: 'recv_bytes', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
      ], BOX_TYPE.FourGraphBox, undefined, { setAggregated: true });
      const sgSeaPacketsBox = sgSeaTabFactory.buildBox([
        { metric: 'trans_packets', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
        { metric: 'recv_packets', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
      ], BOX_TYPE.FourGraphBox, undefined, { setAggregated: true });
      sgSeaTabFactory.addContentTab('SEA', [
        sgSeaTrafficBox,
        { type: BOX_TYPE.TextBox, styleClass: TEXT_STYLE_CLASS.h2, text: "Packets" } as TextBox,
        sgSeaPacketsBox,
      ]);
      tabs.push(...sgSeaTabFactory.getTabs());
    }

    const itemProperties = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'FS' } });
    // console.log("moje",itemProperties)
    // FS header
    let fsTable = new Table()
      .addHeader({ value: 'Filesystem' })
      .addHeader({ value: 'Total[GB]', number: true })
      .addHeader({ value: 'Used[GB]', number: true })
      .addHeader({ value: 'Available[GB]', number: true })
      .addHeader({ value: 'Usage[%]', number: true })
      .addHeader({ value: 'Mounted on' });
    if (itemProperties) {
      let fsLines: { [item_id: string]: { total: string; used: string; label: string; available: string; usage: string; mounted_on: string; }; } = JSON.parse(itemProperties.property_value);
      for (const itemId in fsLines) {
        const line = fsLines[itemId];
        fsTable.addRow([
          { order: 0, value: line.label },
          { order: 1, value: +line.total.replace(/^(\d+\.\d).*$/, '$1') },
          { order: 2, value: +line.used.replace(/^(\d+\.\d).*$/, '$1') },
          { order: 3, value: +line.available.replace(/^(\d+\.\d).*$/, '$1') },
          { order: 4, value: +line.usage },
          { order: 5, value: line.mounted_on },
        ]);
      }
    }
    if (itemProperties) {
      fsTable.sortByIndex(4);
      tabs.push({
        title: 'FS',
        content: [
          fsTable.generateBox(),
        ],
      });
    }

    const itemPropertiesLS = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'LSDISK' } });
    // console.log("moje",itemPropertiesLS)
    // LSDISK header
    let lsdiskTable = new Table()
      .addHeader({ value: 'Disk name' })
      .addHeader({ value: 'Disk size[MB]' })
      .addHeader({ value: 'Path properties', trim: false, newLines: true })
      .addHeader({ value: 'Path info', trim: false, newLines: true })
      .addHeader({ value: 'Path status', trim: false, newLines: true })
      .addHeader({ value: 'Status' });
    if (itemPropertiesLS) {
      let lsdiskLines: LsDiskLineT = JSON.parse(itemPropertiesLS.property_value);

      let itemIdMultiLine: {
        [key: string]: LsDiskLineT;
      } = {};


      for (const itemId in lsdiskLines) {
        const line = lsdiskLines[itemId];

        itemIdMultiLine[line.label] = itemIdMultiLine[line.label] ? itemIdMultiLine[line.label] : {
          path_info: "",
          path_prop: "",
          path_stat: "",
          status: "",
          statusColor: "",
          disk_size: ""
        };

        if (line && line.status) {
          if (line.status.includes('OK')) {
            itemIdMultiLine[line.label].statusColor = Color.linux.status.ok;
          }
          else if (line.status.includes('Critical')) {
            itemIdMultiLine[line.label].statusColor = Color.linux.status.critical;
          }
          else if (line.status.includes('Warning')) {
            itemIdMultiLine[line.label].statusColor = Color.linux.status.warning;
          }
        } else {
          line.status = "";
        }

        itemIdMultiLine[line.label].path_prop = !itemIdMultiLine[line.label].path_prop ? line.path_prop : itemIdMultiLine[line.label].path_prop + "\n" + line.path_prop;
        itemIdMultiLine[line.label].path_info = !itemIdMultiLine[line.label].path_info ? line.path_info : itemIdMultiLine[line.label].path_info + "\n" + line.path_info;
        itemIdMultiLine[line.label].path_stat = !itemIdMultiLine[line.label].path_stat ? line.path_stat : itemIdMultiLine[line.label].path_stat + "\n" + line.path_stat;
        itemIdMultiLine[line.label].status = line.status;
        itemIdMultiLine[line.label].disk_size = line.disk_size;

      }

      for (const key in itemIdMultiLine) {
        lsdiskTable.addRow([
          { order: 0, value: key },
          { order: 1, value: +itemIdMultiLine[key].disk_size },
          { order: 2, value: itemIdMultiLine[key].path_prop },
          { order: 3, value: itemIdMultiLine[key].path_info },
          { order: 4, value: itemIdMultiLine[key].path_stat },
          { order: 5, value: itemIdMultiLine[key].status.trim(), bgColor: itemIdMultiLine[key].statusColor },
        ]);
      }
    }
    lsdiskTable.sortByValues(5, ['Critical', 'Warning', 'OK'], true);
    if (itemPropertiesLS) {
      tabs.push({
        title: 'Multipath',
        content: [
          lsdiskTable.generateBox(),
        ],
      });
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class LinuxAdvisorPage extends LinuxPage {
  advisor = new Advisor(this.hwType);

  async getPage() {
    return this.advisor.getPage('server');
  }

  async getTab(tabName: string): Promise<Tab> {
    return await this.advisor.getTab(tabName, this.request, this.objectItemsRepository);
  }
}
