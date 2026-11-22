import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE, TABLE_STYLE_CLASS, TEXT_STYLE_CLASS, UNIT_PREFIX, } from '@const/pageResponse.constants';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { MenuClassFolder, MenuFolder, MenuItem, MenuLink, Newable } from '@dto/menuResponse.dto';
import { GraphTableProperty, HtmlTextBox, Page, Tab, TextBox, TopologyRequestBox } from '@dto/pageResponse.dto';
import { Color } from '@const/color.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants'; import { MetricsWrapper as MetricClass, MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { In } from 'typeorm';
import { Heatmap } from './Heatmap';
import { Overview } from './Overview';
import { Table } from './Table';
import { Top } from './Top';
import { URL } from './URL';
import { HealthStatus } from './HealthStatus';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { ConfigurationTable } from './ConfigurationTable';
import { Prediction } from '@xormon/service/metrics/Prediction';
import { AbstractFolder, AbstractPage } from './AbstractMenu';
import { GraphBuilder } from './GraphBuilder';
import { CapacityTableBuilder } from './CapacityTableBuilder';
import { ConfigurationDetection } from '@xormon/service/configuration/ConfigurationDetection';
import { License } from '@xormon/config/License';
import { Topology } from './Topology';
import { Summary } from './Summary';
import { CustomTop } from './CustomTop';
import { LogWrapper } from './LogWrapper';
import { Advisor, errorNoAvailablePerfData } from './Advisor';
import { StatusType } from "@entity/healthStatus.entity";
import { STATUS } from '@const/healthStatus.constants';
import { EventWrapper } from './EventWrapper';
import { ItemProperty } from '@entity/itemProperty.entity';
import { HostcfgRelation } from '@entity/hostcfgRelation.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { getDataSource } from '@xormon/config/dataSource';
import { ITableColumn } from './Table';
import { TabFactory } from './TabFactory';

// A generated capacity box keeps no item ids -- the item cell's own link is the
// only place one survives, so both helpers below read it back from there
const capacityRowItemId = (row: any[]): string | undefined => {
  const url: string | undefined = row?.find((cell: any) => cell?.order === 1)?.url;
  const match = url?.match(/item_id=([^&#]+)/);
  return match ? decodeURIComponent(match[1]) : undefined;
};

const capacityBoxesOf = (content: any[]): any[] =>
  content.filter((box: any) => box?.type === BOX_TYPE.CapacityTableBox);

// addCustomHeader can only produce a plain value, so a custom column never gets a
// link. Attach one afterwards: this only sets url on a cell the builder already
// made, leaving the header and every cell position untouched -- the front end
// addresses columns by header.order (TableCapacityPart), so anything that adds or
// reorders header entries has to come from the builder itself.
const linkCustomColumn = <T>(content: T[], headerLabel: string, urls: { [item_id: string]: string; }): T[] => {
  for (const box of capacityBoxesOf(content as any[])) {
    const column = box.header?.find((header: any) => header.value === headerLabel);
    if (!column) {
      continue;
    }
    for (const row of box.rows ?? []) {
      const itemId = capacityRowItemId(row);
      const url = itemId ? urls[itemId] : undefined;
      // address the cell the way the front end does, by the header's order
      const cell = row[column.order];
      if (url && cell) {
        cell.url = url;
      }
    }
  }
  return content;
};

// A Nutanix cluster is a root item -- it has no parent, so CapacityTableBuilder,
// which fills its leading Device column from the item's parents, leaves that
// column blank on every row. The monitored system the cluster was collected from
// is what the Device header means, and hostcfg_relations knows it, so fill it in
// here rather than teaching the shared builder about hostcfgs.
const fillDeviceColumnWithHostcfg = async <T>(content: T[]): Promise<T[]> => {
  const boxes = capacityBoxesOf(content as any[]);
  if (boxes.length === 0) {
    return content;
  }

  const itemIds = [...new Set(boxes.flatMap(box => (box.rows ?? []).map(capacityRowItemId).filter(Boolean)))] as string[];
  if (itemIds.length === 0) {
    return content;
  }

  const relations = await getDataSource().getRepository(HostcfgRelation).find({
    where: {
      item_id: In(itemIds),
    }, relations: {
      _hostcfg: true,
    },
  });

  const hostcfgLabels: { [item_id: string]: string; } = {};
  for (const relation of relations) {
    if (relation._hostcfg) {
      hostcfgLabels[relation.item_id] = relation._hostcfg.label;
    }
  }

  for (const box of boxes) {
    (box.rows ?? []).forEach((row: any[], index: number) => {
      const itemId = capacityRowItemId(row);
      const label = itemId ? hostcfgLabels[itemId] : undefined;
      const deviceCell = row?.find((cell: any) => cell?.order === 0);
      if (!label || !deviceCell) {
        return;
      }
      deviceCell.value = label;
      // keep the CSV/XLSX export in step with what the table shows
      if (box.export?.body?.values?.[index]) {
        box.export.body.values[index][0] = label;
      }
    });
  }

  return content;
};

const createNutanixSnapshotTable = async (properties: ItemProperty[], showVM: boolean = false, vms?: ObjectItem[]): Promise<any> => {
  try {
    let snapshotTable = new Table();

    if (showVM) {
      snapshotTable.addHeader({ value: 'VM' });
      snapshotTable.addHeader({ value: 'Cluster' });
    }

    snapshotTable
      .addHeader({ value: 'Snapshot' })
      .addHeader({ value: 'Created', unit: UNIT.timestamp, number: true })
      .addHeader({ value: 'Expiration', unit: UNIT.timestamp, number: true })
      .addHeader({ value: 'Status' })
      .addHeader({ value: 'Type' })
      .addHeader({ value: 'Size', unit: UNIT.bytes, decimal: 1, prefix: UNIT_PREFIX.gibi, number: true })
      .addHeader({ value: 'Disks', number: true })
      .addHeader({ value: 'ID' });

    let mappedVMs: { [item_id: string]: ObjectItem; } = {};
    if (showVM) {
      vms = vms ? vms : await getDataSource().getRepository(ObjectItem).find({
        where: {
          hw_type: HwTypeKey.NUTANIX,
          subsystem: 'vm',
        }, relations: {
          parents: {
            _parent: true,
          },
        },
      });

      for (const vm of vms) {
        mappedVMs[vm.item_id] = vm;
      }
    }

    for (const property of properties) {
      let snapshots: { [id: string]: { name: string; createTime: string; expirationTime: string; status: string; type: string; id: string; diskCount: number; sizeBytes: number; }; } = JSON.parse(property.property_value);
      for (const id in snapshots) {
        const snapshot = snapshots[id];
        let row: ITableColumn[] = [];
        let iNext = 0;
        if (showVM) {
          if (mappedVMs[property.item_id]) {
            const cluster = mappedVMs[property.item_id].parents.find(p => p?._parent?.subsystem === 'cluster')?._parent;
            row.push({
              order: 0,
              value: mappedVMs[property.item_id].label,
              url: URL.generate('nutanix', 'vm', property.item_id),
            });
            row.push({
              order: 1,
              value: cluster ? cluster.label : '',
              url: cluster ? URL.generate('nutanix', 'cluster', cluster.item_id) : undefined,
            });
          } else {
            row.push({ order: 0, value: 'Unknown (' + property.item_id + ')' });
            row.push({ order: 1, value: '' });
          }
          iNext = 2;
        }

        const createTimestamp = snapshot.createTime ? new Date(snapshot.createTime).getTime() / 1000 : '';
        const expirationTimestamp = snapshot.expirationTime ? new Date(snapshot.expirationTime).getTime() / 1000 : '';

        row.push(
          { order: iNext, value: snapshot.name },
          { order: iNext + 1, value: createTimestamp },
          { order: iNext + 2, value: expirationTimestamp },
          { order: iNext + 3, value: snapshot.status },
          { order: iNext + 4, value: snapshot.type },
          { order: iNext + 5, value: snapshot.sizeBytes || 0 },
          { order: iNext + 6, value: snapshot.diskCount },
          { order: iNext + 7, value: snapshot.id },
        );

        snapshotTable.addRow(row);
      }
    }

    snapshotTable.sortByIndex(showVM ? 3 : 1);
    if (showVM) {
      snapshotTable.sortByIndex(0, undefined, true);
    }

    return snapshotTable.generateBox();
  } catch (e) {
    console.error('[NutanixConfigurationPage] [SnapshotTable]:', e);
    return null;
  }
};

const cpu_peak_help = {
  url: "https://xormon.com/max_vrs_average.php",
  text: "How it works?",
};

// menu folders
export class NutanixFolder extends AbstractFolder {
  hwType: string = 'nutanix';
}

export class NutanixSubsystemFolder extends NutanixFolder {
  subsystem: string;
  itemId: string;

  constructor(itemId?: string) {
    super();
    if (itemId !== null) {
      this.itemId = itemId;
    }
  }
}

export class NutanixRootFolder extends NutanixFolder {
  // pages: Heatmap, Configuration
  // subsystems: cluster (folders)
  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
    menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration', 'configuration'));
    menuItems.push(new MenuLink('Capacity', this.hwType + '/global-capacity', 'global-capacity'));
    menuItems.push(new MenuLink('Health Status', this.hwType + '/health-status', 'health-status'));
    menuItems.push(new MenuLink('Advisor', this.hwType + '/advisor', 'advisor'));
    menuItems.push(new MenuLink('Topology', this.hwType + '/topology', 'topology'));

    if (await LogWrapper.checkOsAgentLogPage(this.hwType)) {
      menuItems.push(new MenuLink(LogWrapper.LOG_PAGE_TITLE, this.hwType + '/logs', 'logs'));
    }

    const reportsFolder = new MenuClassFolder('Reports', 'reports', true, this.hwType + '-reports');

    reportsFolder.children = [
      new MenuLink('Overview', this.hwType + '/overview', 'overview'),
      new MenuLink('Performance View', this.hwType + '/vm-performance', 'vm-performance'),
      new MenuLink('VM TOP', this.hwType + '/top', 'top'),
    ];
    menuItems.push(reportsFolder);

    menuItems.push(new MenuLink('divider', 'divider-' + this.hwType + '-reports', 'divider', 'divider-' + this.hwType + '-reports'));
    let subsystem_cluster = 'cluster';
    let clusters = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: subsystem_cluster,
    });
    clusters.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    for (let item of clusters) {
      let path = this.hwType + '/' + subsystem_cluster + '?ids=' + item.item_id;
      menuItems.push(new MenuFolder(item.label, path, this.hwType, subsystem_cluster, item.item_id, NutanixClusterFolder));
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
      menuItems.push(new MenuFolder(item.label, path, this.hwType, subsystem_cluster, item.item_id, NutanixClusterFolder));
    }
    this.children = menuItems;
    return menuItems;
  }
}

export class NutanixClusterFolder extends NutanixSubsystemFolder {
  subsystem: string = 'cluster';

  // pages: Node Totals, VM Totals, LXC Totals, Storage Totals
  // subsystems: Node (folder_items), VM (folder_items), LXC (folder_items), Storage (folder_items)
  async getChildren() {
    let menuItems = [];

    let subsystems = ['Host', 'VM'];
    let subsystemClasses = {
      "Host": NutanixHostFolder,
      "VM": NutanixVmFolder
    };

    menuItems.push(new MenuLink('Health Status', this.hwType + '/health-status?item_id=' + this.itemId, 'health-status', this.itemId));
    menuItems.push(new MenuLink('Capacity', this.hwType + '/capacity?item_id=' + this.itemId, 'capacity', this.itemId));
    menuItems.push(new MenuLink('Performance View', this.hwType + '/cluster-vm-performance?item_id=' + this.itemId, 'cluster-vm-performance', this.itemId));

    for (let childSubsystem of subsystems) {
      menuItems.push(
        new MenuLink(
          childSubsystem + ' Totals',
          this.hwType + '/' + this.subsystem + '-' + childSubsystem.toLowerCase() + '-totals' + '?item_id=' + this.itemId,
          childSubsystem.toLowerCase() + '-totals',
          this.itemId,
          childSubsystem === 'Host' ? true : undefined
        )
      );
    }
    menuItems.push(
      new MenuLink(
        'Storage Totals',
        this.hwType + '/' + this.subsystem + '-storage-totals' + '?item_id=' + this.itemId,
        'storage-totals',
        this.itemId
      )
    );

    for (let childSubsystem of subsystems) {
      let childSubsystemItems = await this.objectItemsRepository.findBy({
        hw_type: this.hwType,
        subsystem: childSubsystem,
      });
      if (childSubsystemItems !== null) {
        let path = this.hwType + '/' + childSubsystem.toLowerCase() + (this.itemId !== null ? '?ids=' + this.itemId : '');
        menuItems.push(new MenuFolder(childSubsystem, path, this.hwType, childSubsystem.toLowerCase(), this.itemId, subsystemClasses[childSubsystem]));
      }
    }
    menuItems.push(new MenuFolder(
      'Storage',
      this.hwType + '/storage?ids=' + this.itemId,
      this.hwType,
      'storage',
      this.itemId,
      NutanixStorageFolder
    ));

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
      menuItems.push(new MenuFolder(childSubsystem, path, this.hwType, childSubsystem.toLowerCase(), this.itemId, NutanixVmFolder));
    }
    this.children = menuItems;
    return menuItems;
  }
}

