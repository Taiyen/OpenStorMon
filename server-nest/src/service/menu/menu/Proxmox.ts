import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE, UNIT_PREFIX } from '@const/pageResponse.constants';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { MenuClassFolder, MenuFolder, MenuItem, MenuLink, Newable } from '@dto/menuResponse.dto';
import { ChartType, FourGraphBox, GraphTableProperty, HeatmapBox, HeatmapContent, HtmlTextBox, Metric, Page, Tab, TableBox } from '@dto/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemRelation } from '@entity/itemRelation.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { AgentMapping } from '@entity/agentMapping.entity';
import { buildLinuxMetrics, LinuxMetrics } from './Linux';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { Item } from '@xormon/service/configuration/Item';
import { Color } from '@const/color.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants';
import { MetricsWrapper as MetricClass, MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { Request } from 'express';
import { In, Not } from 'typeorm';
import { ItemProperty } from '@entity/itemProperty.entity';
import { HealthStatus } from './HealthStatus';
import { Heatmap } from './Heatmap';
import { Mapping, MappingType } from './Mapping';
import { Overview } from './Overview';
import { ITableColumn, Table } from './Table';
import { Top } from './Top';
import { URL } from './URL';
import { ConfigurationTable } from './ConfigurationTable';
import { ConfigurationDetection } from '@xormon/service/configuration/ConfigurationDetection';
import { GraphBuilder } from './GraphBuilder';
import { AbstractFolder, AbstractPage } from './AbstractMenu';
import { Summary } from './Summary';
import { CustomTop } from './CustomTop';
import { LogWrapper } from './LogWrapper';
import { Advisor, errorNoAvailablePerfData } from './Advisor';
import { TopInterval } from '@dto/reportItem.dto';
import { MPDefault, TabFactory } from "@xormon/service/menu/menu/TabFactory";
import { Topology } from "./Topology";
import { HealthStatusTimeLineTabFactory } from "./HealthStatusTimelineBuilder";
import { CapacityTableBuilder } from "./CapacityTableBuilder";

const cpu_peak_help = {
  url: "https://xormon.com/max_vrs_average.php",
  text: "How it works?",
};

const cpu_psi_help = {
  url: "https://xormon.com/Linux-pressure.php",
  text: "How it works?",
};

const createProxmoxSnapshotTable = async (
  properties: ItemProperty[],
  showItem: boolean = false,
  itemType: 'vm' | 'lxc' = 'vm',
): Promise<TableBox> => {
  try {
    let snapshotTable = new Table();

    if (showItem) {
      snapshotTable.addHeader({ value: itemType === 'vm' ? 'VM' : 'LXC' });
      snapshotTable.addHeader({ value: 'Cluster' });
      snapshotTable.addHeader({ value: 'Node' });
    }

    snapshotTable
      .addHeader({ value: 'Snapshot' })
      .addHeader({ value: 'Created', unit: UNIT.timestamp, number: true })
      .addHeader({ value: 'Includes RAM' })
      .addHeader({ value: 'Parent' })
      .addHeader({ value: 'Description' });

    let mappedItems: { [item_id: string]: ObjectItem; } = {};
    if (showItem) {
      const items = await getDataSource().getRepository(ObjectItem).find({
        where: {
          hw_type: HwTypeKey.PROXMOX,
          subsystem: itemType,
        },
        relations: {
          parents: {
            _parent: true,
          },
        },
      });

      for (const item of items) {
        mappedItems[item.item_id] = item;
      }
    }

    for (const property of properties) {
      let snapshots: {
        [name: string]: {
          name: string;
          description: string;
          snaptime: number;
          vmstate: number;
          parent: string;
        };
      } = JSON.parse(property.property_value);

      for (const name in snapshots) {
        const snapshot = snapshots[name];
        let row: ITableColumn[] = [];
        let iNext = 0;

        if (showItem) {
          if (mappedItems[property.item_id]) {
            const cluster = mappedItems[property.item_id].parents.find(
              p => p?._parent?.subsystem === 'cluster'
            )?._parent;
            const node = mappedItems[property.item_id].parents.find(
              p => p?._parent?.subsystem === 'node'
            )?._parent;

            row.push({
              order: 0,
              value: mappedItems[property.item_id].label,
              url: URL.generate('proxmox', itemType, property.item_id),
            });
            row.push({
              order: 1,
              value: cluster ? cluster.label : '',
              url: cluster ? URL.generate('proxmox', 'cluster', cluster.item_id) : undefined,
            });
            row.push({
              order: 2,
              value: node ? node.label : '',
              url: node ? URL.generate('proxmox', 'node', node.item_id) : undefined,
            });
          } else {
            row.push({ order: 0, value: 'Unknown (' + property.item_id + ')' });
            row.push({ order: 1, value: '' });
            row.push({ order: 2, value: '' });
          }
          iNext = 3;
        }

        row.push(
          { order: iNext, value: snapshot.name },
          { order: iNext + 1, value: snapshot.snaptime },
          { order: iNext + 2, value: snapshot.vmstate ? 'Yes' : 'No' },
          { order: iNext + 3, value: snapshot.parent },
          { order: iNext + 4, value: snapshot.description },
        );

        snapshotTable.addRow(row);
      }
    }

    snapshotTable.sortByIndex(showItem ? 4 : 1);
    if (showItem) {
      snapshotTable.sortByIndex(0, undefined, true);
    }

    return snapshotTable.generateBox();
  } catch (e) {
    console.error('[ProxmoxSnapshotTable]:', e);
    return null;
  }
};

// menu folders
export class ProxmoxFolder extends AbstractFolder {
  hwType: string = 'proxmox';
  children?: Array<MenuItem>;

  objectItemsRepository = getDataSource().getRepository(ObjectItem);
  itemRelationsRepository = getDataSource().getRepository(ItemRelation);

  async getChildren(): Promise<Array<MenuItem>> {
    return null;
  }
}

export class ProxmoxSubsystemFolder extends ProxmoxFolder {
  subsystem: string;
  itemId: string;

  constructor(itemId?: string) {
    super();
    if (itemId !== null) {
      this.itemId = itemId;
    }
  }
}

export class ProxmoxRootFolder extends ProxmoxFolder {
  // pages: Heatmap, Configuration
  // subsystems: cluster (folders)
  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
    menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration', 'configuration'));
    menuItems.push(new MenuLink('Capacity', this.hwType + '/global-capacity', 'capacity'));
    menuItems.push(new MenuLink('Advisor', this.hwType + '/advisor', 'advisor'));
    //menuItems.push(new MenuLink('Health status', this.hwType + '/health-status', 'health-status'));
    menuItems.push(new MenuLink('Topology', this.hwType + '/topology', 'topology'));

    if (await LogWrapper.checkOsAgentLogPage(this.hwType)) {
      menuItems.push(new MenuLink(LogWrapper.LOG_PAGE_TITLE, this.hwType + '/logs', 'logs'));
    }

    const reportsFolder = new MenuClassFolder('Reports', 'reports', true, this.hwType + '-reports');
    reportsFolder.children = [
      new MenuLink('VM TOP', this.hwType + '/vm-top', 'vm-top'),
      new MenuLink('Overview', this.hwType + '/overview', 'overview'),
      new MenuLink('Performance View', this.hwType + '/vm-performance', 'vm-performance'),
    ];
    menuItems.push(reportsFolder);
    menuItems.push(new MenuLink('divider', 'divider-' + this.hwType + '-reports', 'divider', 'divider-' + this.hwType + '-reports'));

    let subsystem_cluster = 'cluster';
    let clusters = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: subsystem_cluster,
    });
    for (let item of clusters) {
      let path = this.hwType + '/' + subsystem_cluster + '?ids=' + item.item_id;
      menuItems.push(new MenuFolder(item.label, path, this.hwType, subsystem_cluster, item.item_id, ProxmoxClusterFolder));
    }
    this.children = menuItems;

    return menuItems;
  }

  async getChildrenAcl() {
    let menuItems = [];

    let subsystem_cluster = 'cluster';
    let clusters = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: subsystem_cluster,
    });
    for (let item of clusters) {
      let path = this.hwType + '/' + subsystem_cluster + '?ids=' + item.item_id;
      menuItems.push(new MenuFolder(item.label, path, this.hwType, subsystem_cluster, item.item_id, ProxmoxClusterFolder));
    }
    this.children = menuItems;
    return menuItems;
  }
}

