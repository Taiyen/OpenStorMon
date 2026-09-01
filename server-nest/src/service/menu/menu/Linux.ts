import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE, TEXT_STYLE_CLASS, GRAPH_INTERVAL, TABLE_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@xormon/common/menuResponse.dto';
import { ChartType, FourGraphBox, MultiGraphBox, Metric, Page, Tab, MetricAggregate, TextBox, MenuFormPageItem, SingleGraphBox, TopologyRequestBox, HtmlTextBox, LogRequestBox, GraphBaseInterval, TopologyRequestItem, HealthCheckBox } from '@xormon/common/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { AgentMapping } from '@xormon/entity/agentMapping.entity';
import { Color } from '@const/color.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants'; import { MetricsWrapper as MetricClass, MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { Table } from './Table';
import { URL } from './URL';
import { Prediction } from '@xormon/service/metrics/Prediction';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { ItemPropertiesWrapper, ItemSingleProperty } from '@xormon/service/configuration/ItemPropertiesWrapper';
import { Heatmap } from './Heatmap';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { Request } from 'express';
import { Any, FindManyOptions, ILike, In, IsNull, MoreThan, Not } from 'typeorm';
import { IMetric, Item } from '@xormon/common/architecture.dto';
import { ISubsystem } from '@xormon/service/architecture/Architecture';
import { ApplicationTasksPage, DatabaseTotalPage } from './Xormon';
import { LsDiskLineT } from './Power';
import { getGroupFoldersMenu, UniversalGroupAbstractFolder, UniversalGroupAbstractPage } from './AbstractMenu';
import { ServerGroup } from '@xormon/entity/serverGroup.entity';
import { ServerGroupItems } from '@xormon/entity/serverGroupItems.entity';
import { User } from '@xormon/service/users/User';
import { Top } from './Top';
import { Mapping, MappingType } from './Mapping';
import { Summary } from './Summary';
import { Topology } from './Topology';
import { License } from '@xormon/config/License';
import { LogWrapper } from './LogWrapper';
import { StorageMapping } from '@xormon/entity/storageMapping.entity';
import { CustomTop } from './CustomTop';
import { LogAix } from '@xormon/entity/logAix.entity';
import { Advisor } from '@xormon/service/menu/menu/Advisor';
import { ItemInterface } from '@xormon/entity/itemInterface.entity';
import { Status } from "@xormon/common/healthStatus.dto";
import { MPDefault, TabFactory } from "./TabFactory";
import { ItemRelation } from "../../../entity/itemRelation.entity";

export const mergeAgentTabs = (tabs: Tab[], agentTabs: Tab[]): Tab[] => {
  // remove os agent summary
  agentTabs = agentTabs.filter(tab => !tab.title.includes("Summary"));

  // merge tabs
  for (const tab of agentTabs) {
    const sourceTab = tabs.find(t => t.title === tab.title);
    if (sourceTab) {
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
      menuItems.push(new MenuLink('Totals', this.hwType + '/totals', 'totals'));
      menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
      menuItems.push(new MenuLink('Advisor', this.hwType + '/advisor', 'advisor'));
      menuItems.push(new MenuLink('TOP', this.hwType + '/top', 'top'));
      menuItems.push(new MenuLink('Filesystem', this.hwType + '/filesystem', 'filesystem'));
      menuItems.push(new MenuLink('Error Log', this.hwType + '/logs', 'logs'));

      //menuItems.push(new MenuLink('Multipath', this.hwType + '/multipath', 'multipath'));
      //menuItems.push(new MenuLink('Collection status', this.hwType + '/status', 'status'));
    }


    menuItems.push(...await getGroupFoldersMenu(this.request, 'linux/group', 'group', LinuxGroupFolder, undefined, this.hwType));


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
}

export abstract class LinuxSingleItemPage extends LinuxPage {
  subsystem: string;
  itemId: string;
}

export class LinuxStatusPage extends LinuxPage {
  async getPage(changeOrders = false) {
    let tabs: Tab[] = [];

    const threeHoursAgo = new Date(new Date().getTime() - 3 * 60 * 60 * 1000);

    let table = changeOrders ?
      new Table()
        .addHeader({ value: 'Data', styleClass: TABLE_STYLE_CLASS.healthStatus })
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
        .addHeader({ value: 'Last perf data', number: true, unit: UNIT.timestamp })
        .addHeader({ value: 'IP Address' });

    //exactly the same as table
    let gpuTable = changeOrders ?
      new Table()
        .addHeader({ value: 'Data', styleClass: TABLE_STYLE_CLASS.healthStatus })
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
        server_group_items: {
          _server_group: true
        }
      }
    });

    const gpuAgents = await getLinuxGpuAgents();

    const mappedIds = await getLinuxMappedIds(true);
    const linuxMapping = await getLinuxMapping();
    const user = await User.getUserByRequest(this.request);
    if (this.request) {
      const filteredServers = await ACLCheck.filterObjectItemsWithRequest(this.request, servers);
      const mappedServers = new Set<String>((await ACLCheck.filterObjectItemsWithRequest(this.request, await this.objectItemsRepository.findBy({
        item_id: Any(linuxMapping.map(s => s.item_id))
      }))).map(i => i.item_id));
      const filteredMappings = linuxMapping.filter(m => mappedServers.has(m.item_id));
      const idsLeft = new Set<string>([...filteredServers.map(s => s.item_id), ...filteredMappings.map(s => s.agent_id)]);
      servers = servers.filter(s => idsLeft.has(s.item_id));
    }

    servers.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    let ids = servers.map(item => item.item_id);
    let lastTimestamps = await (new MetricsWrapper([], ids)).getLastTimestampFromTable();
    let idsToDoublecheck: string[] = ids.filter(id => Object.keys(lastTimestamps).indexOf(id) === -1);
    if (idsToDoublecheck.length > 0) {
      lastTimestamps = { ...lastTimestamps, ...await (new MetricsWrapper([], idsToDoublecheck)).getLastTimestampFromTable('1d') };
    }

    for (const server of servers) {
      let url = "";
      if (server.server_group_items && server.server_group_items[0]) {
        url = new URL().generateFromObject(server, undefined, undefined, user);
      } else {
        url = URL.generate(server.hw_type, server.subsystem, server.item_id);
      }
      let prefix = server.item_id.split('_');
      let agentType = "";

      if (prefix.length > 0 && prefix[0].toLowerCase() === 'linux') {
        agentType = "Linux";
      } else if (prefix.length > 0 && prefix[0].toLowerCase() === 'power') {
        agentType = "IBM Power";
      } else if (prefix.length > 0 && prefix[0].toLowerCase() === 'nohmc') {
        url = URL.generate("power", 'agentstandalone', server.item_id);
        agentType = "IBM Power";
      } else if (prefix.length > 0 && prefix[0].toLowerCase() === 'skytap') {
        agentType = "Skytap";
      } else if (server.item_id.toLowerCase().startsWith("cloud_power_")) {
        agentType = "IBM Cloud";
      } else if (server.hw_type === 'windows') {
        agentType = "Windows / Hyper-V";
      } else if (server.hw_type === 'as400') {
        agentType = "IBM i";
      } else if (server.hw_type === 'solaris') {
        if (server.subsystem === 'osagent') {
          agentType = "Solaris (LDOM)";
        } else if (server.subsystem === 'osagent_zone') {
          agentType = "Solaris (Zone)";
        } else {
          agentType = "Solaris (CDOM)";
        }
      }

      if (mappedIds.includes(server.item_id)) {
        const mapping = linuxMapping.find(item => item.agent_id === server.item_id);
        if (mapping) {
          const objectItem = await this.objectItemsRepository.findOne({ where: { item_id: mapping.item_id } });
          if (objectItem) {
            const newURL = URL.generate(objectItem.hw_type, objectItem.subsystem, objectItem.item_id);
            url = newURL;
          }
        }
      }
      const versionProp = server.properties.find(property => property.property_name === 'version');
      if (server.hw_type === 'solaris' && !versionProp) {
        continue;
      }
      const ipAddressProp = server.properties.find(property => property.property_name === 'ip_address');
      let status = !lastTimestamps[server.item_id] || threeHoursAgo > lastTimestamps[server.item_id] ? "error" : 'ok';

      if (changeOrders) {
        const row = [
          { order: 0, value: status, bgStatus: status as Status, tooltip: status === 'ok' ? 'Ok' : 'No data received in last 3 hours' },
          { order: 1, value: lastTimestamps[server.item_id] ? new Date(lastTimestamps[server.item_id]).getTime() / 1000 : null },
          { order: 2, value: server.label, url: url },
          { order: 3, value: agentType },
          { order: 4, value: versionProp ? versionProp.property_value : ' ' },
          { order: 5, value: ipAddressProp ? ipAddressProp.property_value : ' ' }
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
          { order: 4, value: lastTimestamps[server.item_id] ? new Date(lastTimestamps[server.item_id]).getTime() / 1000 : null },
          { order: 5, value: ipAddressProp ? ipAddressProp.property_value : ' ' }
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
      table.sortByValues(0, ['error', 'ok'], true);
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

    let tabs: Tab[] = [];
    let title = "Totals";

    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new LinuxMetrics.Metric('server', 'cpu_util')
              .getAggrGraph(CHART_TYPE.line, false, 0, METRIC_AGGREGATE.items)
          ],
          uuids: ids,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Memory Used %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new LinuxMetrics.Metric('server', 'mem_util')
              .getAggrGraph(CHART_TYPE.line, false, 0, METRIC_AGGREGATE.items)
          ],
          uuids: ids,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Memory Used',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new LinuxMetrics.Metric('server', 'mem_used')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: ids,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Memory Free',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new LinuxMetrics.Metric('server', 'mem_free')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: ids,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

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

      tabs.push({
        title: 'Total',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('fs', 'fs_total')
                .getAggrGraph(CHART_TYPE.area, true, 0)
            ],
            uuids: linuxItemIdsGraph,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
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
          } as unknown as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Used',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('fs', 'fs_used')
                .getAggrGraph(CHART_TYPE.area, true, 0)
            ],
            uuids: linuxItemIdsGraph,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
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
          } as unknown as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Available',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('fs', 'fs_available')
                .getAggrGraph(CHART_TYPE.area, true, 0)
            ],
            uuids: linuxItemIdsGraph,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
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
          } as unknown as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Usage %',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('fs', 'fs_usage')
                .getAggrGraph(CHART_TYPE.line, false, 1),
            ],
            uuids: linuxItemIdsGraph,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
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
          } as unknown as FourGraphBox,
        ],
      });
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class LinuxServerPage extends LinuxSingleItemPage {
  subsystem: string = 'server';
  serverGroupItemsRepository = getDataSource().getRepository(ServerGroupItems);
  constructor(
    public itemId: string,
    public request: Request,
    public groupId?: string
  ) {
    super(itemId, request);
  };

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

    const cpuTab: Tab = {
      title: 'CPU',
      subTabs: [],
      content: []
    };
    const memoryTab: Tab = {
      title: 'Memory',
      subTabs: [],
      content: []
    };
    const diskTab: Tab = {
      title: 'Disk',
      subTabs: [],
      content: []
    };
    const sanTab: Tab = {
      title: 'SAN',
      subTabs: [],
      content: []
    };
    const lanTab: Tab = {
      title: 'LAN',
      subTabs: [],
      content: []
    };
    const gpuTab: Tab = {
      title: 'GPU',
      subTabs: [],
      content: []
    };
    const dockerTab: Tab = {
      title: 'Docker',
      subTabs: [],
      content: []
    };

    if (this.itemId.startsWith('skytap_') || this.itemId.startsWith('cloud_power_')) {
      cpuTab.subTabs.push({
        title: 'CPU Core',
        tabId: 'os-cpu-cores',
        help: {
          url: "https://xormon.com/IBM-Power-CPU-monitoring.php",
          text: "How it works?"
        },
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('server', 'phys_processors')
                .getGraph(CHART_TYPE.line, false, 1, Color.linux.processors),
              new LinuxMetrics.Metric('server', 'cpu_physical')
                .getGraph(CHART_TYPE.line, false, 1, Color.linux.cpu.physical),
              new LinuxMetrics.Metric('server', 'cpu_core')
                .getGraph(CHART_TYPE.line, false, 1, Color.linux.cpu.core),
            ],
            uuids: [this.itemId],
            aggregated: false,
            skipNull: true,
          } as FourGraphBox,
        ],
      });
    }

    if (this.itemId.startsWith('Linux_')) {
      cpuTab.subTabs.push({
        title: 'CPU OS',
        tabId: 'os-cpu',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxOldMetrics.CpuIdleMetric().init(),
              new LinuxOldMetrics.CpuUsrMetric().init(),
              new LinuxOldMetrics.CpuSysMetric().init(),
              new LinuxOldMetrics.CpuWaitMetric().init(),
              new LinuxOldMetrics.CpuStolenMetric().init(),
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
      cpuTab.subTabs.push({
        title: 'CPU OS %',
        tabId: 'os-cpu-percent',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxOldMetrics.CpuUtilPercentMetric().init(),
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }
    else if (this.itemId.startsWith('Solaris_')) { // Solaris agent on zone
      cpuTab.subTabs.push({
        title: 'CPU OS',
        tabId: 'os-cpu',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new SolarisOldMetrics.CpuSystemMetric().init(),
              new SolarisOldMetrics.CpuUserMetric().init(),
              new SolarisOldMetrics.CpuWaitMetric().init(),
              new SolarisOldMetrics.CpuIdleMetric().init(),

            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      cpuTab.subTabs.push({
        title: 'CPU Queue',
        tabId: 'os-cpu-queue',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new SolarisOldMetrics.LogicalCpuMetric().init(),
              new SolarisOldMetrics.LoadCpuMetric().init(),
              new SolarisOldMetrics.BlockedCpuMetric().init(),
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      // Solaris zone does not always have Memory OS data
      const lastValuesMemOs = await (new MetricsWrapper(['mem_free', 'mem_used', 'mem_in_use_client'], [this.itemId])).getLastHourValueFromTable();
      //console.log ("lastValuesMemOs:",lastValuesMemOs)
      const allValuesNull = Object.values(lastValuesMemOs[this.itemId] || {}).every(value => value === null);

      if (lastValuesMemOs && Object.keys(lastValuesMemOs).length >= 1 && !allValuesNull) {
        memoryTab.subTabs.push({
          title: 'Memory OS',
          tabId: 'os-memory',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new SolarisOldMetrics.MemoryFreeMetric().init(),
                new SolarisOldMetrics.MemoryFSCacheMetric().init(),
                new SolarisOldMetrics.MemoryUsedMetric().init(),
              ],
              uuids: [this.itemId],
              aggregated: false,
            } as FourGraphBox,
          ],
        });
      }

    }
    else {
      cpuTab.subTabs.push({
        title: 'CPU OS',
        tabId: 'os-cpu',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxOldMetrics.CpuSysMetric().init(),
              new LinuxOldMetrics.CpuUsrMetric().init(),
              new LinuxOldMetrics.CpuWaitMetric().init(),
              new LinuxOldMetrics.CpuIdleMetric().init(),
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
      cpuTab.subTabs.push({
        title: 'CPU OS %',
        tabId: 'os-cpu-percent',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxOldMetrics.CpuUtilPercentMetric().init(),
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }

    if (this.itemId.startsWith('Linux_')) {
      const metricsWrapper = await (new MetricsWrapper(['logical_processors'], [this.itemId])).getLastDailyValuesFromTable();
      const maxCpuCore = metricsWrapper[this.itemId]?.['logical_processors'];

      cpuTab.subTabs.push({
        title: 'CPU Core',
        tabId: 'os-cpu-cores',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('server', 'logical_processors')
                .getGraph(CHART_TYPE.line, false, 1, Color.linux.processors),
              new LinuxMetrics.Metric('server', 'cpu_core')
                .getGraph(CHART_TYPE.line, false, 1, Color.linux.cpu.core),
            ],
            uuids: [this.itemId],
            aggregated: false,
            skipNull: true
          } as FourGraphBox,
          await Prediction.generatePredictionBox({
            item_id: this.itemId,
            metric: new LinuxMetrics.Metric('server', 'cpu_core').getGraph(CHART_TYPE.line, false, 0, Color.palette.redDark),
            other_metrics: [],
            frequency: '6h',
            command: 'predict_cpu',
            interval: 'year',
            max: maxCpuCore,
          }),
          await Prediction.generatePredictionBox({
            item_id: this.itemId,
            metric: new LinuxMetrics.Metric('server', 'cpu_core').getGraph(CHART_TYPE.line, false, 0, Color.palette.redDark),
            other_metrics: [],
            frequency: '5m',
            command: 'predict_cpu',
            interval: 'month',
            max: maxCpuCore,
          }),
        ],
      });
    }

    if (this.itemId.startsWith('Linux_')) {
      cpuTab.subTabs.push({
        title: 'CPU Queue',
        tabId: 'os-cpu-queue',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('server', 'logical_processors')
                .getGraph(CHART_TYPE.line, false, 1, Color.linux.processors),
              new LinuxMetrics.Metric('server', 'load_avrg')
                .getGraph(CHART_TYPE.line, false, 1, Color.metric.primary),
              new LinuxMetrics.Metric('server', 'blocked_processes')
                .getGraph(CHART_TYPE.line, false, 1, Color.metric.secondary),
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
      cpuTab.subTabs.push({
        title: 'CPU Queue %',
        tabId: 'os-cpu-queue-perc',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('server', 'load_avrg_perc')
                .getGraph(CHART_TYPE.line, false, 1, Color.metric.primary),
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }

    if (this.itemId.startsWith('power_') || this.itemId.startsWith('cloud_power') || this.itemId.startsWith('skytap_')) {
      cpuTab.subTabs.push({
        title: 'CPU Queue',
        tabId: 'os-cpu-queue',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('server', 'logical_processors')
                .getGraph(CHART_TYPE.line, false, 1, Color.linux.processors),
              new LinuxMetrics.Metric('server', 'load_avrg')
                .getGraph(CHART_TYPE.line, false, 1, Color.linux.cpu.load),
              new LinuxMetrics.Metric('server', 'blocked_processes')
                .getGraph(CHART_TYPE.line, false, 1, Color.linux.cpu.blocked.processes),
              new LinuxMetrics.Metric('server', 'blocked_raw')
                .getGraph(CHART_TYPE.line, false, 1, Color.linux.cpu.blocked.raw),
              new LinuxMetrics.Metric('server', 'blocked_direct')
                .getGraph(CHART_TYPE.line, false, 1, Color.linux.cpu.blocked.direct),
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
      cpuTab.subTabs.push({
        title: 'CPU Queue %',
        tabId: 'os-cpu-queue-perc',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('server', 'load_avrg_perc')
                .getGraph(CHART_TYPE.line, false, 1, Color.metric.primary),
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }

    tabs.push(cpuTab);

    // Standalone linux
    if (this.itemId.startsWith('Linux_')) {
      memoryTab.subTabs.push({
        title: 'Memory OS',
        tabId: 'os-memory',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxOldMetrics.MemoryTotalMetric().init(),
              new LinuxOldMetrics.MemoryFreeMetric().init(),
              new LinuxOldMetrics.MemoryUsedMetric().init(),
              new LinuxOldMetrics.MemoryFSCacheMetric().init(),
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }
    if (this.itemId.startsWith('Linux_')) {
      memoryTab.subTabs.push({
        title: 'Memory %',
        tabId: 'os-memory',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxOldMetrics.MemoryUtilPercentMetric().init(),
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }
    // Linux on power
    if (this.itemId.startsWith('power_') || this.itemId.startsWith('cloud_power') || this.itemId.startsWith('nohmc_')) {
      memoryTab.subTabs.push({
        title: 'Memory',
        tabId: 'os-memory',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxOldMetrics.MemoryTotalMetric().init(),
              new LinuxOldMetrics.Memory2Metric().init(),
              new LinuxOldMetrics.MemoryFreeMetric().init(),
              new LinuxOldMetrics.MemoryUsedMetric().init(),
              new LinuxOldMetrics.MemoryFSCacheMetric().init(),
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }

    if (this.itemId.startsWith('power_') || this.itemId.startsWith('cloud_power') || this.itemId.startsWith('nohmc_')) {
      memoryTab.subTabs.push({
        title: 'Memory %',
        tabId: 'os-memory',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxOldMetrics.MemoryUtilPercentMetric().init(),
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }

    memoryTab.subTabs.push({
      title: 'Paging In/Out',
      tabId: 'os-paging1',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new LinuxMetrics.Metric('server', 'pgs2')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.secondary),
            new LinuxMetrics.Metric('server', 'pgs1')
              .getGraph(CHART_TYPE.line, false, -1, Color.metric.primary),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    /*    const pgs = await ItemPropertiesWrapper.getProperty(this.itemId, 'pgs');
              properties: [
                {
                 label: "from",
                 values: pgs,
               },
              ]
    */
    memoryTab.subTabs.push({
      title: 'Paging %',
      tabId: 'os-paging2',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new LinuxMetrics.Metric('server', 'pgs4')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary),
            //new LinuxOldMetrics.Paging4Metric().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    /*             new LinuxOldMetrics.Paging3Metric().init(), */

    const pgsDevices = await getLinuxMappedChildren([this.itemId], 'pgs_device');
    if (pgsDevices && pgsDevices.length > 0) {
      memoryTab.subTabs.push({
        title: 'Paging Device %',
        tabId: 'os-paging-device',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('pgs_device', 'paging_usage_percent')
                .getAggrGraph(CHART_TYPE.line, false, 0, METRIC_AGGREGATE.items),
            ],
            uuids: pgsDevices.map(d => d.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });
    }

    tabs.push(memoryTab);

    let jobs = await this.objectItemsRepository.find({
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

    const jobCommands = await ItemPropertiesWrapper.getProperty(jobs.map(job => job.item_id), 'command');
    const jobUsers = await ItemPropertiesWrapper.getProperty(jobs.map(job => job.item_id), 'user');

    if (jobs.length >= 1) {
      tabs.push({
        title: 'Job',
        content: [],
        subTabs: [
          {
            title: this.itemId.startsWith('skytap_') ? "CPU %" : "CPU",
            tabId: 'os-job-cpu',
            content: [
              {
                type: BOX_TYPE.TextBox,
                styleClass: TEXT_STYLE_CLASS.h2,
                text: "JOB CPU"
              } as TextBox,
              {
                type: BOX_TYPE.MultiGraphBox,
                graphs: [
                  {
                    metrics: [
                      new LinuxMetrics.Metric('job', 'time_difference')
                        .getAggrGraph(CHART_TYPE.area, true, 1)
                    ],
                    uuids: jobs.map(job => job.item_id),
                    aggregated: true,
                    interval: GRAPH_INTERVAL.day,
                    label: 'PID',
                    properties: [
                      {
                        label: "User",
                        values: jobUsers
                      },
                      {
                        label: "Command",
                        values: jobCommands
                      }
                    ]
                  },
                  {
                    metrics: [
                      new LinuxMetrics.Metric('job', 'time_difference')
                        .getAggrGraph(CHART_TYPE.area, true, 1)
                    ],
                    uuids: jobs.map(job => job.item_id),
                    aggregated: true,
                    interval: GRAPH_INTERVAL.week,
                    label: 'PID',
                    properties: [
                      {
                        label: "User",
                        values: jobUsers
                      },
                      {
                        label: "Command",
                        values: jobCommands
                      }
                    ]
                  }
                ],
              } as MultiGraphBox<GraphBaseInterval>,
              {
                type: BOX_TYPE.SingleGraphBox,
                metrics: [
                  new LinuxMetrics.Metric('job', 'time_difference')
                    .getAggrGraph(CHART_TYPE.area, true, 1)
                ],
                uuids: jobs.map(job => job.item_id),
                aggregated: true,
                interval: GRAPH_INTERVAL.month,
                label: 'PID',
                properties: [
                  {
                    label: "User",
                    values: jobUsers
                  },
                  {
                    label: "Command",
                    values: jobCommands
                  }
                ]
              } as SingleGraphBox
            ],
          },
          {
            title: "Memory",
            tabId: 'os-job-memory',
            content: [
              {
                type: BOX_TYPE.TextBox,
                styleClass: TEXT_STYLE_CLASS.h2,
                text: "Job Memory"
              } as TextBox,
              {
                type: BOX_TYPE.MultiGraphBox,
                graphs: [
                  {
                    metrics: [
                      new LinuxMetrics.Metric('job', 'rss')
                        .getAggrGraph(CHART_TYPE.area, true, 1)
                    ],
                    uuids: jobs.map(job => job.item_id),
                    aggregated: true,
                    interval: GRAPH_INTERVAL.day,
                    label: 'PID',
                    properties: [
                      {
                        label: "User",
                        values: jobUsers
                      },
                      {
                        label: "Command",
                        values: jobCommands
                      }
                    ]
                  },
                  {
                    metrics: [
                      new LinuxMetrics.Metric('job', 'rss')
                        .getAggrGraph(CHART_TYPE.area, true, 1)
                    ],
                    uuids: jobs.map(job => job.item_id),
                    aggregated: true,
                    interval: GRAPH_INTERVAL.week,
                    label: 'PID',
                    properties: [
                      {
                        label: "User",
                        values: jobUsers
                      },
                      {
                        label: "Command",
                        values: jobCommands
                      }
                    ]
                  },
                ],
              } as MultiGraphBox<GraphBaseInterval>,
              {
                type: BOX_TYPE.SingleGraphBox,
                metrics: [
                  new LinuxMetrics.Metric('job', 'rss')
                    .getAggrGraph(CHART_TYPE.area, true, 1)
                ],
                uuids: jobs.map(job => job.item_id),
                aggregated: true,
                interval: GRAPH_INTERVAL.month,
                label: 'PID',
                properties: [
                  {
                    label: "User",
                    values: jobUsers
                  },
                  {
                    label: "Command",
                    values: jobCommands
                  }
                ]
              } as SingleGraphBox
            ]
          }
        ],
        help: {
          text: 'How it works?',
          url: 'https://xormon.com/job-top.php'
        }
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

      subTabsNfs.push({
        title: 'Data',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('nfs_iostat', 'read_data').getAggrGraph(CHART_TYPE.line, true, -1),
              new LinuxMetrics.Metric('nfs_iostat', 'write_data').getAggrGraph(CHART_TYPE.line, true, 1)
            ],
            uuids: itemIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Mount',
          } as unknown as FourGraphBox,
        ],
      });

      subTabsNfs.push({
        title: 'IO',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('nfs_iostat', 'read_iops').getAggrGraph(CHART_TYPE.line, true, -1),
              new LinuxMetrics.Metric('nfs_iostat', 'write_iops').getAggrGraph(CHART_TYPE.line, true, 1)
            ],
            uuids: itemIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Mount',
          } as unknown as FourGraphBox,
        ],
      });

      subTabsNfs.push({
        title: 'Latency',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('nfs_iostat', 'read_exec_ms').getAggrGraph(CHART_TYPE.line, false, -1),
              new LinuxMetrics.Metric('nfs_iostat', 'write_exec_ms').getAggrGraph(CHART_TYPE.line, false, 1)
            ],
            uuids: itemIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Mount',
          } as unknown as FourGraphBox,
        ],
      });

      subTabsNfs.push({
        title: 'Retrans',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('nfs_iostat', 'read_retrans').getAggrGraph(CHART_TYPE.line, false, -1),
              new LinuxMetrics.Metric('nfs_iostat', 'write_retrans').getAggrGraph(CHART_TYPE.line, false, 1)
            ],
            uuids: itemIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Mount',
          } as unknown as FourGraphBox,
        ],
      });

      if (await this.itemPropertiesRepository.findOne({
        where: {
          item_id: In(itemIds),
          property_name: 'has_queue_tab',
          property_value: "1"
        }
      })) {
        subTabsNfs.push({
          title: 'Queue Wait',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new LinuxMetrics.Metric('nfs_iostat', 'read_queue_ms').getAggrGraph(CHART_TYPE.line, false, -1),
                new LinuxMetrics.Metric('nfs_iostat', 'write_queue_ms').getAggrGraph(CHART_TYPE.line, false, 1)
              ],
              uuids: itemIds,
              interval: GRAPH_INTERVAL.day,
              aggregated: true,
              label: 'Mount',
            } as unknown as FourGraphBox,
          ],
        });
      }

      if (await this.itemPropertiesRepository.findOne({
        where: {
          item_id: In(itemIds),
          property_name: 'has_errors_tab',
          property_value: "1"
        }
      })) {
        subTabsNfs.push({
          title: 'Errors',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new LinuxMetrics.Metric('nfs_iostat', 'read_errors').getAggrGraph(CHART_TYPE.line, false, -1),
                new LinuxMetrics.Metric('nfs_iostat', 'write_errors').getAggrGraph(CHART_TYPE.line, false, 1)
              ],
              uuids: itemIds,
              interval: GRAPH_INTERVAL.day,
              aggregated: true,
              label: 'Mount',
            } as unknown as FourGraphBox,
          ],
        });
      }
      tabs.push({
        title: 'NFS',
        content: [],
        subTabs: subTabsNfs
      });
    }

    // check data - IO,DATA,LATENCY does not always have a data
    const itemProperties_disk = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'disk-total' } });
    if (itemProperties_disk) {
      diskTab.subTabs.push({
        title: 'IO',
        tabId: 'os-disk-io',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('server', 'read_iops')
                .getGraph(CHART_TYPE.line, false, 1, Color.metric.iops.read), //
              new LinuxMetrics.Metric('server', 'write_iops')
                .getGraph(CHART_TYPE.line, false, -1, Color.metric.iops.write)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }
    if (itemProperties_disk) {
      diskTab.subTabs.push({
        title: 'Data',
        tabId: 'os-disk-data',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('server', 'read_data')
                .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.throughput.read),
              new LinuxMetrics.Metric('server', 'write_data')
                .getGraph(CHART_TYPE.line, false, -1, Color.metric.data.throughput.write)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }
    if (itemProperties_disk) {
      diskTab.subTabs.push({
        title: 'Latency',
        tabId: 'os-disk-latency',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('server', 'read_latency')
                .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.latency.read),
              new LinuxMetrics.Metric('server', 'write_latency')
                .getGraph(CHART_TYPE.line, false, -1, Color.metric.data.latency.write)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }

    const itemProperties_diskTable = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'disk_table' } });
    if (itemProperties_diskTable?.property_value) {
      let diskTableParsed: { [key: string]: { path_disk: string; disk_space: number } } | null = null;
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
        diskTab.subTabs.push({
          title: 'Capacity',
          tabId: 'os-disk-capacity',
          content: [capacityTable.generateBox()],
        });
      }
    }

    if (diskTab.subTabs.length >= 1) {
      tabs.push(diskTab);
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
    if (sans.length >= 1) {
      sanTab.subTabs.push({
        title: 'SAN',
        tabId: 'os-san',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('san', 'recv_bytes')
                .getAggrGraph(CHART_TYPE.area, true, -1),
              new LinuxMetrics.Metric('san', 'trans_bytes')
                .getAggrGraph(CHART_TYPE.area, true, 1)
            ],
            uuids: sans.map(san => san.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      sanTab.subTabs.push({
        title: 'SAN Frames',
        tabId: 'os-san-frames',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('san', 'iops_in')
                .getAggrGraph(CHART_TYPE.area, true, -1),
              new LinuxMetrics.Metric('san', 'iops_out')
                .getAggrGraph(CHART_TYPE.area, true, 1)
            ],
            uuids: sans.map(san => san.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });
    }

    if (sans.length >= 1) {
      sanTab.subTabs.push({
        title: 'SAN Latency',
        tabId: 'os-san-latency',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('san', 'resp_t_r')
                .getAggrGraph(CHART_TYPE.line, false, -1),
              new LinuxMetrics.Metric('san', 'resp_t_w')
                .getAggrGraph(CHART_TYPE.line, false, 1)
            ],
            uuids: sans.map(san => san.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });
    }

    if (sans.length >= 1) {
      const lastValuesSan = await (new MetricsWrapper(['san_error'], sans.map(san => san.item_id))).getLastDailyValuesFromTable();
      if (Object.keys(lastValuesSan).length >= 1) {
        for (const key in lastValuesSan) {
          const sanError = lastValuesSan[key]?.san_error;
          if (sanError !== null && sanError >= 0) {
            sanTab.subTabs.push({
              title: 'SAN Error',
              tabId: 'os-san-error',
              content: [
                {
                  type: BOX_TYPE.FourGraphBox,
                  metrics: [
                    new LinuxMetrics.Metric('san', 'san_error')
                      .getAggrGraph(CHART_TYPE.area, true, -1)
                  ],
                  uuids: sans.filter(san => san.label.startsWith("fcs")).map(san => san.item_id),
                  aggregated: true,
                } as FourGraphBox,
              ],
            });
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
            sanTab.subTabs.push({
              title: 'SAN Power',
              tabId: 'os-san-power',
              content: [
                {
                  type: BOX_TYPE.FourGraphBox,
                  metrics: [
                    new LinuxMetrics.Metric('san', 'rx_power')
                      .getAggrGraph(CHART_TYPE.line, false, 1),
                    new LinuxMetrics.Metric('san', 'tx_power')
                      .getAggrGraph(CHART_TYPE.line, false, 1)
                  ],
                  uuids: sans.filter(san => san.label.startsWith("fcs")).map(san => san.item_id),
                  aggregated: true,
                } as FourGraphBox,
              ],
            });
            break;
          }
        }
      }
    }

    if (sanTab.subTabs.length >= 1) {
      tabs.push(sanTab);
    }

    if (lans.length >= 1) {

      let itemProperties = await ItemPropertiesWrapper.getInterfaceAsProperties(lans.map(lan => lan.item_id));

      lanTab.subTabs.push({
        title: 'LAN',
        tabId: 'os-lan',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('lan', 'recv_bytes')
                .getAggrGraph(CHART_TYPE.area, true, -1),
              new LinuxMetrics.Metric('lan', 'trans_bytes')
                .getAggrGraph(CHART_TYPE.area, true, 1)
            ],
            uuids: lans.map(lan => lan.item_id),
            aggregated: true,
            properties: [
              {
                label: "IP",
                values: itemProperties['ips']
              }
            ]
          } as FourGraphBox,
          {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Packets"
          } as TextBox,
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('lan', 'recv_packets')
                .getAggrGraph(CHART_TYPE.area, true, -1),
              new LinuxMetrics.Metric('lan', 'trans_packets')
                .getAggrGraph(CHART_TYPE.area, true, 1)
            ],
            uuids: lans.map(lan => lan.item_id),
            aggregated: true,
            properties: [
              {
                label: "IP",
                values: itemProperties['ips']
              }
            ]
          } as FourGraphBox,
        ],
      });
    }

    if (lans.length >= 1) {
      const lastValuesLan = await (new MetricsWrapper(['lan_error'], lans.map(lan => lan.item_id))).getLastDailyValuesFromTable();
      if (Object.keys(lastValuesLan).length >= 1) {
        for (const key in lastValuesLan) {
          const lanError = lastValuesLan[key]?.lan_error;
          if (lanError !== null && lanError >= 0) {
            lanTab.subTabs.push({
              title: 'LAN Error',
              tabId: 'os-lan-error',
              content: [
                {
                  type: BOX_TYPE.FourGraphBox,
                  metrics: [
                    new LinuxMetrics.Metric('lan', 'lan_error')
                      .getAggrGraph(CHART_TYPE.area, true, -1)
                  ],
                  uuids: lans.map(lan => lan.item_id),
                  aggregated: true,
                } as FourGraphBox,
              ],
            });
            break;
          }
        }
      }
    }

    if (lanTab.subTabs.length >= 1) {
      tabs.push(lanTab);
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
        , undefined, undefined, true
      );
      tabFactory.addSubtab("GPU", "os-gpu-memory_util", "Memory [%]",
        [{ metric: "memory_util_gpu", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }]
        , undefined, undefined, true
      );
      tabFactory.addSubtab("GPU", "os-gpu-memory_activity", "Memory Activity [%]",
        [{ metric: "memory_activity", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }]
        , undefined, undefined, true
      );
      tabFactory.addSubtab("GPU", "os-gpu-memory", "Memory Total", [
        { metric: "memory_total", order: 0, color: Color.metric.memory.total, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], undefined, undefined, true);
      tabFactory.addSubtab("GPU", "os-gpu-memory", "Memory Used", [
        { metric: "memory_used", order: 1, color: Color.metric.memory.used, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], undefined, undefined, true);
      tabFactory.addSubtab("GPU", "os-gpu-memory", "Memory Reserved", [
        { metric: "memory_reserved", order: 2, color: Color.metric.memory.reserved, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], undefined, undefined, true);
      tabFactory.addSubtab("GPU", "os-gpu-memory", "Memory Free", [
        { metric: "memory_free", order: 3, color: Color.metric.memory.free, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items }
      ], undefined, undefined, true);
      tabFactory.addSubtab("GPU", "os-gpu-temp", "Temperature", [
        { metric: "temperature", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }
      ], undefined, undefined, true);
      tabFactory.addSubtab("GPU", "os-gpu-encoder", "Encoder", [
        { metric: "encoder_utilization", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }
      ], undefined, undefined, true);
      tabFactory.addSubtab("GPU", "os-gpu-decoder", "Decoder", [
        { metric: "decoder_utilization", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }
      ], undefined, undefined, true);
      tabFactory.addSubtab("GPU", "os-gpu-power", "Power", [
        { metric: "power_usage", order: 0, color: Color.palette.red, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items }
      ], undefined, undefined, true);
      tabFactory.addSubtab("GPU", "os-gpu-graphics-clock", "Graphics Clock", [
        { metric: "graphics_clock", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }
      ], undefined, undefined, true);
      tabFactory.addSubtab("GPU", "os-gpu-sm-clock", "SM Clock", [
        { metric: "sm_clock", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }
      ], undefined, undefined, true);
      tabFactory.addSubtab("GPU", "os-gpu-memory-clock", "Memory Clock", [
        { metric: "memory_clock", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }
      ], undefined, undefined, true);
      tabFactory.addSubtab("GPU", "os-gpu-pcie-rx", "PCIe RX", [
        { metric: "pcie_rx", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }
      ], undefined, undefined, true);
      tabFactory.addSubtab("GPU", "os-gpu-pcie-tx", "PCIe TX", [
        { metric: "pcie_tx", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }
      ], undefined, undefined, true);

      tabs.push(...tabFactory.getSubtabs());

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
        , undefined, undefined, true
      );
      tabFactory.addSubtab("Docker", "docker-memory-used", "Memory Used", [
        { metric: "memory_used", order: 1, color: Color.metric.memory.used, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], undefined, undefined, true);
      tabFactory.addSubtab("Docker", "docker-memory-free", "Memory Free", [
        { metric: "memory_free", order: 2, color: Color.metric.memory.free, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items }
      ], undefined, undefined, true);
      tabFactory.addSubtab("Docker", "docker-memory-available", "Memory Available", [
        { metric: "memory_available", order: 0, color: Color.metric.memory.available, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], undefined, undefined, true);
      tabFactory.addSubtab("Docker", "docker-read-io", "Read", [
        { metric: "read_bytes", order: 0, color: Color.metric.data.throughput.read, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], undefined, undefined, true);
      tabFactory.addSubtab("Docker", "docker-write-io", "Write", [
        { metric: "write_bytes", order: 0, color: Color.metric.data.throughput.write, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], undefined, undefined, true);
      tabFactory.addSubtab("Docker", "docker-read-io", "Read IO", [
        { metric: "read_io", order: 0, color: Color.metric.iops.read, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], undefined, undefined, true);
      tabFactory.addSubtab("Docker", "docker-write-io", "Write IO", [
        { metric: "write_io", order: 0, color: Color.metric.iops.write, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], undefined, undefined, true);
      tabFactory.addSubtab("Docker", "docker-lan-in", "LAN In", [
        { metric: "rx_bytes", order: 0, color: Color.metric.network.throughput.read, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], undefined, undefined, true);
      tabFactory.addSubtab("Docker", "docker-lan-out", "LAN Out", [
        { metric: "tx_bytes", order: 0, color: Color.metric.network.throughput.write, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], undefined, undefined, true);
      tabFactory.addSubtab("Docker", "docker-size", "Size", [
        { metric: "size_root_fs", order: 0, color: Color.metric.primary, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], undefined, undefined, true);
      tabFactory.addSubtab("Docker", "docker-size-rw", "Size RW", [
        { metric: "size_rw", order: 0, color: Color.metric.primary, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items },
      ], undefined, undefined, true);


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
        ], undefined, undefined, true);
      }

      tabs.push(...tabFactory.getSubtabs());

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
      tabs.push({
        title: 'SEA',
        tabId: 'os-sea',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('sea', 'trans_bytes')
                .getAggrGraph(CHART_TYPE.area, true, -1),
              new LinuxMetrics.Metric('sea', 'recv_bytes')
                .getAggrGraph(CHART_TYPE.area, true, 1)
            ],
            uuids: seas.map(sea => sea.item_id),
            aggregated: true,
          } as FourGraphBox,
          {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Packets"
          } as TextBox,
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('sea', 'trans_packets')
                .getAggrGraph(CHART_TYPE.area, true, -1),
              new LinuxMetrics.Metric('sea', 'recv_packets')
                .getAggrGraph(CHART_TYPE.area, true, 1)
            ],
            uuids: seas.map(lan => lan.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });
    }

    const itemProperties_ame = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'ame_ratio' } });
    if ((this.itemId.startsWith('power_') || this.itemId.startsWith('cloud_power')) && itemProperties_ame) {
      tabs.push({
        title: 'AME',
        tabId: 'os-ame',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('server', 'ame_compres')
                .getAggrGraph(CHART_TYPE.line, false, 1),
              new LinuxMetrics.Metric('server', 'ame_deficit')
                .getAggrGraph(CHART_TYPE.line, false, 1)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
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
      const wlmSubTabs: Tab[] = [];
      wlmSubTabs.push({
        title: 'CPU',
        tabId: 'os-wlm-cpu',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('wlm', 'wlm_cpu')
                .getAggrGraph(CHART_TYPE.area, true, 1)
            ],
            uuids: wlms.filter(wlm => wlm.label.indexOf("TOTAL") === -1).map(wlm => wlm.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });
      wlmSubTabs.push({
        title: 'MEM',
        tabId: 'os-wlm-mem',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('wlm', 'wlm_mem')
                .getAggrGraph(CHART_TYPE.area, true, 1)
            ],
            uuids: wlms.filter(wlm => wlm.label.indexOf("TOTAL") === -1).map(wlm => wlm.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });
      wlmSubTabs.push({
        title: 'DKIO',
        tabId: 'os-wlm-dkio',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('wlm', 'wlm_dkio')
                .getAggrGraph(CHART_TYPE.area, true, 1)
            ],
            uuids: wlms.filter(wlm => wlm.label.indexOf("TOTAL") === -1).map(wlm => wlm.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'WLM',
        content: [],
        subTabs: wlmSubTabs,
      });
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
        const subTabsZfs: Tab[] = [];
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

          subTabsZfs.unshift({
            title: 'CFG',
            tabId: 'os-zfs-config',
            content: [
              poolMirrorDiskTable.generateBox(),
              diskTable.generateBox()
            ],
          });
        }

        // GRAPHS
        subTabsZfs.push({
          title: 'Pool IO',
          tabId: 'os-zfs-pool-io',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('zfs_pool', 'read_iops').getAggrGraph(CHART_TYPE.line, true, -1),
              new LinuxMetrics.Metric('zfs_pool', 'write_iops').getAggrGraph(CHART_TYPE.line, true, 1)
            ],
            uuids: poolIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Pool',
          } as unknown as FourGraphBox],
        });

        subTabsZfs.push({
          title: 'Pool Data',
          tabId: 'os-zfs-pool-data',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('zfs_pool', 'read_data').getAggrGraph(CHART_TYPE.line, true, -1),
              new LinuxMetrics.Metric('zfs_pool', 'write_data').getAggrGraph(CHART_TYPE.line, true, 1)
            ],
            uuids: poolIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Pool',
          } as unknown as FourGraphBox],
        });

        subTabsZfs.push({
          title: 'VDEV IO',
          tabId: 'os-zfs-volume-io',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('zfs_volume', 'read_iops').getAggrGraph(CHART_TYPE.line, true, -1),
              new LinuxMetrics.Metric('zfs_volume', 'write_iops').getAggrGraph(CHART_TYPE.line, true, 1)
            ],
            uuids: volumeIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'VDEV',
            parent: { label: 'Pool', subsystem: 'zfs_pool' },
          } as unknown as FourGraphBox],
        });

        subTabsZfs.push({
          title: 'VDEV Data',
          tabId: 'os-zfs-volume-data',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('zfs_volume', 'read_data').getAggrGraph(CHART_TYPE.line, true, -1),
              new LinuxMetrics.Metric('zfs_volume', 'write_data').getAggrGraph(CHART_TYPE.line, true, 1)
            ],
            uuids: volumeIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'VDEV',
            parent: { label: 'Pool', subsystem: 'zfs_pool' },
          } as unknown as FourGraphBox],
        });

        subTabsZfs.push({
          title: 'Disk IO',
          tabId: 'os-zfs-disk-io',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('zfs_disk', 'read_iops').getAggrGraph(CHART_TYPE.line, true, -1),
              new LinuxMetrics.Metric('zfs_disk', 'write_iops').getAggrGraph(CHART_TYPE.line, true, 1)
            ],
            uuids: diskIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Disk',
            parent: { label: 'Pool', subsystem: 'zfs_pool' },
          } as unknown as FourGraphBox],
        });

        subTabsZfs.push({
          title: 'Disk Data',
          tabId: 'os-zfs-disk-data',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('zfs_disk', 'read_data').getAggrGraph(CHART_TYPE.line, true, -1),
              new LinuxMetrics.Metric('zfs_disk', 'write_data').getAggrGraph(CHART_TYPE.line, true, 1)
            ],
            uuids: diskIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Disk',
            parent: { label: 'Pool', subsystem: 'zfs_pool' },
          } as unknown as FourGraphBox],
        });

        subTabsZfs.push({
          title: 'Pool Size',
          tabId: 'os-zfs-pool-size',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('zfs_pool', 'memory_size').getAggrGraph(CHART_TYPE.line, true, 1)
            ],
            uuids: poolIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Pool',
          } as unknown as FourGraphBox],
        });

        subTabsZfs.push({
          title: 'Pool Alloc',
          tabId: 'os-zfs-pool-alloc',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('zfs_pool', 'memory_allocated').getAggrGraph(CHART_TYPE.line, true, 1)
            ],
            uuids: poolIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Pool',
          } as unknown as FourGraphBox],
        });

        subTabsZfs.push({
          title: 'Pool Free',
          tabId: 'os-zfs-pool-free',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('zfs_pool', 'memory_free').getAggrGraph(CHART_TYPE.line, true, 1)
            ],
            uuids: poolIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Pool',
          } as unknown as FourGraphBox],
        });

        subTabsZfs.push({
          title: 'Pool Used %',
          tabId: 'os-zfs-pool-percent',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('zfs_pool', 'capacity_used_percent').getAggrGraph(CHART_TYPE.line, false, 1)
            ],
            uuids: poolIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Pool',
          } as unknown as FourGraphBox],
        });

        subTabsZfs.push({
          title: 'Pool Fragmentation %',
          tabId: 'os-zfs-pool-frag-percent',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('zfs_pool', 'fragmentation_percent').getAggrGraph(CHART_TYPE.line, false, 1)
            ],
            uuids: poolIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Pool',
          } as unknown as FourGraphBox],
        });

        subTabsZfs.push({
          title: 'VDEV Mem Alloc',
          tabId: 'os-zfs-volume-mem-alloc',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('zfs_volume', 'memory_allocated').getAggrGraph(CHART_TYPE.line, true, 1)
            ],
            uuids: volumeIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'VDEV',
            parent: { label: 'Pool', subsystem: 'zfs_pool' },
          } as unknown as FourGraphBox],
        });

        subTabsZfs.push({
          title: 'VDEV Mem Free',
          tabId: 'os-zfs-volume-mem-free',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('zfs_volume', 'memory_free').getAggrGraph(CHART_TYPE.line, true, 1)
            ],
            uuids: volumeIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'VDEV',
            parent: { label: 'Pool', subsystem: 'zfs_pool' },
          } as unknown as FourGraphBox],
        });

        subTabsZfs.push({
          title: 'Cache %',
          tabId: 'os-zfs-cache',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('server', 'hit_percent').getAggrGraph(CHART_TYPE.line, false, 1),
              new LinuxMetrics.Metric('server', 'ioh_percent').getAggrGraph(CHART_TYPE.line, false, 1),
              new LinuxMetrics.Metric('server', 'miss_percent').getAggrGraph(CHART_TYPE.line, false, 1),
              new LinuxMetrics.Metric('server', 'l2hit_percent').getAggrGraph(CHART_TYPE.line, false, 1),
              new LinuxMetrics.Metric('server', 'l2miss_percent').getAggrGraph(CHART_TYPE.line, false, 1),
              new LinuxMetrics.Metric('server', 'l2miss_pref').getAggrGraph(CHART_TYPE.line, false, 1),
            ],
            uuids: [this.itemId],
            interval: GRAPH_INTERVAL.day,
            aggregated: false,
            label: 'Cache',
          } as FourGraphBox],
        });

        // ZFS tab
        tabs.push({
          title: 'ZFS',
          content: [],
          subTabs: subTabsZfs,
        });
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
        const subTabsPsi: Tab[] = [];
        subTabsPsi.push({
          title: 'CPU',
          tabId: 'psi-cpu',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new LinuxMetrics.Metric('server', 'psi_cpu_full')
                  .getAggrGraph(CHART_TYPE.line, false, 1),
                new LinuxMetrics.Metric('server', 'psi_cpu_some')
                  .getAggrGraph(CHART_TYPE.line, false, 1),
              ],
              uuids: [this.itemId],
              aggregated: false,
            } as FourGraphBox,
          ],
          help: psiHelp,
        });
        subTabsPsi.push({
          title: 'Memory',
          tabId: 'psi-mem',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new LinuxMetrics.Metric('server', 'psi_memory_full')
                  .getAggrGraph(CHART_TYPE.line, false, 1),
                new LinuxMetrics.Metric('server', 'psi_memory_some')
                  .getAggrGraph(CHART_TYPE.line, false, 1),
              ],
              uuids: [this.itemId],
              aggregated: false,
            } as FourGraphBox,
          ],
          help: psiHelp,
        });
        subTabsPsi.push({
          title: 'IO',
          tabId: 'psi-io',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new LinuxMetrics.Metric('server', 'psi_io_full')
                  .getAggrGraph(CHART_TYPE.line, false, 1),
                new LinuxMetrics.Metric('server', 'psi_io_some')
                  .getAggrGraph(CHART_TYPE.line, false, 1),
              ],
              uuids: [this.itemId],
              aggregated: false,
            } as FourGraphBox,
          ],
          help: psiHelp,
        });
        // PSI tab
        tabs.push({
          title: 'Pressure',
          content: [],
          subTabs: subTabsPsi,
        });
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

    const itemPropertiesVolumes = await this.itemPropertiesRepository.findOne({
      where: { item_id: this.itemId, property_name: 'volgroup_list' }
    });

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
          logical_volumes?: { [lv: string]: { filesystem?: string; disks?: string[] } };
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

      if (this.itemPropertiesRepository.findOneBy({
        property_name: 'volgroup_list',
        item_id: this.itemId
      })) {
        topologies.push({
          label: "LVM / Filesystem",
          type: "linux-volume",
          hw_type: 'vmware',
          item_id: this.itemId ? this.itemId : undefined
        });
      }
      subTabs.push(lvmTab);
    }

    const itemPropertiesLinuxVolumes = await this.itemPropertiesRepository.findOne({
      where: { item_id: this.itemId, property_name: 'linux_volgroup_list' }
    });

    if (itemPropertiesLinuxVolumes) {
      let volumeData: {
        [volume_group: string]: {
          logical_volumes?: { [lv: string]: { filesystem?: string; disks?: string[] } };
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
    }
    if (fs_usage.length >= 1) {

      const itemIds = fs_usage.map(fs_usage_p => fs_usage_p.item_id);
      //const mountedOn = await ItemPropertiesWrapper.getProperty(itemIds, 'mounted_on');
      const filesystem_label = await ItemPropertiesWrapper.getProperty(itemIds, 'filesystem');


      subTabs.push({
        title: 'Total',
        tabId: 'os-fs-total',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('fs', 'fs_total')
                .getAggrGraph(CHART_TYPE.area, true, 0)
            ],
            uuids: fs_usage.map(fs_usage_p => fs_usage_p.item_id),
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Mounted on',
            minInterval: 60,
            properties: [
              {
                label: "Filesystem",
                values: filesystem_label
              }
            ]
          } as unknown as FourGraphBox,
        ],
      });

      subTabs.push({
        title: 'Used',
        tabId: 'os-fs-used',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('fs', 'fs_used')
                .getAggrGraph(CHART_TYPE.area, true, 0)
            ],
            uuids: fs_usage.map(fs_usage_p => fs_usage_p.item_id),
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Mounted on',
            minInterval: 60,
            properties: [
              {
                label: "Filesystem",
                values: filesystem_label
              }
            ]
          } as unknown as FourGraphBox,
        ],
      });

      subTabs.push({
        title: 'Available',
        tabId: 'os-fs-available',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('fs', 'fs_available')
                .getAggrGraph(CHART_TYPE.area, true, 0)
            ],
            uuids: fs_usage.map(fs_usage_p => fs_usage_p.item_id),
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Mounted on',
            minInterval: 60,
            properties: [
              {
                label: "Filesystem",
                values: filesystem_label
              }
            ]
          } as unknown as FourGraphBox,
        ],
      });

      subTabs.push({
        title: 'Usage %',
        tabId: 'os-fs-usage',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('fs', 'fs_usage')
                .getAggrGraph(CHART_TYPE.line, false, 1),
            ],
            uuids: itemIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Mounted on',
            minInterval: 60,
            properties: [
              {
                label: "Filesystem",
                values: filesystem_label
              }
            ]
          } as unknown as FourGraphBox,
        ],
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
          source: "linux"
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
      let MultipathLines: { [item_id: string]: { wwid: string; alias: string; attributes: string; paths: string; }; } = JSON.parse(itemPropertiesMultiLin.property_value);
      for (const itemId in MultipathLines) {
        const line = MultipathLines[itemId];
        let formattedPaths = line.paths.replace(/\//g, '\n').trimEnd();
        LinuxMultiTable.addRow([
          { order: 0, value: line.wwid },
          { order: 1, value: line.alias },
          { order: 2, value: line.attributes },
          { order: 3, value: formattedPaths },
        ]);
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
    let mapping = new Mapping(this.itemId, MappingType.storage);
    if (await mapping.isExists()) {
      tabs.push(
        await mapping.genTab()
      );
    }

    // other self monitoring tabs
    const selfMonitoringItem = await getSelfMonitoringAgent();
    if (selfMonitoringItem && selfMonitoringItem.item_id === this.itemId) {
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

export class LinuxOldMetrics {
  static Metric = class extends Metric {
    subsystem: string = 'server';

    init() {
      const metric = MetricClass.getMetric(ClassKey.VIRTUALIZATION, HwTypeKey.LINUX, this.subsystem, this.metric);
      if (metric) {
        Object.assign(this, metric);
      }
      return this;
    }
  };

  static CpuSysMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'cpu_sys';
    order: number = 2;
    color: string = Color.linux.metric.cpu.sys;
  };

  static CpuUsrMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'cpu_usr';
    order: number = 3;
    color: string = Color.linux.metric.cpu.usr;
  };

  static CpuWaitMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'cpu_wait';
    order: number = 1;
    color: string = Color.linux.metric.cpu.wait;
  };

  static CpuStolenMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'cpu_stolen';
    order: number = 0;
    color: string = Color.linux.metric.cpu.stolen;
  };

  static CpuIdleMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'cpu_idle';
    order: number = 4;
    color: string = Color.linux.metric.cpu.idle;
  };

  static CpuUtilPercentMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_util';
    order: number = 2;
    color: string = Color.linux.metric.cpu.util;
  };

  // LAN
  static SendBytesMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = true;
    metric: string = 'send_bytes';
    order: number = 3;
    color: string = Color.metric.network.throughput.write;
  };

  static ReceivedBytesMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = true;
    metric: string = 'received_bytes';
    order: number = 3;
    color: string = Color.metric.network.throughput.read;
  };

  // MEM
  static MemoryTotalMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'mem_total';
    order: number = 8;
    color: string = Color.linux.metric.memory.total;
  };
  static Memory2Metric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'mem2';
    order: number = 7;
    color: string = Color.linux.metric.memory.mem2;
  };
  static MemoryFreeMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = true;
    metric: string = 'mem_free';
    order: number = 5;
    color: string = Color.linux.metric.memory.free;
  };
  static Memory4Metric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = true;
    metric: string = 'mem4';
    order: number = 3;
    color: string = Color.linux.metric.memory.mem4;
  };
  static MemoryUsedMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = true;
    metric: string = 'mem_used';
    order: number = 2;
    color: string = Color.linux.metric.memory.used;
  };
  static MemoryFSCacheMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = true;
    metric: string = 'mem_fs_cache';
    order: number = 4;
    color: string = Color.linux.metric.memory.cache;
  };
  static MemoryUtilPercentMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'mem_util';
    order: number = 4;
    color: string = Color.linux.metric.memory.util;
  };
  static MemoryWTSizeMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = true;
    metric: string = 'wtsize';
    order: number = 6;
    color: string = Color.linux.metric.memory.wtsize;
  };

  //PGS
  static Paging1Metric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = true;
    metric: string = 'pgs1';
    order: number = 5;
    color: string = Color.linux.metric.pages.pgs1;
  };
  static Paging2Metric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = true;
    metric: string = 'pgs2';
    order: number = 5;
    color: string = Color.linux.metric.pages.pgs2;
  };
  static Paging3Metric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = true;
    metric: string = 'pgs3';
    order: number = 5;
    color: string = Color.linux.metric.pages.pgs3;
  };
  static Paging4Metric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = true;
    metric: string = 'pgs4';
    order: number = 5;
    color: string = Color.linux.metric.pages.pgs4;
  };

}