export class NutanixChildSubsystemFolder extends NutanixSubsystemFolder {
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

export class NutanixHostFolder extends NutanixChildSubsystemFolder {
  subsystem: string = 'host';
}

export class NutanixVmFolder extends NutanixChildSubsystemFolder {
  subsystem: string = 'vm';
}

export class NutanixStoragepoolFolder extends NutanixChildSubsystemFolder {
  subsystem: string = 'storage_pool';
}

export class NutanixStoragecontainerFolder extends NutanixChildSubsystemFolder {
  subsystem: string = 'storage_container';
}

export class NutanixVirtualdiskFolder extends NutanixChildSubsystemFolder {
  subsystem: string = 'vdisk';
}

export class NutanixPhysicaldiskFolder extends NutanixChildSubsystemFolder {
  subsystem: string = 'disk';
}

export class NutanixVolumegroupFolder extends NutanixChildSubsystemFolder {
  subsystem: string = 'volume_group';
}

export class NutanixStorageFolder extends NutanixSubsystemFolder {
  subsystem: string = 'storage';
  itemId: string;

  async getChildren() {
    let menuItems: MenuItem[] = [];

    menuItems.push(new MenuFolder(
      'Storage pools',
      this.hwType + '/storage-pool?ids=' + this.itemId,
      this.hwType,
      'storage-pool',
      this.itemId,
      NutanixStoragepoolFolder
    ));
    menuItems.push(new MenuFolder(
      'Storage containers',
      this.hwType + '/storage-container?ids=' + this.itemId,
      this.hwType,
      'storage-container',
      this.itemId,
      NutanixStoragecontainerFolder
    ));
    menuItems.push(new MenuFolder(
      'Virtual disks',
      this.hwType + '/virtual-disk?ids=' + this.itemId,
      this.hwType,
      'virtual-disk',
      this.itemId,
      NutanixVirtualdiskFolder
    ));
    menuItems.push(new MenuFolder(
      'Physical disks',
      this.hwType + '/physical-disk?ids=' + this.itemId,
      this.hwType,
      'physical-disk',
      this.itemId,
      NutanixPhysicaldiskFolder
    ));
    menuItems.push(new MenuFolder(
      'Volume groups',
      this.hwType + '/volume-group?ids=' + this.itemId,
      this.hwType,
      'volume-group',
      this.itemId,
      NutanixVolumegroupFolder
    ));

    return menuItems;
  }
}

// pages
export class NutanixPage extends AbstractPage {
  hwType: string = 'nutanix';
  rootFolder: Newable<AbstractFolder> = NutanixRootFolder;
  withItemId: boolean = true;
}

export class NutanixTotalsPage extends NutanixPage {
  withItemId: boolean = true;
}

export class NutanixHeatmapPage extends NutanixPage {
  title: string = 'Heatmap';