export class ProxmoxClusterFolder extends ProxmoxSubsystemFolder {
  subsystem: string = 'cluster';
  isParentId: boolean = true;

  // pages: Node Totals, VM Totals, LXC Totals, Storage Totals
  // subsystems: Node (folder_items), VM (folder_items), LXC (folder_items), Storage (folder_items)
  async getChildren() {
    let menuItems = [];

    //menuItems.push(new MenuLink('Health status', this.hwType + '/health-status?item_id=' + this.itemId, 'health-status'));

    let subsystems = ['Node', 'VM', 'LXC', 'Storage'];
    let subsystemFolders = {
      "Node": ProxmoxNodeFolder,
      "VM": ProxmoxVmFolder,
      "LXC": ProxmoxLxcFolder,
      "Storage": ProxmoxStorageFolder
    };

    for (let childSubsystem of subsystems) {
      let childSubsystemCheck = await this.objectItemsRepository.findOneBy({
        hw_type: this.hwType,
        subsystem: childSubsystem.toLowerCase(),
      });
      if (childSubsystemCheck) {
        menuItems.push(
          new MenuLink(
            childSubsystem + ' Totals',
            this.hwType + '/' + this.subsystem + '-' + childSubsystem.toLowerCase() + '-totals' + '?item_id=' + this.itemId,
            childSubsystem.toLowerCase() + '-totals',
            this.itemId,
            childSubsystem === 'Node' ? true : undefined
          )
        );
      }
    }

    menuItems.push(new MenuLink('Capacity', this.hwType + '/capacity?item_id=' + this.itemId, 'capacity', this.itemId));
    menuItems.push(new MenuLink('Topology', this.hwType + '/topology?item_id=' + this.itemId, 'topology', this.itemId));
    menuItems.push(new MenuLink('Performance View', this.hwType + '/cluster-vm-performance?item_id=' + this.itemId, 'cluster-vm-performance', this.itemId));

    for (let childSubsystem of subsystems) {
      let childSubsystemCheck = await this.objectItemsRepository.findOneBy({
        hw_type: this.hwType,
        subsystem: childSubsystem.toLowerCase(),
      });
      if (childSubsystemCheck) {
        let path = this.hwType + '/' + childSubsystem.toLowerCase() + (this.itemId !== null ? '?ids=' + this.itemId : '');
        menuItems.push(new MenuFolder(childSubsystem, path, this.hwType, childSubsystem.toLowerCase(), this.itemId, subsystemFolders[childSubsystem]));
      }
    }
    this.children = menuItems;

    return menuItems;
  }

  async getChildrenAcl() {
    let menuItems = [];

    let childSubsystem = 'VM';
    let childSubsystemItems = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: childSubsystem.toLowerCase(),
    });
    if (childSubsystemItems !== null) {
      let path = this.hwType + '/' + childSubsystem.toLowerCase() + (this.itemId !== null ? '?ids=' + this.itemId : '');
      menuItems.push(new MenuFolder(childSubsystem, path, this.hwType, childSubsystem.toLowerCase(), this.itemId, ProxmoxVmFolder));
    }
    this.children = menuItems;
    return menuItems;
  }
}

export class ProxmoxChildSubsystemFolder extends ProxmoxSubsystemFolder {
  subsystem: string;
  itemId: string;

  // pages: items
  async getChildren() {
    let menuItems = [];

    let items = await this.objectItemsRepository.find({
      relations: {
        parents: true
      }, where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        parents: {
          parent: this.itemId ? this.itemId.toString() : null
        }
      }
    });

    items.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (const item of items) {
      let path = this.hwType + '/' + this.subsystem + '?item_id=' + item.item_id;
      menuItems.push(new MenuLink(item.label, path, this.subsystem, item.item_id));
    }

    this.children = menuItems;

    return menuItems;
  }

  async getChildrenAcl() {
    let menuItems = [];

    let items = await this.objectItemsRepository.find({
      relations: {
        parents: true
      }, where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        parents: {
          parent: this.itemId ? this.itemId.toString() : null
        }
      }
    });

    items.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (const item of items) {
      let path = this.hwType + '/' + this.subsystem + '?item_id=' + item.item_id;
      menuItems.push(new MenuLink(item.label, path, this.subsystem, item.item_id));
    }

    this.children = menuItems;
    return menuItems;
  }
}

export class ProxmoxNodeFolder extends ProxmoxChildSubsystemFolder {
  subsystem: string = 'node';
}

export class ProxmoxVmFolder extends ProxmoxChildSubsystemFolder {
  subsystem: string = 'vm';
}

export class ProxmoxLxcFolder extends ProxmoxChildSubsystemFolder {
  subsystem: string = 'lxc';
}

export class ProxmoxStorageFolder extends ProxmoxChildSubsystemFolder {
  subsystem: string = 'storage';
}

export class ProxmoxMetric extends Metric {
  constructor(metric: string, type: ChartType, stacked?: boolean, order?: number) {
    super();
    this.metric = metric;
    this.type = type;
    this.stacked = stacked ? stacked : false;
    this.order = order ? order : 0;
  }
}

export class ProxmoxPage extends AbstractPage {
  hwType: string = 'proxmox';
  page: Page;
  withItemId: boolean = true;
  rootFolder: Newable<AbstractFolder> = ProxmoxRootFolder;

  objectItemsRepository = getDataSource().getRepository(ObjectItem);
  itemRelationsRepository = getDataSource().getRepository(ItemRelation);

}

export class ProxmoxTotalsPage extends ProxmoxPage {
  objectItemsRepository = getDataSource().getRepository(ObjectItem);
  itemRelationsRepository = getDataSource().getRepository(ItemRelation);
}

export class ProxmoxTopologyPage extends ProxmoxPage {
  title: string = 'Topology';