export class SolarisOldMetrics {
  static Metric = class extends Metric {
    subsystem: string = 'osagent_zone';

    init() {
      const metric = MetricClass.getMetric(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, this.subsystem, this.metric);
      if (metric) {
        Object.assign(this, metric);
      }
      return this;
    }
  };

  // CPU OS
  static CpuSystemMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'cpu_system';
    order: number = 2;
    color: string = Color.linux.metric.cpu.sys;
  };

  static CpuUserMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'cpu_user';
    order: number = 3;
    color: string = Color.linux.metric.cpu.usr;
  };

  static CpuWaitMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'cpu_wait';
    order: number = 1;
    color: string = Color.linux.metric.cpu.wait;
  };

  static CpuIdleMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'cpu_idle';
    order: number = 4;
    color: string = Color.linux.metric.cpu.idle;
  };

  // CPU Queue
  static LogicalCpuMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'virtual_p';
    order: number = 1;
    color: string = Color.linux.metric.cpu.virtual;
  };

  static LoadCpuMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'load';
    order: number = 1;
    color: string = Color.linux.metric.cpu.load;
  };

  static BlockedCpuMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'blocked_p';
    order: number = 1;
    color: string = Color.linux.metric.cpu.blocked;
  };

  // MEM OS
  static MemoryFreeMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = true;
    metric: string = 'mem_free';
    order: number = 1;
    color: string = Color.linux.metric.memory.free;
  };

  static MemoryUsedMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = true;
    metric: string = 'mem_used';
    order: number = 1;
    color: string = Color.linux.metric.memory.used;
  };
  static MemoryFSCacheMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = true;
    metric: string = 'mem_in_use_client';
    order: number = 1;
    color: string = Color.linux.metric.memory.client;
  };

  //PGS
  static Paging1Metric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = true;
    metric: string = 'pgs1';
    order: number = 5;
    color: string = Color.linux.metric.pages.pgs1;
  };
  static Paging2Metric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = true;
    metric: string = 'pgs2';
    order: number = 5;
    color: string = Color.linux.metric.pages.pgs2;
  };
  static Paging3Metric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = true;
    metric: string = 'pgs3';
    order: number = 5;
    color: string = Color.linux.metric.pages.pgs3;
  };
  static Paging4Metric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = true;
    metric: string = 'pgs4';
    order: number = 5;
    color: string = Color.linux.metric.pages.pgs4;
  };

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

    let tabs: Tab[] = [];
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

    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new LinuxMetrics.Metric('server', 'cpu_util')
              .getAggrGraph(CHART_TYPE.line, false, 0, METRIC_AGGREGATE.items)
          ],
          uuids: ids,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Memory Used %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new LinuxMetrics.Metric('server', 'mem_util')
              .getAggrGraph(CHART_TYPE.line, false, 0, METRIC_AGGREGATE.items)
          ],
          uuids: ids,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Memory Used',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new LinuxMetrics.Metric('server', 'mem_used')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: ids,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Memory Free',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new LinuxMetrics.Metric('server', 'mem_free')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: ids,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }

}