  async getPage() {
    let title = 'Heatmap';

    let tabs: Tab[] = [];

    tabs.push({
      title: 'VM',
      content:
        Object.values(await new Heatmap('nutanix', 'vm', true)
          .virtHeatmapBox(this.request))
      ,
    });

    // VM table
    let vmTable = new Table()
      .addHeader({ value: 'VM' })
      .addHeader({ value: 'Cluster' })
      .addHeader({ value: 'Host' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true })
      .addHeader({ value: 'Memory', unit: UNIT.percent, number: true });

    let vms = await this.objectItemsRepository.find({
      where: {
        hw_type: 'nutanix',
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

    for (const vm of vms) {
      const cluster = vm.parents.find(parent => parent._parent.subsystem === 'cluster');
      const host = vm.parents.find(parent => parent._parent.subsystem === 'host');
      const cpu = vm.heatmaps.find(heatmap => heatmap.metric === 'cpu_utilization_percent');
      const memory = vm.heatmaps.find(heatmap => heatmap.metric === 'memory_usage_percent');
      vmTable.addRow([
        { order: 0, value: vm.label, url: URL.generate('nutanix', 'vm', vm.item_id) },
        { order: 1, value: cluster ? cluster._parent.label : 'undefined' },
        { order: 2, value: host ? host._parent.label : 'undefined', url: host ? URL.generate('nutanix', 'host', host.parent) : undefined },
        { order: 3, value: cpu ? cpu.value : null },
        { order: 4, value: memory ? memory.value : null },
      ]);
    }

    vmTable.sortByIndex(3);
    vmTable.setBoxExport("nutanix-vm-heatmap");

    tabs.push({
      title: 'VM table',
      content: [vmTable.generateBox()],
    });

    tabs.push({
      title: 'Host',
      content:
        Object.values(await new Heatmap('nutanix', 'host', true)
          .virtHeatmapBox(this.request))
      ,
    });

    // Host table
    let hostTable = new Table()
      .addHeader({ value: 'Host' })
      .addHeader({ value: 'Cluster' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true })
      .addHeader({ value: 'Memory', unit: UNIT.percent, number: true });

    let hosts = await this.objectItemsRepository.find({
      where: {
        hw_type: 'nutanix',
        subsystem: 'host'
      },
      relations: {
        heatmaps: true,
        parents: {
          _parent: true
        }
      }
    });

    // ACL filter
    hosts = await ACLCheck.filterObjectItemsWithRequest(this.request, hosts);

    for (const host of hosts) {
      const cluster = host.parents.find(parent => parent._parent.subsystem === 'cluster');
      const cpu = host.heatmaps.find(heatmap => heatmap.metric === 'cpu_utilization_percent');
      const memory = host.heatmaps.find(heatmap => heatmap.metric === 'memory_usage');
      hostTable.addRow([
        { order: 0, value: host.label, url: URL.generate('nutanix', 'host', host.item_id) },
        { order: 1, value: cluster ? cluster._parent.label : 'undefined' },
        { order: 2, value: cpu ? cpu.value : null },
        { order: 3, value: memory ? memory.value : null },
      ]);
    }

    hostTable.sortByIndex(2);
    hostTable.setBoxExport("nutanix-host-heatmap");

    tabs.push({
      title: 'Host table',
      content: [hostTable.generateBox()],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class NutanixTopPage extends NutanixPage {
  title: string = 'VM TOP';

  async getPage() {
    const top = new Top();
    top.setSubsystem('nutanix', 'vm');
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

export class NutanixConfigurationPage extends NutanixPage {
  title: string = 'Configuration';

  async getPage() {
    let title = 'Configuration';
    let tabs: Tab[] = [];

    // Host
    let hostTable = new Table()
      .addHeader({ value: 'Host', property: 'name', url: '{{this}}' })
      .addHeader({ value: 'IP Address', property: 'ip_address' })
      .addHeader({ value: 'Memory', number: true, unit: UNIT.bytes, property: 'memory', prefix: UNIT_PREFIX.giga, multiplier: 1024 })
      .addHeader({ value: 'CPU', number: true, unit: UNIT.cpu, property: 'cpu_count' })
      .addHeader({ value: 'Socket', number: true, property: 'socket_count' })
      .addHeader({ value: 'CPU model', property: 'cpu_model' })
      .addHeader({ value: 'Version', property: 'version' });
    let hosts = await this.objectItemsRepository.findBy({ hw_type: 'nutanix', subsystem: 'host' });

    // ACL filter
    hosts = await ACLCheck.filterObjectItemsWithRequest(this.request, hosts);

    await hostTable.addPropertiesItems(hosts.map(item => item.item_id));

    tabs.push({
      title: 'Host',
      content: [hostTable.generateBox()],
    });

    // Network Interfaces (v4 deployments only -- older APIs report no host NICs)
    let hostNics = await this.objectItemsRepository.find({ select: ['item_id'], where: { hw_type: 'nutanix', subsystem: 'host_nic' } });

    if (hostNics.length > 0) {
      const hostNicConfigurationTable = new ConfigurationTable(hostNics.map(item => item.item_id), ['mac_address', 'interface_status', 'link_speed', 'link_capacity', 'mtu', 'ip_address'], ['cluster', 'host']);
      hostNicConfigurationTable.setAcl(this.request);
      hostNicConfigurationTable.setItemLabel("Interface");
      // AHV uplinks are bridge slaves, so the API omits ipv4Addresses for them
      // and the column would render blank -- drop columns no row fills in
      hostNicConfigurationTable.setFilterEmpty();

      tabs.push({
        title: 'Network Interface',
        content: [await hostNicConfigurationTable.generate()],
      });
    }

    // VM
    let vms = await this.objectItemsRepository.findBy({ hw_type: 'nutanix', subsystem: 'vm' });

    const vmConfigurationTable = new ConfigurationTable(vms.map(vm => vm.item_id), ['cpu_count', 'memory', 'ip_address', 'os'], ['cluster', 'host']);
    vmConfigurationTable.setAcl(this.request);
    vmConfigurationTable.setItemLabel("VM");

    tabs.push({
      title: 'VM',
      content: [
        await vmConfigurationTable.generate()
      ],
    });

    // VM Network Interfaces (v4 deployments only)
    let vmNics = await this.objectItemsRepository.find({ select: ['item_id'], where: { hw_type: 'nutanix', subsystem: 'vm_nic' } });

    if (vmNics.length > 0) {
      const vmNicConfigurationTable = new ConfigurationTable(vmNics.map(item => item.item_id), ['mac_address', 'ip_address', 'connected', 'nic_type', 'vlan_mode'], ['cluster', 'host', 'vm']);
      vmNicConfigurationTable.setAcl(this.request);
      vmNicConfigurationTable.setItemLabel("Interface");
      vmNicConfigurationTable.setFilterEmpty();

      tabs.push({
        title: 'VM Network Interface',
        content: [await vmNicConfigurationTable.generate()],
      });
    }

    // Physical Disk
    let disks = await this.objectItemsRepository.findBy({ hw_type: 'nutanix', subsystem: 'disk' });

    const diskConfigurationTable = new ConfigurationTable(disks.map(item => item.item_id), ['type', 'physical_size'], ['cluster', 'host']);
    diskConfigurationTable.setAcl(this.request);
    diskConfigurationTable.setItemLabel("Disk");

    tabs.push({
      title: 'Physical Disk',
      content: [await diskConfigurationTable.generate()],
    });

    // Virtual Disk
    let vdisks = await this.objectItemsRepository.findBy({ hw_type: 'nutanix', subsystem: 'vdisk' });

    const vdiskConfigurationTable = new ConfigurationTable(vdisks.map(item => item.item_id), ['capacity'], ['cluster', 'storage_container', 'vm']);
    vdiskConfigurationTable.setAcl(this.request);
    vdiskConfigurationTable.setItemLabel("Disk");

    tabs.push({
      title: 'Virtual Disk',
      content: [await vdiskConfigurationTable.generate()],
    });

    // Storage containers
    let storageContainers = await this.objectItemsRepository.findBy({ hw_type: 'nutanix', subsystem: 'storage_container' });

    const storageContainerConfigurationTable = new ConfigurationTable(storageContainers.map(item => item.item_id), ['capacity_size', 'capacity_used', 'capacity_free', 'compression_enabled', 'is_nutanix_managed'], ['cluster']);
    storageContainerConfigurationTable.setAcl(this.request);
    storageContainerConfigurationTable.setItemLabel("Storage Container");

    tabs.push({
      title: 'Storage Container',
      content: [await storageContainerConfigurationTable.generate()],
    });

    // Storage pools
    let storagePools = await this.objectItemsRepository.findBy({ hw_type: 'nutanix', subsystem: 'storage_pool' });

    const storagePoolsConfigurationTable = new ConfigurationTable(storagePools.map(item => item.item_id), ['capacity_size', 'capacity_used', 'capacity_free'], ['cluster']);
    storagePoolsConfigurationTable.setAcl(this.request);
    storagePoolsConfigurationTable.setItemLabel("Storage Pool");

    tabs.push({
      title: 'Storage Pool',
      content: [await storagePoolsConfigurationTable.generate()],
    });

    // Volume Groups
    let volumeGroups = await this.objectItemsRepository.findBy({ hw_type: 'nutanix', subsystem: 'volume_group' });

    const volumeGroupConfigurationTable = new ConfigurationTable(volumeGroups.map(item => item.item_id), ['capacity_total', 'capacity_used', 'capacity_free', 'sharing_status', 'iscsi_target_name', 'usage_type'], ['cluster']);
    volumeGroupConfigurationTable.setAcl(this.request);
    volumeGroupConfigurationTable.setItemLabel("Volume Group");

    tabs.push({
      title: 'Volume Group',
      content: [await volumeGroupConfigurationTable.generate()],
    });

    // Snapshots (Recovery Points)
    const snapshotProperties = (await getDataSource().getRepository(ItemProperty).find({
      where: {
        property_name: 'snapshot_list',
      },
      relations: {
        _item: true,
      },
    })).filter(s => s._item !== null && s._item.hw_type === 'nutanix');

    const snapshotIds = await ACLCheck.filterItemsWithRequest(this.request, snapshotProperties.map(s => s.item_id));

    if (snapshotIds.length > 0) {
      tabs.push({
        title: 'Snapshots',
        content: [
          await createNutanixSnapshotTable(snapshotProperties.filter(s => snapshotIds.includes(s.item_id)), true),
        ],
      });
    }

    tabs.push({
      title: 'CFG Changes',
      content: [
        ConfigurationDetection.genConfigurationChangesBox('nutanix')
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class NutanixVmtopPage extends NutanixPage {
  title: string = 'VM Top';
}

export class NutanixOverviewPage extends NutanixPage {
  title: string = 'Overview';

  async getPage() {
    let title = 'Overview';
    let tabs: Tab[] = [];

    const overview = new Overview('nutanix');
    let hosts = await this.objectItemsRepository.findBy({ hw_type: HwTypeKey.NUTANIX, subsystem: 'host' });

    // ACL filter
    hosts = await ACLCheck.filterObjectItemsWithRequest(this.request, hosts);

    overview.addCategory('Host', hosts.map(item => {
      return {
        label: item.label,
        item_id: item.item_id
      };
    }));

    tabs.push({
      title: 'Host',
      content: [
        overview.form()
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class NutanixLogsPage extends NutanixPage {
  async getPage() {
    return LogWrapper.generateOsAgentLogPage(this.hwType);
  }
}

export class NutanixTopologyPage extends NutanixPage {
  title: string = 'Topology';

  async getPage() {
    this.page = new Page('Topology', [
      await Topology.getTopologyRequestTab(this.hwType)
    ]);
    return this.page;
  }
}

// Totals

export abstract class NutanixClusterTotalsPage extends NutanixTotalsPage {
  withItemId: boolean = true;
  subsystem: string = 'cluster';
}

export class NutanixClustervmtotalsPage extends NutanixClusterTotalsPage {
  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'VM Totals ' + (item !== null ? item.label : this.itemId);

    const items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'vm',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    const itemIds = items.map(i => i.item_id);

    const parent = MetricClass.getParent(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'vm');
    const parentOption = parent ? { subsystem: parent.subsystem, label: parent.label } : undefined;
    const vmOptions = { setAggregated: true as const, parent: parentOption, label: 'VM' };

    const vmTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'vm', itemIds);

    vmTabFactory.addSubtab('CPU', 'cpu', 'CPU',
      { metric: 'cpu_utilization_cores', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      vmOptions,
    );
    vmTabFactory.addSubtab('CPU', 'cpu-percent', 'CPU%',
      { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
      vmOptions,
    );

    vmTabFactory.addTab('Memory used',
      { metric: 'memory_used', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      { ...vmOptions, tabId: 'memory-used' },
    );
    vmTabFactory.addTab('Memory free',
      { metric: 'memory_free', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      { ...vmOptions, tabId: 'memory-free' },
    );
    vmTabFactory.addTab('Memory Used %',
      { metric: 'memory_usage_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
      { ...vmOptions, tabId: 'memory-used-percent' },
    );
    vmTabFactory.addTab('Data',
      { metric: 'total_io_bandwidth', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      { ...vmOptions, tabId: 'data' },
    );
    vmTabFactory.addTab('IO', [
      { metric: 'read_io', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'write_io', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
    ], { ...vmOptions, tabId: 'io' });
    vmTabFactory.addTab('Latency', [
      { metric: 'read_io_latency', type: CHART_TYPE.line, stacked: false, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'write_io_latency', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
    ], { ...vmOptions, tabId: 'latency' });
    vmTabFactory.addTab('LAN', [
      { metric: 'received', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'transmitted', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
    ], { ...vmOptions, tabId: 'lan' });

    const hasSnapshots = itemIds.length > 0 ? await getDataSource().getRepository(ItemProperty).findOneBy({
      property_name: 'snapshot_list',
      item_id: In(itemIds),
    }) : null;
    if (hasSnapshots) {
      vmTabFactory.addTab('Snapshots',
        { metric: 'total_snapshots_size', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
        { ...vmOptions, tabId: 'snapshots' },
      );
    }

    this.page = new Page(title, vmTabFactory.getTabs());
    return this.page;
  }
}

export class NutanixClusterhosttotalsPage extends NutanixClusterTotalsPage {
  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Host Totals ' + (item !== null ? item.label : this.itemId);

    const items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'host',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    const itemIds = items.map(i => i.item_id);

    const parent = MetricClass.getParent(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'host');
    const parentOption = parent ? { label: parent.label, subsystem: parent.subsystem } : undefined;
    const hostOptions = { setAggregated: true as const, parent: parentOption, label: 'Host' };

    const hostTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'host', itemIds);

    hostTabFactory.addTab('CPU',
      { metric: 'cpu_utilization_cores', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      { ...hostOptions, tabId: 'cpu' },
    );
    hostTabFactory.addTab('CPU%',
      { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
      { ...hostOptions, tabId: 'cpu-percent' },
    );
    hostTabFactory.addTab('Memory used',
      { metric: 'memory_used', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      { ...hostOptions, tabId: 'memory-used' },
    );
    hostTabFactory.addTab('Memory free',
      { metric: 'memory_free', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      { ...hostOptions, tabId: 'memory-free' },
    );
    hostTabFactory.addTab('Memory Used %',
      { metric: 'memory_usage', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
      { ...hostOptions, tabId: 'memory-used-percent' },
    );
    // Negative order on the first metric keeps the in/out split: GraphPlotUtil
    // appends a synthetic total series unless some metric orders below zero
    hostTabFactory.addTab('LAN', [
      { metric: 'received', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'transmitted', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
    ], { ...hostOptions, tabId: 'lan' });

    this.page = new Page(title, hostTabFactory.getTabs());
    return this.page;
  }
}

export class NutanixClusterstoragetotalsPage extends NutanixClusterTotalsPage {
  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Storage Totals ' + (item !== null ? item.label : this.itemId);

    let storages = [
      {
        label: "Pool",
        subsystem: "storage_pool"
      },
      {
        label: "SC",
        subsystem: "storage_container"
      },
      {
        label: "VDisk",
        subsystem: "vdisk"
      },
      {
        label: "Disk",
        subsystem: "disk"
      },
      {
        label: "VG",
        subsystem: "volume_group"
      }
    ];

    let children = await this.itemRelationsRepository.find({ where: { parent: this.itemId, _child: { subsystem: In(['vdisk', 'disk', 'storage_pool', 'storage_container', 'volume_group']) } }, relations: { _child: true } });

    let tabs: Tab[] = [];

    for (const storage of storages) {
      const itemIds = (children.filter((obj) => {
        return obj._child.subsystem === storage.subsystem;
      })).map(item => item.child);

      const parent = MetricClass.getParent(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, storage.subsystem);
      const parentOption = parent ? { label: parent.label, subsystem: parent.subsystem } : undefined;
      const storageOptions = { setAggregated: true as const, parent: parentOption, label: storage.label };

      const storageTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, storage.subsystem, itemIds);

      storageTabFactory.addTab(storage.label + " Data", [
        { metric: 'read_io_bandwidth', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items, color: Color.metric.read },
        { metric: 'write_io_bandwidth', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items, color: Color.metric.write },
      ], { ...storageOptions, tabId: storage.subsystem + '-data' });

      storageTabFactory.addTab(storage.label + " IO", [
        { metric: 'read_io', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items, color: Color.metric.read },
        { metric: 'write_io', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items, color: Color.metric.write },
      ], { ...storageOptions, tabId: storage.subsystem + '-io' });

      storageTabFactory.addTab(storage.label + " Latency",
        { metric: 'total_io_latency', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items, color: Color.metric.primary },
        { ...storageOptions, tabId: storage.subsystem + '-latency' },
      );

      if (storage.subsystem === 'storage_pool' || storage.subsystem === 'storage_container') {
        storageTabFactory.addTab(storage.label + " Capacity", [
          { metric: 'capacity_used', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items, color: Color.metric.usedArea },
          { metric: 'capacity_free', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items, color: Color.metric.freeArea },
        ], { ...storageOptions, tabId: storage.subsystem + '-capacity' });
      }

      tabs.push(...storageTabFactory.getTabs());
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

// Single

export abstract class NutanixSingleItemPage extends NutanixPage {
  subsystem: string;
}

export class NutanixVmPage extends NutanixSingleItemPage {
  subsystem: string = 'vm';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'VM ' + (item !== null ? item.label : this.itemId);

    const metricsWrapper = await (new MetricsWrapper(['cpu_cores'], [this.itemId])).getLastDailyValuesFromTable();
    const maxCpuCores = metricsWrapper[this.itemId]?.['cpu_cores'];

    let extraTabs: Tab[] = [];
    const summary = await (new Summary(this.itemId, this.request)).gen();
    if (summary) {
      extraTabs.push(summary);
    }

    const vmTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'vm', [this.itemId]);

    await vmTabFactory.addSubtabWithPredictions(
      'CPU', 'cpu', 'CPU',
      [
        { metric: 'cpu_utilization_cores', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.cpu.used },
        { metric: 'cpu_cores', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.cpu.total },
      ],
      [
        { metric: 'cpu_utilization_cores', color: Color.metric.cpu.used, frequency: '20m', command: 'predict_vm', interval: 'month', max: maxCpuCores },
        { metric: 'cpu_utilization_cores', color: Color.metric.cpu.used, frequency: '6h', command: 'predict_vm', interval: 'year', max: maxCpuCores },
      ],
    );

    vmTabFactory.addSubtab('CPU', 'cpu-percent', 'CPU%', [
      { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.cpu.used },
      { metric: 'cpu_utilization_percent_max', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.cpu.total },
    ], { help: cpu_peak_help });

    vmTabFactory.addTab('Memory', [
      { metric: 'memory_used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.memory.used },
      { metric: 'memory_free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.memory.free },
      { metric: 'memory_total', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.memory.total },
    ], { tabId: 'memory' });

    vmTabFactory.addTab('Memory Used %',
      { metric: 'memory_usage_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.memory.used },
      { tabId: 'memory-used-percent' },
    );

    vmTabFactory.addTab('Data',
      { metric: 'total_io_bandwidth', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.used },
      { tabId: 'data' },
    );

    vmTabFactory.addTab('IO', [
      { metric: 'read_io', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.iops.read },
      { metric: 'write_io', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.iops.write },
    ], { tabId: 'io' });

    vmTabFactory.addTab('Latency', [
      { metric: 'read_io_latency', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.data.latency.read },
      { metric: 'write_io_latency', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.data.latency.write },
    ], { tabId: 'latency' });

    vmTabFactory.addTab('LAN', [
      { metric: 'received', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.network.throughput.read },
      { metric: 'transmitted', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.network.throughput.write },
    ], { tabId: 'lan' });

    const vmHosts = await this.objectItemsRepository.find({
      relations: {
        parents: true
      }, where: {
        hw_type: 'nutanix',
        subsystem: 'host_vm',
        parents: {
          parent: this.itemId
        }
      },
      withDeleted: true,
    });

    vmTabFactory.addContentTab('Migration', [
      new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'host_vm')
        .addItems(vmHosts.map(item => item.item_id))
        .addMetric('cpu_utilization_percent', CHART_TYPE.line, false)
        .setAggregated()
        .setParent({
          label: 'Host',
          subsystem: 'host'
        })
        .setLabel('VM')
        .generateGraph()
    ]);

    // Snapshots tab
    const vmSnapshotProperties = await getDataSource().getRepository(ItemProperty).findBy({
      property_name: 'snapshot_list',
      item_id: this.itemId,
    });

    if (vmSnapshotProperties.length > 0) {
      vmTabFactory.addContentSubtab('Snapshots', 'snapshots-list', 'Snapshots', [
        await createNutanixSnapshotTable(vmSnapshotProperties, false),
      ]);
      vmTabFactory.addSubtab('Snapshots', 'snapshots-size', 'Snapshots Size',
        { metric: 'total_snapshots_size', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary },
      );
    }

    const tabs: Tab[] = [
      ...extraTabs,
      ...vmTabFactory.getTabs(),
      await ConfigurationDetection.genConfigurationDetectionTab(item.item_id),
      await Topology.getTopologyRequestTab(this.hwType, this.subsystem, this.itemId),
    ];

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class NutanixHostPage extends NutanixSingleItemPage {
  subsystem: string = 'host';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });

    const vms = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'vm',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    const vmIds = vms.map(i => i.item_id);

    let title = 'Host ' + (item !== null ? item.label : this.itemId);

    const metricsWrapper = await (new MetricsWrapper(['cpu_cores'], [this.itemId])).getLastDailyValuesFromTable();
    const maxCpuCores = metricsWrapper[this.itemId]?.['cpu_cores'];

    let tabs: Tab[] = [];
    const summary = await (new Summary(this.itemId, this.request)).gen();
    if (summary) {
      tabs.push(summary);
    }

    const hostTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'host', [this.itemId]);
    const vmTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'vm', vmIds);
    const lastTab = (factory: TabFactory) => factory.getTabs()[factory.getTabs().length - 1];

    await hostTabFactory.addSubtabWithPredictions(
      'CPU', 'cpu', 'CPU',
      [
        { metric: 'cpu_utilization_cores', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.used },
        { metric: 'cpu_cores', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.total },
      ],
      [
        { metric: 'cpu_utilization_cores', color: Color.metric.used, frequency: '20m', command: 'predict_cpu', interval: 'month', max: maxCpuCores },
        { metric: 'cpu_utilization_cores', color: Color.metric.used, frequency: '6h', command: 'predict_cpu', interval: 'year', max: maxCpuCores },
      ],
    );
    hostTabFactory.addSubtab('CPU', 'cpu-percent', 'CPU%', [
      { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.cpu.used },
      { metric: 'cpu_utilization_percent_max', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.cpu.total },
    ], { help: cpu_peak_help });
    tabs.push(lastTab(hostTabFactory));

    vmTabFactory.addTab('VM CPU',
      { metric: 'cpu_utilization_cores', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, tabId: 'vm-cpu' },
    );
    tabs.push(lastTab(vmTabFactory));
    vmTabFactory.addTab('VM CPU%',
      { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, tabId: 'vm-cpu-percent' },
    );
    tabs.push(lastTab(vmTabFactory));

    hostTabFactory.addTab('Memory', [
      { metric: 'memory_used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.memory.used },
      { metric: 'memory_free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.memory.free },
    ], { tabId: 'memory' });
    tabs.push(lastTab(hostTabFactory));
    hostTabFactory.addTab('Memory Used %',
      { metric: 'memory_usage', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.memory.used },
      { tabId: 'memory-used-percent' },
    );
    tabs.push(lastTab(hostTabFactory));

    vmTabFactory.addTab('VM Mem Used',
      { metric: 'memory_used', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, tabId: 'vm-memory-used' },
    );
    tabs.push(lastTab(vmTabFactory));
    vmTabFactory.addTab('VM Mem Free',
      { metric: 'memory_free', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, tabId: 'vm-memory-free' },
    );
    tabs.push(lastTab(vmTabFactory));

    hostTabFactory.addTab('LAN', [
      { metric: 'received', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.network.throughput.read },
      { metric: 'transmitted', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.network.throughput.write },
    ], { tabId: 'lan' });
    tabs.push(lastTab(hostTabFactory));

    vmTabFactory.addTab('VM LAN', [
      { metric: 'received', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'transmitted', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
    ], { setAggregated: true, tabId: 'vm-lan' });
    tabs.push(lastTab(vmTabFactory));

    // Snapshots tab (VMs on this host)
    const hostSnapshotProperties = await getDataSource().getRepository(ItemProperty).findBy({
      property_name: 'snapshot_list',
      item_id: In(vmIds),
    });
    if (hostSnapshotProperties.length > 0) {
      const snapshotVmIds = hostSnapshotProperties.map(s => s.item_id);
      // Re-read the VMs by id: the list above is filtered on parents.parent, which
      // narrows the loaded parents to the matching host row, and it does not load
      // _parent at all -- the table needs the cluster parent for its Cluster column
      const snapshotVms = await this.objectItemsRepository.find({
        where: {
          item_id: In(snapshotVmIds),
        }, relations: {
          parents: {
            _parent: true,
          },
        },
      });
      const snapshotTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'vm', snapshotVmIds);
      snapshotTabFactory.addContentSubtab('Snapshots', 'snapshots-list', 'Snapshots', [
        await createNutanixSnapshotTable(hostSnapshotProperties, true, snapshotVms),
      ]);
      snapshotTabFactory.addSubtab('Snapshots', 'snapshots-size', 'Snapshots Size',
        { metric: 'total_snapshots_size', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
        { setAggregated: true, label: 'VM' },
      );
      tabs.push(lastTab(snapshotTabFactory));
    }

    hostTabFactory.addContentTab('Capacity', [
      new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'host')
        .addItems([this.itemId])
        .addMetric('capacity_used', CHART_TYPE.area, true, 0, Color.metric.usedArea)
        .addMetric('capacity_free', CHART_TYPE.area, true, 1, Color.metric.freeArea)
        .addMetric('capacity_total', CHART_TYPE.line, false, 2, Color.metric.total)
        .generateGraph()
    ], { tabId: 'capacity' });
    tabs.push(lastTab(hostTabFactory));

    hostTabFactory.addContentTab('Capacity %', [
      new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'host')
        .addItems([this.itemId])
        .addMetric('capacity_used_percent', CHART_TYPE.line, false, 0)
        .generateGraph()
    ], { tabId: 'capacity-percent' });
    tabs.push(lastTab(hostTabFactory));

    let disks = await this.objectItemsRepository.find({
      where: {
        hw_type: 'nutanix',
        subsystem: 'disk',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    const diskConfigurationTable = new ConfigurationTable(disks.map(i => i.item_id), ['type', 'capacity_total', 'capacity_used', 'capacity_used_logical', 'capacity_free'], ['cluster', 'host']);
    diskConfigurationTable.setItemLabel("Disk");
    diskConfigurationTable.setAcl(this.request);
    diskConfigurationTable.setCustomPropertyLabels({
      'capacity_total': 'Total',
      'capacity_used': 'Used',
      'capacity_free': 'Free',
      'capacity_used_logical': 'Logical Used'
    });

    hostTabFactory.addContentTab('Disk', [
      new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'disk')
        .addItems(disks.map(i => i.item_id))
        .addMetric('capacity_free', CHART_TYPE.area, true, 0)
        .setAggregated()
        .generateGraph()
    ], { tabId: 'disk' });
    tabs.push(lastTab(hostTabFactory));

    hostTabFactory.addContentTab('Disk tbl', [
      await diskConfigurationTable.generate(),
    ]);
    tabs.push(lastTab(hostTabFactory));

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class NutanixStoragePage extends NutanixSingleItemPage {
  subsystem: string;
  withItemId: boolean = true;

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });

    let title = this.subsystem + ' ' + (item !== null ? item.label : this.itemId);

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, this.subsystem, [this.itemId]);

    tabFactory.addTab('Data', [
      { metric: 'read_io_bandwidth', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.read },
      { metric: 'write_io_bandwidth', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.write },
    ], { tabId: 'data' });

    tabFactory.addTab('IO', [
      { metric: 'read_io', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.read },
      { metric: 'write_io', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.write },
    ], { tabId: 'io' });

    tabFactory.addTab('Total IO',
      { metric: 'total_io', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary },
      { tabId: 'total-io' },
    );

    tabFactory.addTab('Latency',
      { metric: 'total_io_latency', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary },
      { tabId: 'latency' },
    );

    if (['disk', 'volume_group', 'storage_pool', 'storage_container'].includes(this.subsystem)) {
      tabFactory.addContentTab('Capacity', [
        new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, this.subsystem)
          .addItems([this.itemId])
          .addMetric('capacity_used', CHART_TYPE.area, true, 0, Color.metric.usedArea)
          .addMetric('capacity_free', CHART_TYPE.area, true, 1, Color.metric.freeArea)
          .addMetric('capacity_total', CHART_TYPE.line, false, 2, Color.metric.total)
          .generateGraph()
      ], { tabId: 'capacity' });
    }

    if (['disk', 'volume_group', 'storage_pool', 'storage_container'].includes(this.subsystem)) {
      await tabFactory.addTabWithPredictions(
        'Capacity %',
        { metric: 'capacity_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.data.capacity.used },
        [
          { metric: 'capacity_used_percent', color: Color.metric.data.capacity.used, frequency: '1d', command: 'predict_capacity', interval: 'year', max: 100 },
        ],
        { tabId: 'capacity-percent' },
      );
    }

    if (this.subsystem === 'storage_container') {
      let containerVms = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'storage_container_vm',
          parents: {
            parent: this.itemId,
          },
        },
        relations: {
          parents: true,
        },
      });

      const containerVmTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'storage_container_vm', containerVms.map(cv => cv.item_id));
      const containerVmOptions = { setAggregated: true as const, parent: { label: 'Storage Container', subsystem: 'storage_container' }, label: 'VM' };

      containerVmTabFactory.addTab('VM Capacity Provisioned',
        { metric: 'provisioned_space', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
        { ...containerVmOptions, tabId: 'space-vm-provisioned' },
      );
      containerVmTabFactory.addTab('VM Capacity Used',
        { metric: 'used_space', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
        { ...containerVmOptions, tabId: 'space-vm-used' },
      );

      tabFactory.getTabs().push(...containerVmTabFactory.getTabs());
    }

    if (['vdisk', 'storage_container', 'storage_pool', 'volume_group'].includes(this.subsystem)) {
      tabFactory.getTabs().push(
        await Topology.getTopologyRequestTab(this.hwType, this.subsystem, this.itemId)
      );
    }

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class NutanixDiskPage extends NutanixStoragePage {
  subsystem: string = "disk";
}

export class NutanixVdiskPage extends NutanixStoragePage {
  subsystem: string = "vdisk";
}

export class NutanixStoragecontainerPage extends NutanixStoragePage {
  subsystem: string = "storage_container";
}

export class NutanixStoragepoolPage extends NutanixStoragePage {
  subsystem: string = "storage_pool";
}

export class NutanixVolumegroupPage extends NutanixStoragePage {
  subsystem: string = "volume_group";
}

export class NutanixHealthstatusPage extends NutanixPage {
  title: string = 'Health Status';

  async getPage() {
    let title = 'Health Status';
    let tabs = [];

    const healthStatusInstance = new HealthStatus().setAcl(this.request);
    let healthStatus = this.itemId
      ? healthStatusInstance.getGlobalStatusHsBox('all', await healthStatusInstance.getGlobalStatus(undefined, undefined, undefined, [this.itemId]))
      : new HealthStatus().getHsTableBoxByParameters("cluster", "virtualization", "Cluster", "nutanix");

    let ids: string[] = [];
    const itemProperties = await this.itemPropertiesRepository.find({
      where: {
        item_id: this.itemId ? this.itemId : undefined,
        property_name: In(['hs', 'events', 'alerts']),
        _item: {
          hw_type: HwTypeKey.NUTANIX,
          subsystem: 'cluster'
        }
      }, relations: {
        _item: true
      }
    });

    const hs = itemProperties.find(property => property.property_name === 'hs');
    let hsRows: any = hs ? JSON.parse(hs.property_value) : {};

    // Host status table - one row per host
    const hostsData = hsRows['hosts'] || {};
    const hostUuids = Object.keys(hostsData);
    const hostItems = hostUuids.length > 0
      ? await this.objectItemsRepository.findBy({ item_id: In(hostUuids) })
      : [];

    let hsTable = new Table()
      .addHeader({ value: 'Severity', styleClass: TABLE_STYLE_CLASS.healthStatus })
      .addHeader({ value: 'Host' })
      .addHeader({ value: 'Status' })
      .addHeader({ value: 'Notes' });

    for (const hostUuid of hostUuids) {
      const hostData = hostsData[hostUuid];
      const status = hostData['status'] || 'Good';
      const hostItem = hostItems.find(i => i.item_id === hostUuid);

      const errors = hostData['errors'] || {};
      const errorList = Object.values(errors).map((e: any) => `${e.name}: ${e.description}`);
      const notes = errorList.join('; ');

      const bgStatus = (status === 'Error' || status === 'Critical') ? STATUS.CRITICAL
        : status === 'Warning' ? STATUS.WARNING : STATUS.OK;

      hsTable.addRow([
        { order: 0, value: status, bgStatus },
        { order: 1, value: hostItem ? hostItem.label : hostUuid, url: hostItem ? URL.generate('nutanix', 'host', hostItem.item_id) : undefined },
        { order: 2, value: status },
        { order: 3, value: notes },
      ]);
    }

    const alerts = itemProperties.find(property => property.property_name === 'alerts');
    // custom table
    let alertsTable = new Table()
      .addHeader({ value: 'Cluster' })
      .addHeader({ value: 'Created' })
      .addHeader({ value: 'Severity' })
      .addHeader({ value: 'Title' })
      .addHeader({ value: 'Message' })
      .addHeader({ value: 'Last occurrence' })
      .addHeader({ value: 'Resolved' });

    if (alerts) {
      const data = (JSON.parse(alerts.property_value));
      for (const row of data) {
        alertsTable.addRow([
          { order: 0, value: alerts._item ? alerts?._item.label : row.cluster, url: alerts._item ? URL.generate('nutanix', 'cluster', alerts._item.item_id) : undefined },
          { order: 1, value: new Date(row.created_time_stamp_in_usecs / 1000) },
          { order: 2, value: row.severity },
          { order: 3, value: row.alert_title },
          { order: 4, value: row.message },
          { order: 5, value: new Date(row.last_occurrence_time_stamp_in_usecs / 1000) },
          { order: 6, value: new Date(row.resolved_time_stamp_in_usecs / 1000) },
        ]);
      }
    }
    else {
      alertsTable.addRow([
        { order: 0, value: '' },
        { order: 1, value: '' },
        { order: 2, value: '' },
        { order: 3, value: '' },
        { order: 4, value: '' },
        { order: 5, value: '' },
        { order: 6, value: '' },
      ]);
    }


    tabs.push({
      title: 'Health Status',
      content: [
        {
          type: BOX_TYPE.TextBox,
          styleClass: TEXT_STYLE_CLASS.h2,
          text: 'Cluster'
        },
        await healthStatus,
        {
          type: BOX_TYPE.TextBox,
          styleClass: TEXT_STYLE_CLASS.h2,
          text: 'Host'
        },
        hsTable.generateBox(),
      ],
    });

    tabs.push(
      await EventWrapper.generateTab(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'cluster', 'nutanix_event')
    );

    tabs.push({
      title: 'Alerts',
      content: [
        alertsTable.generateBox()
      ],
    });


    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class NutanixCapacityPage extends NutanixPage {
  withItemId: boolean = true;

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      item_id: this.itemId,
    });

    let title = 'Cluster ' + (item !== null ? item.label : this.itemId);

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'cluster', [this.itemId]);

    tabFactory.addTab('Capacity', [
      { metric: 'capacity_used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.usedArea },
      { metric: 'capacity_free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.freeArea },
      { metric: 'capacity_total', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.total },
    ]);

    tabFactory.addTab('Capacity %',
      { metric: 'capacity_used_percent', type: CHART_TYPE.line, stacked: false, order: 0 },
    );

    tabFactory.addTab('SSD Capacity', [
      { metric: 'ssd_capacity_used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.usedArea },
      { metric: 'ssd_capacity_free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.freeArea },
      { metric: 'ssd_capacity_total', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.total },
    ]);

    tabFactory.addTab('SSD Capacity %',
      { metric: 'ssd_capacity_used_percent', type: CHART_TYPE.line, stacked: false, order: 0 },
    );

    let tabs: Tab[] = [...tabFactory.getTabs()];

    let hosts = await this.objectItemsRepository.find({
      where: {
        hw_type: 'nutanix',
        subsystem: 'host',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    tabs.push({
      title: 'Host',
      content:
        await new CapacityTableBuilder("nutanix-cluster-host-capacity", "host", this.request)
          .setItemLabel("Host")
          .setUrlParentSubsystem('cluster')
          .addItems(hosts.map(i => i.item_id))
          .addDefaultMetrics()
          .addUrl()
          .addUsed()
          .addTotal()
          .addPrediction(true)
          .addGrowth()
          .generateContentWithPredictions(),
    });

    let disks = await this.objectItemsRepository.find({
      where: {
        hw_type: 'nutanix',
        subsystem: 'disk',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    // The host each disk sits in -- a disk belongs to exactly one node, and with
    // the cluster being the page scope the host is what tells the rows apart.
    // addCustomHeader hands the callback an item without its relations, so resolve
    // the labels up front (as the "Pool ID" column in StorageCustomPages does).
    // The query above filters on parents.parent, which narrows each disk's parents
    // to the cluster row and does not load _parent, so re-read them by id.
    const diskHostLabels: { [item_id: string]: string; } = {};
    const diskHostUrls: { [item_id: string]: string; } = {};
    if (disks.length > 0) {
      const disksWithParents = await this.objectItemsRepository.find({
        where: {
          item_id: In(disks.map(i => i.item_id)),
        }, relations: {
          parents: {
            _parent: true,
          },
        },
      });
      for (const disk of disksWithParents) {
        const host = disk.parents.find(parent => parent._parent?.subsystem === 'host')?._parent;
        if (host) {
          diskHostLabels[disk.item_id] = host.label;
          diskHostUrls[disk.item_id] = URL.generate(host.hw_type, host.subsystem, host.item_id);
        }
      }
    }

    tabs.push({
      title: 'Disk',
      content: linkCustomColumn(
        await new CapacityTableBuilder("nutanix-cluster-disk-capacity", "disk", this.request)
          .setItemLabel("Disk")
          .setUrlParentSubsystem('cluster')
          // a custom column lands after the item name, so the host reads third
          .addCustomHeader({ label: 'Host', getValue: (item) => diskHostLabels[item.item_id] ?? '' })
          .addItems(disks.map(i => i.item_id))
          .addDefaultMetrics()
          .addUrl()
          .addUsed()
          .addTotal()
          .addPrediction(true)
          .addGrowth()
          .generateContentWithPredictions(),
        'Host', diskHostUrls
      ),
    });

    let pools = await this.objectItemsRepository.find({
      where: { hw_type: 'nutanix', subsystem: 'storage_pool', parents: { parent: this.itemId } },
      relations: { parents: true }
    });

    tabs.push({
      title: 'Pool',
      content:
        await new CapacityTableBuilder("nutanix-cluster-pool-capacity", "storage_pool", this.request)
          .setItemLabel("Pool")
          .setUrlParentSubsystem('cluster')
          .addItems(pools.map(i => i.item_id))
          .addDefaultMetrics()
          .addUrl()
          .addUsed()
          .addTotal()
          .addPrediction(true)
          .addGrowth()
          .generateContentWithPredictions(),
    });

    let storageContainers = await this.objectItemsRepository.find({
      where: { hw_type: 'nutanix', subsystem: 'storage_container', parents: { parent: this.itemId } },
      relations: { parents: true }
    });

    tabs.push({
      title: 'Storage Container',
      content:
        await new CapacityTableBuilder("nutanix-cluster-container-capacity", "storage_container", this.request)
          .setItemLabel("Storage Container")
          .setUrlParentSubsystem('cluster')
          .addItems(storageContainers.map(i => i.item_id))
          .addDefaultMetrics()
          .addUrl()
          .addUsed()
          .addTotal()
          .addPrediction(true)
          .addGrowth()
          .generateContentWithPredictions(),
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class NutanixGlobalcapacityPage extends NutanixPage {

  async getPage() {
    let clusters = await this.objectItemsRepository.findBy({
      hw_type: 'nutanix',
      subsystem: 'cluster'
    });

    let tabs: Tab[] = [];

    tabs.push({
      title: 'Cluster',
      content:
        await fillDeviceColumnWithHostcfg(
          await new CapacityTableBuilder("nutanix-global-cluster-capacity", "cluster", this.request)
            .setItemLabel("Cluster")
            .addItems(clusters.map(i => i.item_id))
            .addDefaultMetrics()
            .addUrl()
            .addUsed()
            .addTotal()
            .addPrediction(true)
            .addGrowth()
            .generateContentWithPredictions()
        ),
    });

    let hosts = await this.objectItemsRepository.findBy({
      hw_type: 'nutanix',
      subsystem: 'host'
    });

    tabs.push({
      title: 'Host',
      content:
        await new CapacityTableBuilder("nutanix-global-host-capacity", "host", this.request)
          .setItemLabel("Host")
          .addItems(hosts.map(i => i.item_id))
          .addDefaultMetrics()
          .addUrl()
          .setUrlParentSubsystem('cluster')
          .addUsed()
          .addTotal()
          .addPrediction(true)
          .addGrowth()
          .generateContentWithPredictions(),
    });

    let disks = await this.objectItemsRepository.findBy({
      hw_type: 'nutanix',
      subsystem: 'disk'
    });

    tabs.push({
      title: 'Disk',
      content:
        await new CapacityTableBuilder("nutanix-global-disk-capacity", "disk", this.request)
          .setItemLabel("Disk")
          .addItems(disks.map(i => i.item_id))
          .addDefaultMetrics()
          .addUrl()
          .setUrlParentSubsystem('cluster')
          .addUsed()
          .addTotal()
          .addPrediction(true)
          .addGrowth()
          .generateContentWithPredictions(),
    });

    let pools = await this.objectItemsRepository.findBy({
      hw_type: 'nutanix',
      subsystem: 'storage_pool'
    });

    tabs.push({
      title: 'Pool',
      content:
        await new CapacityTableBuilder("nutanix-global-pool-capacity", "storage_pool", this.request)
          .setItemLabel("Pool")
          .addItems(pools.map(i => i.item_id))
          .addDefaultMetrics()
          .addUrl()
          .setUrlParentSubsystem('cluster')
          .addUsed()
          .addTotal()
          .addPrediction(true)
          .addGrowth()
          .generateContentWithPredictions(),
    });

    let storageContainers = await this.objectItemsRepository.findBy({
      hw_type: 'nutanix',
      subsystem: 'storage_container'
    });

    tabs.push({
      title: 'Storage Container',
      content:
        await new CapacityTableBuilder("nutanix-global-container-capacity", "storage_container", this.request)
          .setItemLabel("Storage Container")
          .addItems(storageContainers.map(i => i.item_id))
          .addDefaultMetrics()
          .addUrl()
          .setUrlParentSubsystem('cluster')
          .addUsed()
          .addTotal()
          .addPrediction(true)
          .addGrowth()
          .generateContentWithPredictions(),
    });

    this.page = new Page("Capacity", tabs);
    return this.page;
  }
}

export class NutanixAdvisorPage extends NutanixPage {
  advisor = new Advisor(this.hwType);

  async getPage() {
    return this.advisor.getPage('vm');
  }

  async getTab(tabName: string): Promise<Tab> {
    return await this.advisor.getTab(tabName, this.request, this.objectItemsRepository);
  }
}

export class NutanixVmperformancePage extends NutanixPage {
  title: string = 'Performance View';
  withItemId: boolean = false;

  protected async getVmIds(): Promise<string[]> {
    const vms = await this.objectItemsRepository.findBy({
      hw_type: HwTypeKey.NUTANIX,
      subsystem: 'vm',
    });
    return vms.map(vm => vm.item_id);
  }

  protected async buildBoxIngredients(): Promise<{ itemIds: string[]; properties: GraphTableProperty[]; filterProperties: string[]; builder: GraphBuilder; }> {
    const vmIds = await this.getVmIds();
    const clusterProperty = await GraphBuilder.addParentAsProperty('Cluster', vmIds, 'cluster');

    const filterProperties = ['Cluster'];
    const properties = [clusterProperty];

    const builder = new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'vm')
      .addMetric('cpu_utilization_percent', CHART_TYPE.line, false, 0, Color.metric.cpu.used)
      .addMetric('cpu_utilization_cores', CHART_TYPE.line, false, 1, Color.metric.cpu.total)
      .addMetric('memory_usage_percent', CHART_TYPE.line, false, 0, Color.metric.memory.used)
      .addItems(vmIds)
      .setAggregated()
      .setItemLabel('VMs')
      .addProperty(clusterProperty)
      .setFilterProperties(filterProperties)
      .addUrl();

    return { itemIds: vmIds, properties, filterProperties, builder };
  }

  async getPage() {
    const { builder } = await this.buildBoxIngredients();
    const vmBox = await builder.generatePerformanceBox();

    const tabs: Tab[] = [
      { title: 'VM Performance', content: [vmBox] },
    ];
    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export class NutanixClustervmperformancePage extends NutanixVmperformancePage {
  title: string = 'Performance View';
  withItemId: boolean = true;

  protected async getVmIds(): Promise<string[]> {
    const vms = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.NUTANIX,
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

  protected async buildBoxIngredients(): Promise<{ itemIds: string[]; properties: GraphTableProperty[]; filterProperties: string[]; builder: GraphBuilder; }> {
    const vmIds = await this.getVmIds();

    const filterProperties: string[] = [];
    const properties: GraphTableProperty[] = [];

    const builder = new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.NUTANIX, 'vm')
      .addMetric('cpu_utilization_percent', CHART_TYPE.line, false, 0, Color.metric.cpu.used)
      .addMetric('cpu_utilization_cores', CHART_TYPE.line, false, 1, Color.metric.cpu.total)
      .addMetric('memory_usage_percent', CHART_TYPE.line, false, 0, Color.metric.memory.used)
      .addItems(vmIds)
      .setAggregated()
      .setItemLabel('VMs')
      .setParent({ label: 'Cluster', subsystem: 'cluster' })
      .addUrl();

    return { itemIds: vmIds, properties, filterProperties, builder };
  }

  async getPage() {
    const { builder } = await this.buildBoxIngredients();
    const vmBox = await builder.generatePerformanceBox();

    const tabs: Tab[] = [
      { title: 'VM Performance', content: [vmBox] },
    ];
    this.page = new Page(this.title, tabs);
    return this.page;
  }
}