  async getPage() {
    let title = 'Topology';
    let tabs: Tab[] = [];

    const item = this.itemId
      ? await this.objectItemsRepository.findOneBy({ item_id: this.itemId })
      : undefined;
    const topologyTab = await Topology.getTopologyRequestTab(this.hwType, item?.subsystem, this.itemId);

    tabs.push(topologyTab);

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ProxmoxHeatmapPage extends ProxmoxPage {
  title: string = 'Heatmap';

  async getPage() {
    let title = 'Heatmap';

    let tabs: Tab[] = [];

    const nodeHeatmap = await new Heatmap('proxmox', 'node', true).virtHeatmapBox(this.request);
    await applyAgentHeatmapOverride(nodeHeatmap);
    tabs.push({
      title: 'Node',
      content: Object.values(nodeHeatmap),
    });

    // Node table
    let nodeTable = new Table()
      .addHeader({ value: 'Node' })
      .addHeader({ value: 'Cluster' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' })
      .addHeader({ value: 'Memory', unit: UNIT.percent, number: true, styleClass: 'heatmap' });

    let nodes = await this.objectItemsRepository.find({
      where: {
        hw_type: 'proxmox',
        subsystem: 'node'
      },
      relations: {
        heatmaps: true,
        parents: {
          _parent: true
        }
      }
    });

    // ACL filter
    nodes = await ACLCheck.filterObjectItemsWithRequest(this.request, nodes);

    const nodeAgentValues = await getAgentHeatmapValuesMap(nodes.map(n => n.item_id));

    for (const node of nodes) {
      const cluster = node.parents.find(parent => parent._parent.subsystem === 'cluster');
      const cpuOwn = node.heatmaps.find(heatmap => heatmap.metric === 'cpu_utilization_percent');
      const memOwn = node.heatmaps.find(heatmap => heatmap.metric === 'memory');
      const agent = nodeAgentValues[node.item_id];
      const cpuVal = agent?.['cpu_util'] ?? (cpuOwn ? cpuOwn.value : null);
      const memVal = agent?.['mem_util'] ?? (memOwn ? memOwn.value : null);
      nodeTable.addRow([
        { order: 0, value: node.label, url: URL.generate('proxmox', 'node', node.item_id) },
        { order: 1, value: cluster ? cluster._parent.label : 'undefined' },
        { order: 2, value: cpuVal },
        { order: 3, value: memVal },
      ]);
    }

    nodeTable.sortByIndex(2);
    nodeTable.setBoxExport("proxmox-node-heatmap");

    tabs.push({
      title: 'Node Table',
      content: [nodeTable.generateBox()],
    });

    const vmHeatmap = await new Heatmap('proxmox', 'vm', true).virtHeatmapBox(this.request);
    await applyAgentHeatmapOverride(vmHeatmap);
    tabs.push({
      title: 'VM',
      content: Object.values(vmHeatmap),
    });

    // VM table
    let vmTable = new Table()
      .addHeader({ value: 'VM' })
      .addHeader({ value: 'Cluster' })
      .addHeader({ value: 'Host' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' })
      .addHeader({ value: 'Memory', unit: UNIT.percent, number: true, styleClass: 'heatmap' });

    let vms = await this.objectItemsRepository.find({
      where: {
        hw_type: 'proxmox',
        subsystem: 'vm'
      },
      relations: {
        heatmaps: true,
        parents: {
          _parent: true
        }
      }
    });

    // ACL filter
    vms = await ACLCheck.filterObjectItemsWithRequest(this.request, vms);

    const vmAgentValues = await getAgentHeatmapValuesMap(vms.map(v => v.item_id));

    for (const vm of vms) {
      const cluster = vm.parents.find(parent => parent._parent.subsystem === 'cluster');
      const host = vm.parents.find(parent => parent._parent.subsystem === 'node');
      const cpuOwn = vm.heatmaps.find(heatmap => heatmap.metric === 'cpu_utilization_percent');
      const memOwn = vm.heatmaps.find(heatmap => heatmap.metric === 'memory');
      const agent = vmAgentValues[vm.item_id];
      const cpuVal = agent?.['cpu_util'] ?? (cpuOwn ? cpuOwn.value : null);
      const memVal = agent?.['mem_util'] ?? (memOwn ? memOwn.value : null);
      vmTable.addRow([
        { order: 0, value: vm.label, url: URL.generate('proxmox', 'vm', vm.item_id) },
        { order: 1, value: cluster ? cluster._parent.label : 'undefined' },
        { order: 2, value: host ? host._parent.label : 'undefined', url: host ? URL.generate('proxmox', 'node', host.parent) : undefined },
        { order: 3, value: cpuVal },
        { order: 4, value: memVal },
      ]);
    }

    vmTable.sortByIndex(3);
    vmTable.setBoxExport("proxmox-vm-heatmap");

    tabs.push({
      title: 'VM Table',
      content: [vmTable.generateBox()],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ProxmoxTopPage extends ProxmoxPage {
  title: string = 'VM TOP';

  async getPage() {
    const top = new Top();
    top.setSubsystem('proxmox', 'vm');
    top.setParentSubsystem('cluster');
    top.setAcl(this.request);

    const tabs = await top.genTabs();

    const customTop = CustomTop.generateRequestBox(
      this.hwType,
      'vm',
      undefined,
      ['cluster'],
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

export class ProxmoxOverviewPage extends ProxmoxPage {
  title: string = 'Overview';

  async getPage() {
    let title = 'Overview';
    let tabs: Tab[] = [];

    const overview = new Overview('proxmox');
    let nodes = await this.objectItemsRepository.findBy({ hw_type: HwTypeKey.PROXMOX, subsystem: 'node' });

    // ACL filter
    nodes = await ACLCheck.filterObjectItemsWithRequest(this.request, nodes);

    overview.addCategory('Node', nodes.map(item => {
      return {
        label: item.label,
        item_id: item.item_id
      };
    }));

    tabs.push({
      title: 'Node',
      content: [
        overview.form()
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ProxmoxLogsPage extends ProxmoxPage {
  async getPage() {
    return LogWrapper.generateOsAgentLogPage(this.hwType);
  }
}

export class ProxmoxConfigurationPage extends ProxmoxPage {
  title: string = 'Configuration';

  async getPage() {
    let title = 'Configuration';
    let tabs: Tab[] = [];

    // node
    let nodes = await this.objectItemsRepository.findBy({ hw_type: 'proxmox', subsystem: 'node' });

    const nodeTable = new ConfigurationTable(nodes.map(node => node.item_id), ['status', 'uptime', 'maxcpu', 'maxdisk', 'maxmem'], ['cluster']);
    nodeTable.setItemLabel("Node");
    nodeTable.setAcl(this.request);

    tabs.push({
      title: 'Node',
      content: [await nodeTable.generate()],
    });

    // VM
    let vms = await this.objectItemsRepository.findBy({ hw_type: 'proxmox', subsystem: 'vm' });

    const vmTable = new ConfigurationTable(vms.map(vm => vm.item_id), ['status', 'cpus', 'maxdisk', 'maxmem'], ['cluster', 'node']);
    vmTable.setItemLabel("VM");
    vmTable.setAcl(this.request);

    tabs.push({
      title: 'VM',
      content: [await vmTable.generate()],
    });

    // LXC
    let lxcs = await this.objectItemsRepository.findBy({ hw_type: 'proxmox', subsystem: 'lxc' });

    const lxcTable = new ConfigurationTable(lxcs.map(lxc => lxc.item_id), ['status', 'maxmem'], ['cluster', 'node']);
    lxcTable.setItemLabel("LXC");
    lxcTable.setAcl(this.request);

    tabs.push({
      title: 'LXC',
      content: [await lxcTable.generate()],
    });

    // VM Snapshots
    const vmSnapshotProps = (await this.itemPropertiesRepository.find({
      where: {
        property_name: 'snapshot_list',
        item_id: In(vms.map(vm => vm.item_id)),
        property_value: Not('{}'),
      },
    }));

    if (vmSnapshotProps.length > 0) {
      tabs.push({
        title: 'VM Snapshots',
        tabId: 'vm-snapshots',
        content: [
          await createProxmoxSnapshotTable(vmSnapshotProps, true, 'vm'),
        ],
      });
    }

    // LXC Snapshots
    const lxcSnapshotProps = (await this.itemPropertiesRepository.find({
      where: {
        property_name: 'snapshot_list',
        item_id: In(lxcs.map(lxc => lxc.item_id)),
        property_value: Not('{}'),
      },
    }));

    if (lxcSnapshotProps.length > 0) {
      tabs.push({
        title: 'LXC Snapshots',
        tabId: 'lxc-snapshots',
        content: [
          await createProxmoxSnapshotTable(lxcSnapshotProps, true, 'lxc'),
        ],
      });
    }

    tabs.push({
      title: 'CFG Changes',
      content: [
        ConfigurationDetection.genConfigurationChangesBox('proxmox')
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ProxmoxVmtopPage extends ProxmoxPage {
  title: string = 'VM Top';

  async getPage() {
    const top = new Top();
    top.setSubsystem('proxmox', 'vm');
    top.setParentSubsystem('cluster');
    top.setAcl(this.request);

    const tabs = await top.genTabs();

    const customTop = CustomTop.generateRequestBox(
      this.hwType,
      'vm',
      undefined,
      ['cluster'],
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

// Totals

export abstract class ProxmoxClusterTotalsPage extends ProxmoxTotalsPage {
  subsystem: string = 'cluster';
  itemId: string;
  withItemId: boolean = true;
}

export class ProxmoxClustervmtotalsPage extends ProxmoxClusterTotalsPage {
  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = "VM Totals " + (item !== null ? item.label : this.itemId);

    const items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: "vm",
        parents: {
          parent: this.itemId,
        },
      },
      relations: {
        parents: true,
      },
    });

    const itemIds = items.map(i => i.item_id);

    const parent = MetricClass.getParent(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, "vm");
    const parentOption = parent ? { label: parent.label, subsystem: parent.subsystem } : undefined;

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, "vm", itemIds);
    tabFactory.addTab(
      "CPU",
      { metric: "cpu_utilization_cores", type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: "VM", parent: parentOption, tabId: "cpu" },
    );
    tabFactory.addTab(
      "CPU %",
      { metric: "cpu_utilization_percent", type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: "VM", parent: parentOption, tabId: "cpu-percent" },
    );
    tabFactory.addSubtab(
      "Memory", "memory-percent", "Memory %",
      { metric: "mem_util_host", type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: "VM", parent: parentOption },
    );
    tabFactory.addSubtab(
      "Memory", "memory-used", "Memory Used",
      { metric: "mem", type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: "VM", parent: parentOption },
    );
    tabFactory.addSubtab(
      "Memory", "memory-free", "Memory Free",
      { metric: "memfree", type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: "VM", parent: parentOption },
    );
    tabFactory.addSubtab(
      "Memory", "memory-host", "Memory Host",
      { metric: "memhost", type: CHART_TYPE.line, stacked: false, order: 3, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: "VM", parent: parentOption },
    );
    tabFactory.addTab(
      "Data",
      [
        { metric: "diskread", type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
        { metric: "diskwrite", type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      ],
      { setAggregated: true, label: "VM", parent: parentOption, tabId: "data" },
    );
    tabFactory.addTab(
      "LAN",
      [
        { metric: "netin", type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
        { metric: "netout", type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      ],
      { setAggregated: true, label: "VM", parent: parentOption, tabId: "lan" },
    );
    tabFactory.addSubtab(
      "Pressure", "presure-cpu", "CPU",
      [
        { metric: "psi_cpu_full", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
        { metric: "psi_cpu_some", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
      ],
      { setAggregated: true, help: cpu_psi_help },
    );
    tabFactory.addSubtab(
      "Pressure", "presure-memory", "Memory",
      [
        { metric: "psi_memory_full", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
        { metric: "psi_memory_some", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
      ],
      { setAggregated: true, help: cpu_psi_help },
    );
    tabFactory.addSubtab(
      "Pressure", "presure-io", "IO",
      [
        { metric: "psi_io_full", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
        { metric: "psi_io_some", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
      ],
      { setAggregated: true, help: cpu_psi_help },
    );

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class ProxmoxClusterlxctotalsPage extends ProxmoxClusterTotalsPage {
  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'LXC Totals ' + (item !== null ? item.label : this.itemId);

    const items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'lxc',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    const itemIds = items.map(i => i.item_id);

    const parent = MetricClass.getParent(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, 'lxc');
    const parentOption = parent ? { label: parent.label, subsystem: parent.subsystem } : undefined;

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, "lxc", itemIds);
    tabFactory.addTab(
      'CPU',
      { metric: 'cpucores', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: 'LXC', parent: parentOption, tabId: 'cpu' },
    );
    tabFactory.addTab(
      'CPU %',
      { metric: 'cpu', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: 'LXC', parent: parentOption, tabId: 'cpu-percent' },
    );
    tabFactory.addTab(
      'Memory Used',
      { metric: 'mem', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: 'LXC', parent: parentOption, tabId: 'memory-used' },
    );
    tabFactory.addTab(
      'Memory Free',
      { metric: 'memfree', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: 'LXC', parent: parentOption, tabId: 'memory-free' },
    );
    tabFactory.addTab(
      'Memory %',
      { metric: 'mem_util_host', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: 'LXC', parent: parentOption, tabId: 'memory-percent' },
    );
    tabFactory.addTab(
      'Data',
      [
        { metric: 'diskread', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
        { metric: 'diskwrite', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      ],
      { setAggregated: true, label: 'LXC', parent: parentOption, tabId: 'data' },
    );
    tabFactory.addTab(
      'LAN',
      [
        { metric: 'netin', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
        { metric: 'netout', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      ],
      { setAggregated: true, label: 'LXC', parent: parentOption, tabId: 'lan' },
    );
    tabFactory.addSubtab(
      "Pressure", "presure-cpu", "CPU",
      [
        { metric: "psi_cpu_full", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
        { metric: "psi_cpu_some", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
      ],
      { setAggregated: true, help: cpu_psi_help },
    );
    tabFactory.addSubtab(
      "Pressure", "presure-memory", "Memory",
      [
        { metric: "psi_memory_full", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
        { metric: "psi_memory_some", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
      ],
      { setAggregated: true, help: cpu_psi_help },
    );
    tabFactory.addSubtab(
      "Pressure", "presure-io", "IO",
      [
        { metric: "psi_io_full", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
        { metric: "psi_io_some", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
      ],
      { setAggregated: true, help: cpu_psi_help },
    );

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class ProxmoxClusternodetotalsPage extends ProxmoxClusterTotalsPage {
  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Node Totals ' + (item !== null ? item.label : this.itemId);

    const items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'node',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    const itemIds = items.map(i => i.item_id);

    const parent = MetricClass.getParent(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, 'node');
    const parentOption = parent ? { label: parent.label, subsystem: parent.subsystem } : undefined;

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, "node", itemIds);
    tabFactory.addTab(
      'CPU',
      { metric: 'cpu_utilization_cores', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: 'Node', parent: parentOption, tabId: 'cpu' },
    );
    tabFactory.addTab(
      'CPU %',
      { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: 'Node', parent: parentOption, tabId: 'cpu-percent' },
    );
    tabFactory.addTab(
      'Memory Used',
      { metric: 'memused', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: 'Node', parent: parentOption, tabId: 'memory-used' },
    );
    tabFactory.addTab(
      'Memory Free',
      { metric: 'memfree', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: 'Node', parent: parentOption, tabId: 'memory-free' },
    );
    tabFactory.addTab(
      'Memory Shared (KSM)',
      { metric: 'memshared', type: CHART_TYPE.line, stacked: false, order: 2, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: 'Node', parent: parentOption, tabId: 'memory-shared' },
    );
    tabFactory.addTab(
      'ZFS ARC',
      { metric: 'arcsize', type: CHART_TYPE.line, stacked: false, order: 3, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: 'Node', parent: parentOption, tabId: 'arc-size' },
    );
    tabFactory.addTab(
      'Memory %',
      { metric: 'mem_util_host', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: 'Node', parent: parentOption, tabId: 'memory-percent' },
    );
    tabFactory.addTab(
      'Swap Used',
      { metric: 'swapused', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: 'Node', parent: parentOption, tabId: 'swap-used' },
    );
    tabFactory.addTab(
      'Swap Free',
      { metric: 'swapfree', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: 'Node', parent: parentOption, tabId: 'swap-free' },
    );
    tabFactory.addTab(
      'Swap %',
      { metric: 'swap_util', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: 'Node', parent: parentOption, tabId: 'swap-percent' },
    );
    tabFactory.addTab(
      'CPU IO Wait',
      { metric: 'iowait', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: 'Node', parent: parentOption, tabId: 'cpu-iowait' },
    );
    tabFactory.addTab(
      'LAN',
      [
        { metric: 'netin', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
        { metric: 'netout', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      ],
      { setAggregated: true, label: 'Node', parent: parentOption, tabId: 'lan' },
    );
    tabFactory.addTab(
      'OS Disk Used %',
      { metric: 'rootused_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: 'Node', parent: parentOption, tabId: 'os-disk-used-percent' },
    );
    tabFactory.addTab(
      'OS Disk Used',
      { metric: 'rootused', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: 'Node', parent: parentOption, tabId: 'os-disk-used' },
    );
    tabFactory.addTab(
      'OS Disk Free',
      { metric: 'rootfree', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: 'Node', parent: parentOption, tabId: 'os-disk-free' },
    );
    tabFactory.addSubtab(
      "Pressure", "presure-cpu", "CPU",
      [{ metric: "psi_cpu_some", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items }],
      { setAggregated: true, help: cpu_psi_help },
    );
    tabFactory.addSubtab(
      "Pressure", "presure-memory", "Memory",
      [
        { metric: "psi_memory_full", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
        { metric: "psi_memory_some", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
      ],
      { setAggregated: true, help: cpu_psi_help },
    );
    tabFactory.addSubtab(
      "Pressure", "presure-io", "IO",
      [
        { metric: "psi_io_full", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
        { metric: "psi_io_some", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
      ],
      { setAggregated: true, help: cpu_psi_help },
    );

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class ProxmoxClusterstoragetotalsPage extends ProxmoxClusterTotalsPage {
  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Node Totals ' + (item !== null ? item.label : this.itemId);

    const items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'storage',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    const itemIds = items.map(i => i.item_id);

    const parent = MetricClass.getParent(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, 'storage');
    const parentOption = parent ? { label: parent.label, subsystem: parent.subsystem } : undefined;

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, 'storage', itemIds);
    tabFactory.addTab(
      'Used',
      { metric: 'used', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: 'Storage', parent: parentOption, tabId: 'capacity-used' },
    );
    tabFactory.addTab(
      'Used %',
      { metric: 'used_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: 'Storage', parent: parentOption, tabId: 'capacity-used-percent' },
    );
    tabFactory.addTab(
      'Free',
      { metric: 'free', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: 'Storage', parent: parentOption, tabId: 'capacity-free' },
    );

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

// Single

export abstract class ProxmoxSingleItemPage extends ProxmoxPage {
  subsystem: string;
  itemId: string;
  parentSubsystem: string = 'cluster';
  parentId: string;
}

// Mapping: proxmox heatmap metric key → linux/windows agent heatmap metric key.
// Persisted in heatmaps.metric column; Virtualization.ts heatmap[].key for proxmox is 'memory'/'cpu_utilization_percent',
// for linux/server it's 'mem_util'/'cpu_util'.
const PROXMOX_AGENT_HEATMAP_METRIC_MAP: Record<string, string> = {
  memory: 'mem_util',
  cpu_utilization_percent: 'cpu_util',
};

/** Returns map vmItemId → { agentHeatmapMetric → freshValue } for items with agent_mapping. */
async function getAgentHeatmapValuesMap(itemIds: string[]): Promise<Record<string, Record<string, number>>> {
  if (itemIds.length === 0) return {};
  const mappings = await getDataSource().getRepository(AgentMapping).find({
    where: { item_id: In(itemIds) },
    relations: { _agent: { heatmaps: true } },
  });
  if (mappings.length === 0) return {};
  const staleThreshold = Date.now() - 24 * 60 * 60 * 1000;
  const result: Record<string, Record<string, number>> = {};
  for (const m of mappings) {
    if (!m._agent?.heatmaps) continue;
    const fresh: Record<string, number> = {};
    for (const h of m._agent.heatmaps) {
      if (h.updatedAt && h.updatedAt.getTime() < staleThreshold) continue;
      if (h.value == null) continue;
      fresh[h.metric] = h.value;
    }
    if (Object.keys(fresh).length > 0) result[m.item_id] = fresh;
  }
  return result;
}

/** Mutates the heatmap content: for items with an OS agent_mapping, replaces proxmox-side percent with agent's percent. */
async function applyAgentHeatmapOverride(content: HeatmapContent): Promise<void> {
  const box = content?.heatmapBox as HeatmapBox | undefined;
  if (!box?.metrics?.length) return;

  const itemIds: string[] = [];
  const seen = new Set<string>();
  for (const m of box.metrics) {
    for (const item of m.items || []) {
      if (item.item_id && !seen.has(item.item_id)) {
        seen.add(item.item_id);
        itemIds.push(item.item_id);
      }
    }
  }

  const agentValues = await getAgentHeatmapValuesMap(itemIds);
  if (Object.keys(agentValues).length === 0) return;

  for (const m of box.metrics) {
    const agentMetricKey = PROXMOX_AGENT_HEATMAP_METRIC_MAP[m.metric];
    if (!agentMetricKey) continue;
    for (const item of m.items || []) {
      const v = agentValues[item.item_id]?.[agentMetricKey];
      if (v != null) item.percent = v;
    }
  }
}

async function appendProxmoxAgentTabs(tabs: Tab[], itemId: string): Promise<void> {
  const agent = await getDataSource().getRepository(AgentMapping).findOne({
    where: { item_id: itemId },
    relations: { _agent: true },
  });

  if (!agent?._agent) {
    return;
  }

  const hwType = agent._agent.hw_type;

  if (hwType === 'linux') {
    tabs.push({
      title: 'Memory (Agent)',
      tabId: 'memory-agent',
      content: [{
        type: BOX_TYPE.FourGraphBox,
        metrics: buildLinuxMetrics('memoryUsed', 'memoryFree', 'memoryFSCache'),
        uuids: [agent.agent_id],
        aggregated: false,
      } as FourGraphBox],
    });
    tabs.push({
      title: 'Memory % (Agent)',
      tabId: 'memory-percent-agent',
      content: [{
        type: BOX_TYPE.FourGraphBox,
        metrics: buildLinuxMetrics('memoryUtilPercent'),
        uuids: [agent.agent_id],
        aggregated: false,
      } as FourGraphBox],
    });
    tabs.push({
      title: 'Paging (Agent)',
      tabId: 'paging-agent',
      content: [{
        type: BOX_TYPE.FourGraphBox,
        metrics: [
          new LinuxMetrics.Metric('server', 'pgs1').getGraph(CHART_TYPE.line, false, -1, Color.palette.redDark),
          new LinuxMetrics.Metric('server', 'pgs2').getGraph(CHART_TYPE.line, false, 1, Color.palette.blueDark),
        ],
        uuids: [agent.agent_id],
        aggregated: false,
      } as FourGraphBox],
    });
  } else if (hwType === 'windows') {
    tabs.push({
      title: 'Memory (Agent)',
      tabId: 'memory-agent',
      content: [{
        type: BOX_TYPE.FourGraphBox,
        metrics: new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.WINDOWS, 'server')
          .addMetric('used_bytes', CHART_TYPE.area, true, 0, Color.palette.red)
          .addMetric('avail_m_bytes', CHART_TYPE.area, true, 1, Color.palette.green)
          .getMetrics() as Metric[],
        uuids: [agent.agent_id],
        aggregated: false,
      } as FourGraphBox],
    });
    tabs.push({
      title: 'Memory % (Agent)',
      tabId: 'memory-percent-agent',
      content: [{
        type: BOX_TYPE.FourGraphBox,
        metrics: new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.WINDOWS, 'server')
          .addMetric('memory_percent', CHART_TYPE.line, false, 0, Color.palette.redDark)
          .getMetrics() as Metric[],
        uuids: [agent.agent_id],
        aggregated: false,
      } as FourGraphBox],
    });
  }
}

export class ProxmoxVmPage extends ProxmoxSingleItemPage {
  subsystem: string = 'vm';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'VM ' + (item !== null ? item.label : this.itemId);

    const metricsWrapper = await (new MetricsWrapper(['maxcpu'], [this.itemId])).getLastDailyValuesFromTable();
    const maxCpuCores = metricsWrapper[this.itemId]?.['maxcpu'];

    let tabs: Tab[] = [];
    const summary = await (new Summary(this.itemId, this.request)).gen();
    if (summary) {
      tabs.push(summary);
    }

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, 'vm', [this.itemId]);

    await tabFactory.addTabWithPredictions(
      'CPU',
      [
        { metric: 'cpu_utilization_cores', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.cpu.used },
        { metric: 'maxcpu', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.cpu.total },
      ],
      [
        { command: 'predict_cpu', frequency: '20m', interval: 'month', max: maxCpuCores, color: Color.metric.cpu.used },
        { command: 'predict_cpu', frequency: '6h', interval: 'year', max: maxCpuCores, color: Color.metric.cpu.used },
      ],
      { tabId: 'cpu', help: cpu_peak_help },
    );
    await tabFactory.addTabWithPredictions(
      'CPU %',
      { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.cpu.used },
      [
        { command: 'predict_vm', frequency: '20m', interval: 'month', max: 100, color: Color.metric.cpu.used },
        { command: 'predict_vm', frequency: '6h', interval: 'year', max: 100, color: Color.metric.cpu.used },
      ],
      { tabId: 'cpu-percent' },
    );
    tabFactory.addTab(
      'Memory',
      [
        { metric: 'mem', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.memory.used },
        { metric: 'memfree', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.memory.free },
        { metric: 'maxmem', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.memory.total },
        { metric: 'memhost', type: CHART_TYPE.line, stacked: false, order: 3, color: Color.palette.orange },
      ],
      { tabId: 'memory' },
    );
    tabFactory.addTab(
      'Memory %',
      { metric: 'mem_util_host', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.memory.used },
      { tabId: 'memory-percent' },
    );
    tabFactory.addTab(
      'Data',
      [
        { metric: 'diskread', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.data.throughput.read },
        { metric: 'diskwrite', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.data.throughput.write },
      ],
      { tabId: 'data' },
    );
    tabFactory.addTab(
      'LAN',
      [
        { metric: 'netin', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.network.throughput.read },
        { metric: 'netout', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.network.throughput.write },
      ],
      { tabId: 'lan' },
    );
    tabFactory.addSubtab(
      'Pressure', 'cpupresure', 'CPU',
      [
        { metric: 'psi_cpu_full', type: CHART_TYPE.line, stacked: false, order: 0 },
        { metric: 'psi_cpu_some', type: CHART_TYPE.line, stacked: false, order: 1 },
      ],
      { help: cpu_psi_help },
    );
    tabFactory.addSubtab(
      'Pressure', 'memorypresure', 'Memory',
      [
        { metric: 'psi_memory_full', type: CHART_TYPE.line, stacked: false, order: 0 },
        { metric: 'psi_memory_some', type: CHART_TYPE.line, stacked: false, order: 1 },
      ],
      { help: cpu_psi_help },
    );
    tabFactory.addSubtab(
      'Pressure', 'iopresure', 'IO',
      [
        { metric: 'psi_io_full', type: CHART_TYPE.line, stacked: false, order: 0 },
        { metric: 'psi_io_some', type: CHART_TYPE.line, stacked: false, order: 1 },
      ],
      { help: cpu_psi_help },
    );

    tabs.push(...tabFactory.getTabs());

    tabs.push(await ConfigurationDetection.genConfigurationDetectionTab(item.item_id));

    const vmNodes = await this.objectItemsRepository.find({
      relations: {
        parents: true
      }, where: {
        hw_type: 'proxmox',
        subsystem: 'node_vm',
        parents: {
          parent: this.itemId
        }
      }
    });

    tabs.push({
      title: 'Migration',
      content: [
        new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, 'node_vm')
          .addItems(vmNodes.map(item => item.item_id))
          .addMetric('cpu_utilization_percent', CHART_TYPE.line, false)
          .setAggregated()
          .setParent({
            label: 'Node',
            subsystem: 'node'
          })
          .setLabel('VM')
          .generateGraph()
      ],
    });

    tabs.push(
      await Topology.getTopologyRequestTab(HwTypeKey.PROXMOX, 'storage', this.itemId)
    );

    await appendProxmoxAgentTabs(tabs, this.itemId);

    // Snapshots tab
    const vmSnapshots = await this.itemPropertiesRepository.findBy({
      property_name: 'snapshot_list',
      item_id: this.itemId,
    });
    if (vmSnapshots.length > 0) {
      const snapshotTab: Tab = {
        title: 'Snapshots',
        subTabs: [],
        content: [],
      };
      snapshotTab.subTabs.push({
        title: 'Snapshots',
        content: [
          await createProxmoxSnapshotTable(vmSnapshots, false, 'vm'),
        ],
      });
      snapshotTab.subTabs.push({
        title: 'Snapshot Count',
        tabId: 'snapshot-count',
        content: [
          tabFactory.buildBox(
            { metric: 'snapshot_count', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary },
            BOX_TYPE.FourGraphBox,
          ),
        ],
      });
      tabs.push(snapshotTab);
    }

    // mapped volumes
    let mapping = await Mapping.getMappingTab(this.itemId);
    if (mapping) {
      tabs.push(mapping);
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ProxmoxNodePage extends ProxmoxSingleItemPage {
  subsystem: string = 'node';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });

    let title = 'Node ' + (item !== null ? item.label : this.itemId);

    const metricsWrapper = await (new MetricsWrapper(['maxcpu'], [this.itemId])).getLastDailyValuesFromTable();
    const maxCpuCores = metricsWrapper[this.itemId]?.['maxcpu'];

    let tabs: Tab[] = [];
    const summary = await (new Summary(this.itemId, this.request)).gen();
    if (summary) {
      tabs.push(summary);
    }

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, 'node', [this.itemId]);

    await tabFactory.addTabWithPredictions(
      'CPU',
      [
        { metric: 'cpu_utilization_cores', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.cpu.used },
        { metric: 'maxcpu', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.cpu.total },
      ],
      [
        { command: 'predict_cpu', frequency: '20m', interval: 'month', max: maxCpuCores, color: Color.metric.cpu.used },
        { command: 'predict_cpu', frequency: '6h', interval: 'year', max: maxCpuCores, color: Color.metric.cpu.used },
      ],
      { tabId: 'cpu', help: cpu_peak_help },
    );
    await tabFactory.addTabWithPredictions(
      'CPU %',
      { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.cpu.used },
      [
        { command: 'predict_cpu', frequency: '20m', interval: 'month', max: 100, color: Color.metric.cpu.used },
        { command: 'predict_cpu', frequency: '6h', interval: 'year', max: 100, color: Color.metric.cpu.used },
      ],
      { tabId: 'cpu-percent' },
    );
    tabFactory.addTab(
      'Memory',
      [
        { metric: 'memused', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.memory.used },
        { metric: 'memfree', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.memory.free },
        { metric: 'memtotal', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.memory.total },
        { metric: 'memshared', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.palette.blue },
        { metric: 'arcsize', type: CHART_TYPE.line, stacked: false, order: 3, color: Color.palette.orange },
      ],
      { tabId: 'memory' },
    );
    tabFactory.addTab(
      'Memory %',
      { metric: 'mem_util_host', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.memory.used },
      { tabId: 'memory-percent' },
    );
    tabFactory.addTab(
      'Swap',
      [
        { metric: 'swapused', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.swap.used },
        { metric: 'swaptotal', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.swap.total },
      ],
      { tabId: 'swap' },
    );
    tabFactory.addTab(
      'Swap %',
      { metric: 'swap_util', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.swap.used },
      { tabId: 'swap-percent' },
    );
    tabFactory.addTab(
      'CPU IO Wait',
      { metric: 'iowait', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary },
      { tabId: 'cpu-iowait' },
    );
    tabFactory.addTab(
      'LAN',
      [
        { metric: 'netin', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.network.throughput.read },
        { metric: 'netout', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.network.throughput.write },
      ],
      { tabId: 'lan' },
    );
    tabFactory.addTab(
      'OS Disk Used %',
      { metric: 'rootused_percent', type: CHART_TYPE.line, stacked: false, order: 3, color: Color.metric.data.capacity.used },
      { tabId: 'os-disk-used-percent' },
    );
    tabFactory.addTab(
      'OS Disk',
      [
        { metric: 'rootused', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.data.capacity.used },
        { metric: 'rootfree', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.free },
        { metric: 'roottotal', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.data.capacity.total },
      ],
      { tabId: 'os-disk' },
    );
    tabFactory.addSubtab(
      'Pressure', 'cpupresure', 'CPU',
      [{ metric: 'psi_cpu_some', type: CHART_TYPE.line, stacked: false, order: 1 }],
      { help: cpu_psi_help },
    );
    tabFactory.addSubtab(
      'Pressure', 'memorypresure', 'Memory',
      [
        { metric: 'psi_memory_full', type: CHART_TYPE.line, stacked: false, order: 0 },
        { metric: 'psi_memory_some', type: CHART_TYPE.line, stacked: false, order: 1 },
      ],
      { help: cpu_psi_help },
    );
    tabFactory.addSubtab(
      'Pressure', 'iopresure', 'IO',
      [
        { metric: 'psi_io_full', type: CHART_TYPE.line, stacked: false, order: 0 },
        { metric: 'psi_io_some', type: CHART_TYPE.line, stacked: false, order: 1 },
      ],
      { help: cpu_psi_help },
    );

    tabs.push(...tabFactory.getTabs());

    let mapping = new Mapping(this.itemId, MappingType.storage);
    if (await mapping.isExists()) {
      tabs.push({
        title: 'Volumes',
        content: [await mapping.genTable()],
      });
    }

    tabs.push(
      await Topology.getTopologyRequestTab(HwTypeKey.PROXMOX, 'node', this.itemId)
    );

    await appendProxmoxAgentTabs(tabs, this.itemId);

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ProxmoxLxcPage extends ProxmoxSingleItemPage {
  subsystem: string = 'lxc';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'LXC ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [];

    const summary = await new Summary(this.itemId, this.request).gen();
    if (summary) {
      tabs.push(summary);
    }
    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, 'lxc', [this.itemId]);

    tabFactory.addTab(
      'CPU',
      [
        { metric: 'cpucores', type: CHART_TYPE.line, stacked: false, order: 0 },
        { metric: 'maxcpu', type: CHART_TYPE.line, stacked: false, order: 0 },
      ],
      { tabId: 'cpucores' },
    );
    tabFactory.addTab(
      'CPU %',
      { metric: 'cpu', type: CHART_TYPE.line, stacked: false, order: 0 },
      { tabId: 'cpu' },
    );
    tabFactory.addTab(
      'Memory',
      [
        { metric: 'mem', type: CHART_TYPE.area, stacked: true, order: 0 },
        { metric: 'memfree', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.memory.free },
        { metric: 'maxmem', type: CHART_TYPE.line, stacked: false, order: 1 },
      ],
      { tabId: 'memory' },
    );
    tabFactory.addTab(
      'Memory %',
      { metric: 'mem_util_host', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.memory.used },
      { tabId: 'memory-percent' },
    );
    tabFactory.addTab(
      'Data',
      [
        { metric: 'diskread', type: CHART_TYPE.line, stacked: false, order: -1 },
        { metric: 'diskwrite', type: CHART_TYPE.line, stacked: false, order: 0 },
      ],
      { tabId: 'data' },
    );
    tabFactory.addTab(
      'LAN',
      [
        { metric: 'netin', type: CHART_TYPE.line, stacked: false, order: -1 },
        { metric: 'netout', type: CHART_TYPE.line, stacked: false, order: 0 },
      ],
      { tabId: 'lan' },
    );
    tabFactory.addSubtab(
      'Pressure', 'cpupresure', 'CPU',
      [
        { metric: 'psi_cpu_full', type: CHART_TYPE.line, stacked: false, order: 0 },
        { metric: 'psi_cpu_some', type: CHART_TYPE.line, stacked: false, order: 1 },
      ],
      { help: cpu_psi_help },
    );
    tabFactory.addSubtab(
      'Pressure', 'memorypresure', 'Memory',
      [
        { metric: 'psi_memory_full', type: CHART_TYPE.line, stacked: false, order: 0 },
        { metric: 'psi_memory_some', type: CHART_TYPE.line, stacked: false, order: 1 },
      ],
      { help: cpu_psi_help },
    );
    tabFactory.addSubtab(
      'Pressure', 'iopresure', 'IO',
      [
        { metric: 'psi_io_full', type: CHART_TYPE.line, stacked: false, order: 0 },
        { metric: 'psi_io_some', type: CHART_TYPE.line, stacked: false, order: 1 },
      ],
      { help: cpu_psi_help },
    );

    tabs.push(...tabFactory.getTabs());

    tabs.push(
      await Topology.getTopologyRequestTab(HwTypeKey.PROXMOX, 'lxc', this.itemId)
    );

    await appendProxmoxAgentTabs(tabs, this.itemId);

    // Snapshots tab
    const lxcSnapshots = await this.itemPropertiesRepository.findBy({
      property_name: 'snapshot_list',
      item_id: this.itemId,
    });
    if (lxcSnapshots.length > 0) {
      const snapshotTab: Tab = {
        title: 'Snapshots',
        subTabs: [],
        content: [],
      };
      snapshotTab.subTabs.push({
        title: 'Snapshots',
        content: [
          await createProxmoxSnapshotTable(lxcSnapshots, false, 'lxc'),
        ],
      });
      snapshotTab.subTabs.push({
        title: 'Snapshot Count',
        tabId: 'snapshot-count',
        content: [
          tabFactory.buildBox(
            { metric: 'snapshot_count', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary },
            BOX_TYPE.FourGraphBox,
          ),
        ],
      });
      tabs.push(snapshotTab);
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ProxmoxStoragePage extends ProxmoxSingleItemPage {
  subsystem: string = 'storage';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Storage ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [];
    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, 'storage', [this.itemId]);

    tabFactory.addTab(
      'Capacity',
      [
        { metric: 'used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.data.capacity.used },
        { metric: 'free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.free },
        { metric: 'total', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.data.capacity.total },
      ],
      { tabId: 'capacity' },
    );
    await tabFactory.addTabWithPredictions(
      'Capacity %',
      { metric: 'used_percent', type: CHART_TYPE.line, stacked: false, order: 3, color: Color.metric.data.capacity.used },
      [
        { command: 'predict_capacity', frequency: '1d', interval: 'year', max: 100, color: Color.metric.data.capacity.used },
      ],
      { tabId: 'capacity-percent' },
    );

    tabs.push(...tabFactory.getTabs());

    tabs.push(
      await Topology.getTopologyRequestTab(HwTypeKey.PROXMOX, 'storage', this.itemId)
    );

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ProxmoxHealthstatusPage extends ProxmoxPage {
  title: string = 'Health Status';
  withItemId: boolean = true;

  async getPage() {
    let title = 'Health Status';
    let tabs = [];

    if (this.itemId) {
      // cluster
      const hs = new HealthStatus().setAcl(this.request);
      let healthStatus = hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId]));
      tabs.push({
        title: 'Health Status',
        content: [await healthStatus],
      });
    } else {
      // global
      let healthStatus = new HealthStatus().getHsTableBoxByParameters("cluster", "virtualization", "Cluster", "proxmox");
      tabs.push({
        title: 'Health Status',
        content: [await healthStatus],
      });
    }


    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ProxmoxCapacityPage extends ProxmoxPage {
  withItemId: boolean = true;

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      item_id: this.itemId,
    });

    let title = 'Datastore ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [];

    let datastores = await this.objectItemsRepository.find({
      where: {
        hw_type: 'proxmox',
        subsystem: 'storage',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    tabs.push({
      title: 'Storage',
      content:
        await new CapacityTableBuilder("proxmox-storage", "storage", this.request)
          .setItemLabel("Storage")
          .addItems(datastores.map(i => i.item_id))
          .addDefaultMetrics()
          .addUrl()
          .setUrlParentSubsystem('node')
          .addPrediction(true)
          .addGrowth()
          .addUsed()
          .generateContentWithPredictions(),
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ProxmoxGlobalcapacityPage extends ProxmoxPage {

  async getPage() {
    let datastores = await this.objectItemsRepository.findBy({
      hw_type: 'proxmox',
      subsystem: 'storage'
    });

    let tabs: Tab[] = [];

    tabs.push({
      title: 'Datastore',
      content:
        await new CapacityTableBuilder("proxmox-storage", "storage", this.request)
          .setItemLabel("Datastore")
          .addItems(datastores.map(i => i.item_id))
          .addDefaultMetrics()
          .addUrl()
          .setUrlParentSubsystem('node')
          .addPrediction(true)
          .addGrowth()
          .addUsed()
          .generateContentWithPredictions(),
    });
    this.page = new Page("Capacity", tabs);
    return this.page;
  }
}
export class ProxmoxAdvisorPage extends ProxmoxPage {
  advisor = new Advisor(this.hwType);

  async getPage() {
    return this.advisor.getPage('vm');
  }

  async getTab(tabName: string): Promise<Tab> {
    return await this.advisor.getTab(tabName, this.request, this.objectItemsRepository);
  }
}

const PROXMOX_PERFORMANCE_SERVER_TAB = 'Server';
const PROXMOX_PERFORMANCE_VM_TAB = 'VM';

export class ProxmoxVmperformancePage extends ProxmoxPage {
  title: string = 'Performance View';
  withItemId: boolean = false;

  protected async getVmIds(): Promise<string[]> {
    const vms = await this.objectItemsRepository.findBy({
      hw_type: HwTypeKey.PROXMOX,
      subsystem: 'vm',
    });
    return vms.map(vm => vm.item_id);
  }

  protected async getServerIds(): Promise<string[]> {
    const nodes = await this.objectItemsRepository.findBy({
      hw_type: HwTypeKey.PROXMOX,
      subsystem: 'node',
    });
    return nodes.map(node => node.item_id);
  }

  async buildBoxIngredients(tab?: string): Promise<{ itemIds: string[]; properties: GraphTableProperty[]; filterProperties: string[]; builder: GraphBuilder; }> {
    return tab === PROXMOX_PERFORMANCE_SERVER_TAB ? this.buildServerIngredients() : this.buildVmIngredients();
  }

  protected async buildServerIngredients(): Promise<{ itemIds: string[]; properties: GraphTableProperty[]; filterProperties: string[]; builder: GraphBuilder; }> {
    const nodeIds = await this.getServerIds();
    const clusterProperty = await GraphBuilder.addParentAsProperty('Cluster', nodeIds, 'cluster');

    const filterProperties = ['Cluster'];
    const properties = [clusterProperty];

    const builder = new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, 'node')
      .addMetric('cpu_utilization_percent', CHART_TYPE.line, false, 0, Color.metric.cpu.used)
      .addMetric('cpu_utilization_cores', CHART_TYPE.line, false, 1, Color.metric.cpu.total)
      .addMetric('mem_util_host', CHART_TYPE.line, false, 0, Color.metric.memory.used)
      .addItems(nodeIds)
      .setAggregated()
      .setItemLabel('Servers')
      .setTab(PROXMOX_PERFORMANCE_SERVER_TAB)
      .addProperty(clusterProperty)
      .setFilterProperties(filterProperties)
      .addUrl();

    return { itemIds: nodeIds, properties, filterProperties, builder };
  }

  protected async buildVmIngredients(): Promise<{ itemIds: string[]; properties: GraphTableProperty[]; filterProperties: string[]; builder: GraphBuilder; }> {
    const vmIds = await this.getVmIds();
    const clusterProperty = await GraphBuilder.addParentAsProperty('Cluster', vmIds, 'cluster');
    const nodeProperty = await GraphBuilder.addParentAsProperty('Node', vmIds, 'node');

    const filterProperties = ['Cluster', 'Node'];
    const properties = [clusterProperty, nodeProperty];

    const builder = new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, 'vm')
      .addMetric('cpu_utilization_percent', CHART_TYPE.line, false, 0, Color.metric.cpu.used)
      .addMetric('cpu_utilization_cores', CHART_TYPE.line, false, 1, Color.metric.cpu.total)
      .addMetric('mem_util', CHART_TYPE.line, false, 0, Color.metric.memory.used)
      .addItems(vmIds)
      .setAggregated()
      .setItemLabel('VMs')
      .setTab(PROXMOX_PERFORMANCE_VM_TAB)
      .addProperty(clusterProperty)
      .addProperty(nodeProperty)
      .setFilterProperties(filterProperties)
      .addUrl();

    return { itemIds: vmIds, properties, filterProperties, builder };
  }

  async getPage() {
    const server = await this.buildServerIngredients();
    const vm = await this.buildVmIngredients();

    const tabs: Tab[] = [
      { title: PROXMOX_PERFORMANCE_SERVER_TAB, content: [await server.builder.generatePerformanceBox()] },
      { title: PROXMOX_PERFORMANCE_VM_TAB, content: [await vm.builder.generatePerformanceBox()] },
    ];
    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export class ProxmoxClustervmperformancePage extends ProxmoxVmperformancePage {
  title: string = 'Performance View';
  withItemId: boolean = true;

  protected async getServerIds(): Promise<string[]> {
    const nodes = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.PROXMOX,
        subsystem: 'node',
        parents: {
          parent: this.itemId,
        },
      },
      relations: {
        parents: true,
      },
    });
    return nodes.map(node => node.item_id);
  }

  protected async getVmIds(): Promise<string[]> {
    const vms = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.PROXMOX,
        subsystem: 'vm',
        parents: {
          parent: this.itemId,
        },
      },
      relations: {
        parents: true,
      },
    });
    return vms.map(vm => vm.item_id);
  }

  protected async buildVmIngredients(): Promise<{ itemIds: string[]; properties: GraphTableProperty[]; filterProperties: string[]; builder: GraphBuilder; }> {
    const vmIds = await this.getVmIds();
    const nodeProperty = await GraphBuilder.addParentAsProperty('Node', vmIds, 'node');

    const filterProperties = ['Node'];
    const properties = [nodeProperty];

    const builder = new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.PROXMOX, 'vm')
      .addMetric('cpu_utilization_percent', CHART_TYPE.line, false, 0, Color.metric.cpu.used)
      .addMetric('cpu_utilization_cores', CHART_TYPE.line, false, 1, Color.metric.cpu.total)
      .addMetric('mem_util', CHART_TYPE.line, false, 0, Color.metric.memory.used)
      .addItems(vmIds)
      .setAggregated()
      .setItemLabel('VMs')
      .setTab(PROXMOX_PERFORMANCE_VM_TAB)
      .addProperty(nodeProperty)
      .setFilterProperties(filterProperties);

    return { itemIds: vmIds, properties, filterProperties, builder };
  }

  async getPage() {
    const server = await this.buildServerIngredients();
    const vm = await this.buildVmIngredients();

    const tabs: Tab[] = [
      { title: PROXMOX_PERFORMANCE_SERVER_TAB, content: [await server.builder.generatePerformanceBox()] },
      { title: PROXMOX_PERFORMANCE_VM_TAB, content: [await vm.builder.generatePerformanceBox()] },
    ];
    this.page = new Page(this.title, tabs);
    return this.page;
  }
}