export class LinuxServergroupPage extends LinuxgroupsPage {
  subsystem: string = 'server';

  constructor(
    public itemId: string,
    public request: Request,
    public groupId?: string
  ) {
    super(itemId, request);
  };

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: "linux",
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'VM ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [];
    if (this.itemId.startsWith('Linux_')) {
      tabs.push({
        title: 'CPU OS',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxOldMetrics.CpuIdleMetric().init(),
              new LinuxOldMetrics.CpuUsrMetric().init(),
              new LinuxOldMetrics.CpuSysMetric().init(),
              new LinuxOldMetrics.CpuWaitMetric().init(),
              new LinuxOldMetrics.CpuStolenMetric().init(),
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }
    else {
      tabs.push({
        title: 'CPU OS',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxOldMetrics.CpuSysMetric().init(),
              new LinuxOldMetrics.CpuUsrMetric().init(),
              new LinuxOldMetrics.CpuWaitMetric().init(),
              new LinuxOldMetrics.CpuIdleMetric().init(),
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }

    if (this.itemId.startsWith('Linux_')) {
      tabs.push({
        title: 'CPU Queue',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('server', 'logical_processors')
                .getGraph(CHART_TYPE.line, false, 1, Color.linux.processors),
              new LinuxMetrics.Metric('server', 'load_avrg')
                .getGraph(CHART_TYPE.line, false, 1, Color.linux.cpu.load),
              new LinuxMetrics.Metric('server', 'blocked_processes')
                .getGraph(CHART_TYPE.line, false, 1, Color.linux.cpu.blocked.processes),
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }

    let jobs = await this.objectItemsRepository.find({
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

    const jobCommands = await ItemPropertiesWrapper.getProperty(jobs.map(job => job.item_id), 'command');
    const jobUsers = await ItemPropertiesWrapper.getProperty(jobs.map(job => job.item_id), 'user');

    if (jobs.length >= 1) {
      tabs.push({
        title: 'Job',
        content: [
          {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "JOB CPU"
          } as TextBox,
          {
            type: BOX_TYPE.MultiGraphBox,
            graphs: [
              {
                metrics: [
                  new LinuxMetrics.Metric('job', 'time_difference')
                    .getAggrGraph(CHART_TYPE.area, true, 1)
                ],
                uuids: jobs.map(job => job.item_id),
                aggregated: true,
                interval: GRAPH_INTERVAL.day,
                label: 'PID',
                properties: [
                  {
                    label: "User",
                    values: jobUsers
                  },
                  {
                    label: "Command",
                    values: jobCommands
                  }
                ]
              },
              {
                metrics: [
                  new LinuxMetrics.Metric('job', 'time_difference')
                    .getAggrGraph(CHART_TYPE.area, true, 1)
                ],
                uuids: jobs.map(job => job.item_id),
                aggregated: true,
                interval: GRAPH_INTERVAL.week,
                label: 'PID',
                properties: [
                  {
                    label: "User",
                    values: jobUsers
                  },
                  {
                    label: "Command",
                    values: jobCommands
                  }
                ]
              },
            ],
          } as MultiGraphBox<GraphBaseInterval>,
          {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Job Memory"
          } as TextBox,
          {
            type: BOX_TYPE.MultiGraphBox,
            graphs: [
              {
                metrics: [
                  new LinuxMetrics.Metric('job', 'rss')
                    .getAggrGraph(CHART_TYPE.area, true, 1)
                ],
                uuids: jobs.map(job => job.item_id),
                aggregated: true,
                interval: GRAPH_INTERVAL.day,
                label: 'PID',
                properties: [
                  {
                    label: "User",
                    values: jobUsers
                  },
                  {
                    label: "Command",
                    values: jobCommands
                  }
                ]
              },
              {
                metrics: [
                  new LinuxMetrics.Metric('job', 'rss')
                    .getAggrGraph(CHART_TYPE.area, true, 1)
                ],
                uuids: jobs.map(job => job.item_id),
                aggregated: true,
                interval: GRAPH_INTERVAL.week,
                label: 'PID',
                properties: [
                  {
                    label: "User",
                    values: jobUsers
                  },
                  {
                    label: "Command",
                    values: jobCommands
                  }
                ]
              },
            ],
          } as MultiGraphBox<GraphBaseInterval>,
        ],
        help: {
          text: 'How it works?',
          url: 'https://xormon.com/job-top.php'
        }
      });
    }

    if (this.itemId.startsWith('Linux_')) {
      tabs.push({
        title: 'Memory',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxOldMetrics.MemoryFreeMetric().init(),
              new LinuxOldMetrics.MemoryUsedMetric().init(),
              new LinuxOldMetrics.MemoryFSCacheMetric().init(),
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }

    tabs.push({
      title: 'Paging In/Out',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new LinuxMetrics.Metric('server', 'pgs2')
              .getGraph(CHART_TYPE.line, false, 1, Color.linux.metric.pages.pgs2),
            new LinuxMetrics.Metric('server', 'pgs1')
              .getGraph(CHART_TYPE.line, false, -1, Color.linux.metric.pages.pgs1),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    /*    const pgs = await ItemPropertiesWrapper.getProperty(this.itemId, 'pgs');
              properties: [
                {
                 label: "from",
                 values: pgs,
               },
              ]
    */
    tabs.push({
      title: 'Paging %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new LinuxMetrics.Metric('server', 'pgs4')
              .getGraph(CHART_TYPE.line, false, 0, Color.linux.metric.pages.pgs4),
            //new LinuxOldMetrics.Paging4Metric().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    /*             new LinuxOldMetrics.Paging3Metric().init(), */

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
      tabs.push({
        title: 'LAN',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('lan', 'recv_bytes')
                .getAggrGraph(CHART_TYPE.area, true, -1),
              new LinuxMetrics.Metric('lan', 'trans_bytes')
                .getAggrGraph(CHART_TYPE.area, true, 1)
            ],
            uuids: lans.map(lan => lan.item_id),
            aggregated: true,
          } as FourGraphBox,
          {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Packets"
          } as TextBox,
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('lan', 'recv_packets')
                .getAggrGraph(CHART_TYPE.area, true, -1),
              new LinuxMetrics.Metric('lan', 'trans_packets')
                .getAggrGraph(CHART_TYPE.area, true, 1)
            ],
            uuids: lans.map(lan => lan.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });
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
      tabs.push({
        title: 'SAN',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('san', 'recv_bytes')
                .getAggrGraph(CHART_TYPE.area, true, -1),
              new LinuxMetrics.Metric('san', 'trans_bytes')
                .getAggrGraph(CHART_TYPE.area, true, 1)
            ],
            uuids: sans.map(san => san.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'SAN IO',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('san', 'iops_in')
                .getAggrGraph(CHART_TYPE.area, true, -1),
              new LinuxMetrics.Metric('san', 'iops_out')
                .getAggrGraph(CHART_TYPE.area, true, 1)
            ],
            uuids: sans.map(san => san.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });
    }

    if (sans.length >= 1) {
      tabs.push({
        title: 'SAN Latency',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('san', 'resp_t_r')
                .getAggrGraph(CHART_TYPE.line, false, -1),
              new LinuxMetrics.Metric('san', 'resp_t_w')
                .getAggrGraph(CHART_TYPE.line, false, 1)
            ],
            uuids: sans.map(san => san.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });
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
      tabs.push({
        title: 'SEA',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('sea', 'trans_bytes')
                .getAggrGraph(CHART_TYPE.area, true, -1),
              new LinuxMetrics.Metric('sea', 'recv_bytes')
                .getAggrGraph(CHART_TYPE.area, true, 1)
            ],
            uuids: seas.map(sea => sea.item_id),
            aggregated: true,
          } as FourGraphBox,
          {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Packets"
          } as TextBox,
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LinuxMetrics.Metric('sea', 'trans_packets')
                .getAggrGraph(CHART_TYPE.area, true, -1),
              new LinuxMetrics.Metric('sea', 'recv_packets')
                .getAggrGraph(CHART_TYPE.area, true, 1)
            ],
            uuids: seas.map(lan => lan.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });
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
