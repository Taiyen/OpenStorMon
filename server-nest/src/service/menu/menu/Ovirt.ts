import { In } from 'typeorm';
import { CHART_TYPE, METRIC_AGGREGATE, UNIT_PREFIX } from '@const/pageResponse.constants';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { MenuClassFolder, MenuFolder, MenuItem, MenuLink, Newable } from '@dto/menuResponse.dto';
import { GraphTableProperty, Metric, Page, Tab } from '@dto/pageResponse.dto';
import { User } from '@xormon/service/users/User';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { Color } from '@const/color.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants';
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { Top } from './Top';
import { URL } from './URL';
import { Heatmap } from './Heatmap';
import { Overview } from './Overview';
import { Topology } from './Topology';
import { LogWrapper } from './LogWrapper';
import { Table } from './Table';
import { ConfigurationTable } from './ConfigurationTable';
import { Prediction } from '@xormon/service/metrics/Prediction';
import { AbstractFolder, AbstractPage } from "./AbstractMenu";
import { Summary } from './Summary';
import { CustomTop } from './CustomTop';
import { Advisor } from '@xormon/service/menu/menu/Advisor';
import { CapacityTableBuilder } from './CapacityTableBuilder';
import { Mapping } from "./Mapping";
import { TabFactory } from './TabFactory';
import { GraphBuilder } from './GraphBuilder';

const cpu_peak_help = {
  url: "https://xormon.com/max_vrs_average.php",
  text: "How it works?",
};
export class OvirtFolder extends AbstractFolder {
  hwType: string = 'ovirt';
}

export class OvirtSubsystemFolder extends OvirtFolder {
  subsystem: string;
  itemId: string;

  constructor(itemId?: string) {
    super();
    if (itemId !== null) {
      this.itemId = itemId.toString();
    }
  }
}

export class OvirtPage extends AbstractPage {
  hwType: string = 'ovirt';
  rootFolder: Newable<AbstractFolder> = OvirtRootFolder;
}

export abstract class OvirtSingleItemPage extends OvirtPage {
  subsystem: string;
  withItemId: boolean = true;
}

export class OvirtHeatmapPage extends OvirtPage {
  title: string = 'Heatmap';

  async getPage() {
    let title = 'Heatmap';

    let tabs: Tab[] = [];

    // vm
    tabs.push({
      title: 'VM',
      content:
        Object.values(await new Heatmap('ovirt', 'vm', true)
          .virtHeatmapBox(this.request))
      ,
    });

    // vm table
    let vmTable = new Table()
      .addHeader({ value: 'VM' })
      .addHeader({ value: 'Datacenter' })
      .addHeader({ value: 'Cluster' })
      .addHeader({ value: 'Host' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' })
      .addHeader({ value: 'Memory', unit: UNIT.percent, number: true, styleClass: 'heatmap' });

    let vms = await this.objectItemsRepository.find({
      where: {
        hw_type: 'ovirt',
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
      const datacenter = vm.parents.find(parent => parent._parent.subsystem === 'datacenter');
      const cluster = vm.parents.find(parent => parent._parent.subsystem === 'cluster');
      const host = vm.parents.find(parent => parent._parent.subsystem === 'host');
      const cpu = vm.heatmaps.find(heatmap => heatmap.metric === 'cpu_utilization_percent');
      const memory = vm.heatmaps.find(heatmap => heatmap.metric === 'mem_percent');
      vmTable.addRow([
        { order: 0, value: vm.label, url: URL.generate('ovirt', 'vm', vm.item_id) },
        { order: 1, value: datacenter ? datacenter._parent.label : 'undefined' },
        { order: 2, value: cluster ? cluster._parent.label : 'undefined' },
        { order: 3, value: host ? host._parent.label : 'undefined' },
        { order: 4, value: cpu ? cpu.value : null },
        { order: 5, value: memory ? memory.value : null },
      ]);
    }

    vmTable.sortByIndex(4);
    vmTable.setBoxExport("ovirt_heatmap_vm_export");

    tabs.push({
      title: 'VM table',
      content: [vmTable.generateBox()],
    });

    // host
    tabs.push({
      title: 'Host',
      content:
        Object.values(await new Heatmap('ovirt', 'host', true)
          .virtHeatmapBox(this.request))
      ,
    });

    // Host table
    let hostTable = new Table()
      .addHeader({ value: 'Host' })
      .addHeader({ value: 'Datacenter' })
      .addHeader({ value: 'Cluster' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' })
      .addHeader({ value: 'Memory', unit: UNIT.percent, number: true, styleClass: 'heatmap' });

    let hosts = await this.objectItemsRepository.find({
      where: {
        hw_type: 'ovirt',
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
      const datacenter = host.parents.find(parent => parent._parent.subsystem === 'datacenter');
      const cluster = host.parents.find(parent => parent._parent.subsystem === 'cluster');
      const cpu = host.heatmaps.find(heatmap => heatmap.metric === 'cpu_utilization_percent');
      const memory = host.heatmaps.find(heatmap => heatmap.metric === 'mem_percent');
      hostTable.addRow([
        { order: 0, value: host.label, url: URL.generate('ovirt', 'host', host.item_id) },
        { order: 1, value: datacenter ? datacenter._parent.label : 'undefined' },
        { order: 2, value: cluster ? cluster._parent.label : 'undefined' },
        { order: 3, value: cpu ? cpu.value : null },
        { order: 4, value: memory ? memory.value : null },
      ]);
    }

    hostTable.sortByIndex(3);

    tabs.push({
      title: 'Host table',
      content: [hostTable.generateBox()],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OvirtVmperformancePage extends OvirtPage {
  title: string = 'Performance View';
  withItemId: boolean = false;

  protected async buildBoxIngredients(): Promise<{ itemIds: string[]; properties: GraphTableProperty[]; filterProperties: string[]; builder: GraphBuilder; }> {
    let vms = await this.objectItemsRepository.findBy({
      hw_type: HwTypeKey.OVIRT,
      subsystem: 'vm',
    });

    // ACL filter
    if (this.request) {
      const user = await User.getUserByRequest(this.request, true);
      const allowedIds = await ACLCheck.filterItems(user.groups.map(group => group.group_id), vms.map(vm => vm.item_id));
      vms = vms.filter(vm => allowedIds.includes(vm.item_id));
    }

    const vmIds = vms.map(vm => vm.item_id);
    const clusterProperty = await GraphBuilder.addParentAsProperty('Cluster', vmIds, 'cluster');
    const hostProperty = await GraphBuilder.addParentAsProperty('Host', vmIds, 'host');

    const filterProperties = ['Cluster', 'Host'];
    const properties = [clusterProperty, hostProperty];

    const builder = new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.OVIRT, 'vm')
      .addMetric('cpu_utilization_percent', CHART_TYPE.line, false, 0, Color.metric.cpu.used)
      .addMetric('cpu_utilization_cores', CHART_TYPE.line, false, 1, Color.metric.cpu.total)
      .addMetric('mem_percent', CHART_TYPE.line, false, 0, Color.metric.memory.used)
      .addItems(vmIds)
      .setAggregated()
      .setItemLabel('VMs')
      .addProperty(clusterProperty)
      .addProperty(hostProperty)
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

export class OvirtVmtopPage extends OvirtPage {
  title: string = 'VM TOP';

  async getPage() {
    const top = new Top();
    top.setSubsystem('ovirt', 'vm');
    top.setParentSubsystem('datacenter');
    top.setAcl(this.request);

    const tabs = await top.genTabs();

    const customTop = CustomTop.generateRequestBox(
      this.hwType,
      'vm',
      undefined,
      ['datacenter'],
      undefined,
      true,
      true);

    tabs.push({
      title: 'Custom',
      content: [customTop],
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export class OvirtConfigurationPage extends OvirtPage {
  title: string = 'Configuration';

  async getPage() {
    let tabs: Tab[] = [];

    // host
    const hosts = await this.objectItemsRepository.findBy({
      hw_type: HwTypeKey.OVIRT,
      subsystem: 'host'
    });
    const hostTable = new ConfigurationTable(hosts.map(item => item.item_id), ['fqdn_or_ip', 'memory_size', 'swap_size', 'cpu_model', 'cpu_speed', 'number_of_cores', 'number_of_sockets', 'host_os', 'kernel_version', 'kvm_version', 'threads_per_core', 'hardware_product_name', 'hardware_serial_number', 'spm', 'iscsi_initiator', 'lun_count', 'lun_paths_min'], ['datacenter', 'cluster']);
    hostTable.setAcl(this.request);
    hostTable.setItemLabel('Host');

    tabs.push({
      title: 'Host',
      content: [await hostTable.generate()],
    });

    // vm
    const vms = await this.objectItemsRepository.findBy({
      hw_type: HwTypeKey.OVIRT,
      subsystem: 'vm'
    });
    const vmTable = new ConfigurationTable(vms.map(item => item.item_id), ['power_state', 'status', 'ip_address', 'vm_type', 'memory_size', 'cpu_per_socket', 'number_of_sockets', 'operating_system', 'high_availability', 'stateless', 'template_name', 'time_zone', 'vm_pool_name'], ['datacenter', 'cluster']);
    vmTable.setAcl(this.request);
    vmTable.setItemLabel('VM');

    tabs.push({
      title: 'VM',
      content: [await vmTable.generate()],
    });

    // storage domain
    const storageDomains = await this.objectItemsRepository.findBy({
      hw_type: HwTypeKey.OVIRT,
      subsystem: 'storage_domain'
    });
    const storageDomainTable = new ConfigurationTable(storageDomains.map(item => item.item_id), ['storage_domain_type', 'storage_type', 'total_disk_size', 'free_disk_size', 'used_disk_size', 'lun_serial'], ['datacenter']);
    storageDomainTable.setAcl(this.request);
    storageDomainTable.setItemLabel('Storage Domain');

    tabs.push({
      title: 'Storage Domain',
      content: [await storageDomainTable.generate()],
    });

    // disk
    const disks = await this.objectItemsRepository.findBy({
      hw_type: HwTypeKey.OVIRT,
      subsystem: 'disk'
    });
    const diskTable = new ConfigurationTable(disks.map(item => item.item_id), ['vm_disk_size', 'vm_disk_format', 'is_shared'], ['datacenter', 'storage_domain', 'vm']);
    diskTable.setAcl(this.request);
    diskTable.setItemLabel('Disk');

    tabs.push({
      title: 'Disk',
      content: [await diskTable.generate()],
    });

    // vm-disk
    let vmDiskTable = new Table()
      .addHeader({ value: 'VM', sort: 'asc' })
      .addHeader({ value: 'Datacenter' })
      .addHeader({ value: 'Storage domain' })
      .addHeader({ value: 'Virtual disk' })
      .addHeader({ value: 'Allocated', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi })
      .addHeader({ value: 'Used', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi })
      .addHeader({ value: 'Total allocated per VM', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi })
      .addHeader({ value: 'Total used per VM', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi });

    let vmsWithParents = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.OVIRT,
        subsystem: 'vm'
      },
      relations: {
        parents: {
          _parent: true
        }
      }
    });
    let disksWithParents = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.OVIRT,
        subsystem: 'disk'
      },
      relations: {
        parents: {
          _parent: true
        },
        properties: true
      }
    });

    // Batch the last "size" value for every disk in a single query instead of
    // querying once per disk inside the nested VM->disk loop below.
    const diskSizes = disksWithParents.length
      ? await (new MetricsWrapper(['size'], disksWithParents.map(disk => disk.item_id))).getLastDailyValuesFromTable()
      : {};

    for (const vm of vmsWithParents) {
      let datacenter = vm.parents.find(parent => parent._parent.subsystem === 'datacenter');
      let vmDatacenter = datacenter ? datacenter._parent.label : null;
      let vmLabel = vm.label ? vm.label : null;
      let vmLink = vm ? URL.generate(this.hwType, vm.subsystem, vm.item_id) : undefined;

      let allocatedAggr = 0;
      let usedAggr: number | undefined = undefined;

      let diskRows: {
        [key: string]: {
          storage_domain: string,
          storage_domain_link?: string,
          disk: string,
          disk_link?: string,
          allocated?: number,
          used?: number;
        };
      } = {};

      let childDisks = disksWithParents.filter(disk => disk.parents.find(parent => parent._parent.item_id === vm.item_id));
      for (const disk of childDisks) {
        let storageDomain = disk.parents.find(parent => parent._parent.subsystem === 'storage_domain');
        let diskStorageDomainLabel = storageDomain ? storageDomain._parent.label : null;
        let diskStorageDomainLink = storageDomain ? URL.generate(this.hwType, storageDomain._parent.subsystem, storageDomain._parent.item_id) : undefined;
        let diskLabel = disk.label ? disk.label : null;
        let diskLink = disk ? URL.generate(this.hwType, disk.subsystem, disk.item_id) : undefined;

        const diskAllocated = disk.properties.find(property => property.property_name === 'vm_disk_size')?.property_value;
        allocatedAggr += Number(diskAllocated);

        const diskUsed = diskSizes[disk.item_id]?.['size'];
        if (diskUsed != null) {
          usedAggr = (usedAggr ?? 0) + Number(diskUsed);
        }

        diskRows[disk.item_id] = {
          storage_domain: diskStorageDomainLabel,
          storage_domain_link: diskStorageDomainLink,
          disk: diskLabel,
          disk_link: diskLink,
          allocated: +diskAllocated,
          used: diskUsed != null ? Number(diskUsed) : undefined
        };
      }

      for (const key in diskRows) {
        vmDiskTable.addRow([
          { order: 0, value: vmLabel, url: vmLink },
          { order: 1, value: vmDatacenter },
          { order: 2, value: diskRows[key].storage_domain, url: diskRows[key].storage_domain_link },
          { order: 3, value: diskRows[key].disk, url: diskRows[key].disk_link },
          { order: 4, value: diskRows[key].allocated },
          { order: 5, value: diskRows[key].used },
          { order: 6, value: allocatedAggr },
          { order: 7, value: usedAggr }
        ]);
      }
    }

    vmDiskTable.setBoxExport("ovirt-vm-disk");

    tabs.push({
      title: 'VM-Disk',
      content: [vmDiskTable.generateBox()],
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export class OvirtOverviewPage extends OvirtPage {
  title: string = 'Overview';

  async getPage() {
    let title = 'Overview';
    let tabs: Tab[] = [];

    const overview = new Overview('ovirt');
    let hosts = await this.objectItemsRepository.findBy({ hw_type: HwTypeKey.OVIRT, subsystem: 'host' });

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

export class OvirtRootFolder extends OvirtFolder {

  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
    menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration', 'configuration'));
    menuItems.push(new MenuLink('Capacity', this.hwType + '/global-capacity', 'capacity'));
    menuItems.push(new MenuLink('Advisor', this.hwType + '/advisor', 'advisor'));
    menuItems.push(new MenuLink('Storage Domains', this.hwType + '/storage-domain-totals', 'storage-domain-totals'));
    menuItems.push(new MenuLink('Topology', this.hwType + '/topology', 'topology'));

    if (await LogWrapper.checkOsAgentLogPage(this.hwType)) {
      menuItems.push(new MenuLink(LogWrapper.LOG_PAGE_TITLE, this.hwType + '/logs', 'logs'));
    }

    const reportsFolder = new MenuClassFolder('Reports', 'reports', true, this.hwType + '-reports');
    reportsFolder.children = [
      new MenuLink('Overview', this.hwType + '/overview', 'overview'),
      new MenuLink('Performance View', this.hwType + '/vm-performance', 'vm-performance'),
      new MenuLink('VM TOP', this.hwType + '/vm-top', 'vm-top'),
    ];
    menuItems.push(reportsFolder);

    menuItems.push(new MenuLink('divider', 'divider-' + this.hwType + '-reports', 'divider', 'divider-' + this.hwType + '-reports'));

    const datacenters = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: 'datacenter'
    });

    datacenters.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (let datacenter of datacenters) {
      let path = this.hwType + '/datacenter?ids=' + datacenter.item_id;
      menuItems.push(new MenuFolder(datacenter.label, path, this.hwType, 'datacenter', datacenter.item_id, OvirtDatacenterFolder));
    }

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl() {
    let menuItems = [];

    const datacenters = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: 'datacenter'
    });

    datacenters.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (const datacenter of datacenters) {
      let path = this.hwType + '/datacenter?ids=' + datacenter.item_id;
      menuItems.push(new MenuFolder(datacenter.label, path, this.hwType, 'datacenter', datacenter.item_id, OvirtDatacenterFolder));
    }

    this.children = menuItems;
    return menuItems;
  }
}

export class OvirtDatacenterFolder extends OvirtSubsystemFolder {
  subsystem: string = 'datacenter';

  async getChildren() {
    let menuItems = [];

    menuItems.push(
      new MenuLink(
        'Totals',
        this.hwType + '/datacenter-totals' + '?item_id=' + this.itemId,
        'datacenter-totals',
        this.itemId
      )
    );

    menuItems.push(new MenuLink('Capacity', this.hwType + '/capacity' + '?item_id=' + this.itemId, 'datacenter-capacity', this.itemId));

    const clusters = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'cluster',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    clusters.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (const cluster of clusters) {
      let path = this.hwType + '/cluster?ids=' + cluster.item_id;
      menuItems.push(new MenuFolder(cluster.label, path, this.hwType, 'cluster', cluster.item_id, OvirtClusterFolder));
    }

    menuItems.push(new MenuFolder('Storage Domain', this.hwType + '/storage-domain?ids=' + this.itemId, this.hwType, null, this.itemId, OvirtStoragedomainFolder));

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl() {
    let menuItems = [];

    const clusters = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'cluster',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    clusters.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (const cluster of clusters) {
      let path = this.hwType + '/cluster?ids=' + cluster.item_id;
      menuItems.push(new MenuFolder(cluster.label, path, this.hwType, 'cluster', cluster.item_id, OvirtClusterFolder));
    }

    this.children = menuItems;
    return menuItems;
  }
}

export class OvirtClusterFolder extends OvirtSubsystemFolder {
  subsystem: string = 'cluster';

  async getChildren(): Promise<MenuItem[]> {
    let menuItems = [];

    menuItems.push(
      new MenuLink(
        'Totals',
        this.hwType + '/cluster-totals' + '?item_id=' + this.itemId,
        this.subsystem + '-totals',
        this.itemId
      )
    );

    const hosts = await this.objectItemsRepository.find({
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

    hosts.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (const host of hosts) {
      let path = this.hwType + '/host?ids=' + host.item_id;
      menuItems.push(new MenuFolder(host.label, path, this.hwType, 'host', host.item_id, OvirtHostFolder));
    }

    menuItems.push(
      new MenuFolder("VM", this.hwType + '/vm?ids=' + this.itemId, this.hwType, 'vm', this.itemId, OvirtVmFolder)
    );

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl() {
    let menuItems = [];

    menuItems.push(
      new MenuFolder("VM", this.hwType + '/vm?ids=' + this.itemId, this.hwType, 'vm', this.itemId, OvirtVmFolder)
    );
    this.children = menuItems;
    return menuItems;
  }
}

export class OvirtHostFolder extends OvirtSubsystemFolder {
  subsystem: string = 'host';

  async getChildren() {
    let menuItems = [];

    menuItems.push(
      new MenuLink(
        'Host',
        this.hwType + '/host' + '?item_id=' + this.itemId,
        this.subsystem,
        this.itemId
      )
    );

    menuItems.push(
      new MenuFolder("LAN", this.hwType + '/host-nic?ids=' + this.itemId, this.hwType, 'host_nic', this.itemId, OvirtHostnicFolder)
    );

    this.children = menuItems;
    return menuItems;
  }
}

export class OvirtHostnicFolder extends OvirtSubsystemFolder {
  subsystem: string = 'host_nic';

  async getChildren() {
    let menuItems = [];

    menuItems.push(
      new MenuLink(
        'Totals',
        this.hwType + '/host-nic-totals' + '?item_id=' + this.itemId,
        this.subsystem,
        this.itemId
      )
    );

    menuItems.push(new MenuFolder('Items', this.hwType + '/host-nic-items?ids=' + this.itemId, this.hwType, this.subsystem, this.itemId, OvirtHostnicitemsFolder));

    this.children = menuItems;
    return menuItems;
  }
}

export class OvirtHostnicitemsFolder extends OvirtSubsystemFolder {
  subsystem: string = 'host_nic';

  async getChildren() {
    let menuItems = [];

    const nics = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'host_nic',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    nics.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (const nic of nics) {
      menuItems.push(
        new MenuLink(
          nic.label,
          this.hwType + '/host-nic' + '?item_id=' + nic.item_id,
          'host_nic',
          nic.item_id
        )
      );
    }

    this.children = menuItems;
    return menuItems;
  }
}

export class OvirtVmFolder extends OvirtSubsystemFolder {
  subsystem: string = 'vm';

  async getChildren() {
    let menuItems = [];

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

    vms.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (const vm of vms) {
      menuItems.push(
        new MenuLink(
          vm.label,
          this.hwType + '/vm' + '?item_id=' + vm.item_id,
          'vm',
          vm.item_id
        )
      );
    }

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl() {
    let menuItems = [];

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

    vms.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (const vm of vms) {
      menuItems.push(
        new MenuLink(
          vm.label,
          this.hwType + '/vm' + '?item_id=' + vm.item_id,
          'vm',
          vm.item_id
        )
      );
    }

    this.children = menuItems;
    return menuItems;
  }
}

export class OvirtStoragedomainFolder extends OvirtSubsystemFolder {

  async getChildren() {
    let menuItems = [];

    const storage_domains = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'storage_domain',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    storage_domains.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (const storage_domain of storage_domains) {
      menuItems.push(
        new MenuFolder(
          storage_domain.label,
          this.hwType + '/storage-domain-item' + '?ids=' + storage_domain.item_id,
          this.hwType,
          'storage_domain',
          storage_domain.item_id,
          OvirtStoragedomainitemFolder
        )
      );
    }

    this.children = menuItems;
    return menuItems;
  }
}

export class OvirtStoragedomainitemFolder extends OvirtSubsystemFolder {
  subsystem: string = 'storage_domain';

  async getChildren() {
    let menuItems = [];

    menuItems.push(
      new MenuLink(
        'Totals',
        this.hwType + '/storage-domain-totals' + '?item_id=' + this.itemId,
        "storage-domain-totals",
        this.itemId,
        true
      )
    );

    menuItems.push(
      new MenuLink(
        'Capacity',
        this.hwType + '/disk-capacity' + '?item_id=' + this.itemId,
        'disk-capacity',
        this.itemId,
        true
      )
    );

    const disks = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'disk',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    disks.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (const disk of disks) {
      menuItems.push(
        new MenuLink(
          disk.label,
          this.hwType + '/disk' + '?item_id=' + disk.item_id,
          'disk',
          disk.item_id
        )
      );
    }

    this.children = menuItems;
    return menuItems;
  }
}


export class OvirtClustertotalsPage extends OvirtSingleItemPage {
  subsystem: string = 'cluster';
  withItemId = true;

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Cluster ' + (item !== null ? item.label : this.itemId);

    let hosts = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'host',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });

    const hostTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.OVIRT, 'host', hosts.map(host => host.item_id));
    hostTabFactory.addTab('CPU', { metric: 'cpu_utilization_cores', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'Host' });
    hostTabFactory.addTab('CPU %', { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'Host' });
    hostTabFactory.addTab('Memory Used', { metric: 'used_mem', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'Host' });
    hostTabFactory.addTab('Memory Free', { metric: 'free_mem', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'Host' });
    hostTabFactory.addTab('Memory Used %', { metric: 'mem_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'Host' });

    let vms = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'vm',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });

    const vmTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.OVIRT, 'vm', vms.map(vm => vm.item_id));
    const vmParent = { label: 'Host', subsystem: 'host' };
    vmTabFactory.addTab('VM CPU', { metric: 'cpu_utilization_cores', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'VM', parent: vmParent });
    vmTabFactory.addTab('VM CPU %', { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'VM', parent: vmParent });
    vmTabFactory.addTab('VM Memory Used', { metric: 'used_mem', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'VM' });
    vmTabFactory.addTab('VM Memory Free', { metric: 'free_mem', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'VM' });
    vmTabFactory.addTab('VM Memory Used %', { metric: 'mem_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'VM' });

    let nics = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: "host_nic",
        parents: {
          parent: this.itemId,
        },
      },
      relations: {
        parents: true,
      },
    });

    const nicTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.OVIRT, 'host_nic', nics.map(nic => nic.item_id));
    nicTabFactory.addTab('LAN', [
      { metric: 'network_received', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'network_transmitted', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
    ], { parent: vmParent, setAggregated: true, label: 'LAN' });
    nicTabFactory.addTab('LAN dropped', [
      { metric: 'network_received_dropped', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'network_transmitted_dropped', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
    ], { parent: vmParent, setAggregated: true, label: 'LAN dropped' });

    hostTabFactory.addTab('VMs', { metric: 'active_vms', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'Host' });

    const tabs: Tab[] = [...hostTabFactory.getTabs(), ...vmTabFactory.getTabs(), ...nicTabFactory.getTabs()];

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OvirtDatacentertotalsPage extends OvirtSingleItemPage {
  subsystem: string = 'datacenter';
  withItemId = true;

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Datacenter ' + (item !== null ? item.label : this.itemId);

    let clusters = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'cluster',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });
    let clusterIds = clusters.map(cluster => cluster.item_id);

    let hosts = clusterIds.length ? await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'host',
        parents: {
          parent: In(clusterIds)
        }
      },
      relations: {
        parents: true
      }
    }) : [];

    const hostTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.OVIRT, 'host', hosts.map(host => host.item_id));
    hostTabFactory.addTab('CPU', { metric: 'cpu_utilization_cores', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'Host' });
    hostTabFactory.addTab('CPU %', { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'Host' });
    hostTabFactory.addTab('Memory Used', { metric: 'used_mem', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'Host' });
    hostTabFactory.addTab('Memory Free', { metric: 'free_mem', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'Host' });
    hostTabFactory.addTab('Memory Used %', { metric: 'mem_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'Host' });

    let vms = clusterIds.length ? await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'vm',
        parents: {
          parent: In(clusterIds)
        }
      },
      relations: {
        parents: true
      }
    }) : [];

    const vmTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.OVIRT, 'vm', vms.map(vm => vm.item_id));
    const vmParent = { label: 'Host', subsystem: 'host' };
    vmTabFactory.addTab('VM CPU', { metric: 'cpu_utilization_cores', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'VM', parent: vmParent });
    vmTabFactory.addTab('VM CPU %', { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'VM', parent: vmParent });
    vmTabFactory.addTab('VM Memory Used', { metric: 'used_mem', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'VM' });
    vmTabFactory.addTab('VM Memory Free', { metric: 'free_mem', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'VM' });
    vmTabFactory.addTab('VM Memory Used %', { metric: 'mem_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'VM' });

    let storageDomains = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'storage_domain',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });

    let storageDomainIds = storageDomains.map(sd => sd.item_id);

    const storageDomainTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.OVIRT, 'storage_domain', storageDomainIds);

    // Single storage domain -> combined used+free+total like the detail page;
    // multiple domains -> aggregated, used only (free is not shown in aggregate).
    if (storageDomainIds.length === 1) {
      storageDomainTabFactory.addTab('Capacity', [
        { metric: 'used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.data.capacity.used },
        { metric: 'capacity_free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.free },
        { metric: 'total', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.data.capacity.available },
      ]);
      storageDomainTabFactory.addTab('Capacity %', { metric: 'capacity_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });
    } else {
      storageDomainTabFactory.addTab('Capacity used', { metric: 'used', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'Storage Domain' });
      storageDomainTabFactory.addTab('Capacity used %', { metric: 'capacity_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'Storage Domain' });
    }

    hostTabFactory.addTab('VMs', { metric: 'active_vms', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'Host' });

    const tabs: Tab[] = [...hostTabFactory.getTabs(), ...vmTabFactory.getTabs(), ...storageDomainTabFactory.getTabs()];

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OvirtHostPage extends OvirtSingleItemPage {
  subsystem: string = 'host';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Host ' + (item !== null ? item.label : this.itemId);

    let extraTabs: Tab[] = [];

    const summary = await (new Summary(this.itemId, this.request)).gen();
    if (summary) {
      extraTabs.push(summary);
    }

    const metricsWrapper = await (new MetricsWrapper(['cpu_cores'], [this.itemId])).getLastDailyValuesFromTable();
    const maxCpuCore = metricsWrapper[this.itemId]?.['cpu_cores'];

    const hostTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.OVIRT, 'host', [item.item_id]);

    await hostTabFactory.addTabWithPredictions(
      'CPU',
      [
        { metric: 'cpu_cores', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.cpu.available },
        { metric: 'cpu_utilization_cores', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary },
      ],
      [
        { metric: 'cpu_utilization_cores', color: Color.palette.redDark, frequency: '20m', command: 'predict_cpu', interval: 'month', max: maxCpuCore },
        { metric: 'cpu_utilization_cores', color: Color.palette.redDark, frequency: '6h', command: 'predict_cpu', interval: 'year', max: maxCpuCore },
      ],
    );

    hostTabFactory.addTab('CPU max', [
      { metric: 'cpu_cores', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.cpu.available },
      { metric: 'cpu_utilization_cores_max', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary },
    ], { help: cpu_peak_help });

    await hostTabFactory.addTabWithPredictions(
      'CPU %',
      { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary },
      [
        { metric: 'cpu_utilization_percent', color: Color.metric.cpu.used, frequency: '20m', command: 'predict_cpu', interval: 'month', max: 100 },
        { metric: 'cpu_utilization_percent', color: Color.metric.cpu.used, frequency: '6h', command: 'predict_cpu', interval: 'year', max: 100 },
      ],
    );

    hostTabFactory.addTab('CPU % max',
      { metric: 'cpu_utilization_percent_max', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary },
      { help: cpu_peak_help },
    );

    hostTabFactory.addTab('Memory', [
      { metric: 'used_mem', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.memory.used },
      { metric: 'free_mem', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.metric.memory.free },
    ]);

    hostTabFactory.addTab('Memory Used %',
      { metric: 'mem_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.memory.used },
    );

    let vms = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'vm',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });

    const vmTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.OVIRT, 'vm', vms.map(vm => vm.item_id));
    const vmParent = { label: 'Host', subsystem: 'host' };
    vmTabFactory.addTab('VM CPU', { metric: 'cpu_utilization_cores', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'VM', parent: vmParent });
    vmTabFactory.addTab('VM CPU %', { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'VM', parent: vmParent });
    vmTabFactory.addTab('VM Memory Used', { metric: 'used_mem', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'VM' });
    vmTabFactory.addTab('VM Memory Free', { metric: 'free_mem', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'VM' });
    vmTabFactory.addTab('VM Memory Used %', { metric: 'mem_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'VM' });

    let nics = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: "host_nic",
        parents: {
          parent: this.itemId,
        },
      },
      relations: {
        parents: true,
      },
    });

    const nicTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.OVIRT, 'host_nic', nics.map(nic => nic.item_id));
    nicTabFactory.addTab('LAN', [
      { metric: 'network_received', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'network_transmitted', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
    ], { setAggregated: true, label: 'LAN' });
    nicTabFactory.addTab('LAN utilization', [
      { metric: 'network_received_percent', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'network_transmitted_percent', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
    ], { setAggregated: true, label: 'LAN utilization' });
    nicTabFactory.addTab('LAN dropped', [
      { metric: 'network_received_dropped', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'network_transmitted_dropped', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
    ], { setAggregated: true, label: 'LAN dropped' });

    hostTabFactory.addTab('VMs',
      { metric: 'active_vms', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.palette.blueDark },
    );

    const tabs: Tab[] = [...extraTabs, ...hostTabFactory.getTabs(), ...vmTabFactory.getTabs(), ...nicTabFactory.getTabs()];

    this.page = new Page(title, tabs);
    return this.page;
  }
}


export class OvirtHostnictotalsPage extends OvirtSingleItemPage {
  subsystem: string = 'host_nic';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'LAN ' + (item !== null ? item.label : this.itemId);

    let nics = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'host_nic',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.OVIRT, 'host_nic', nics.map(nic => nic.item_id));
    tabFactory.addTab('LAN', [
      { metric: 'network_received', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'network_transmitted', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
    ], { setAggregated: true, label: 'LAN' });
    tabFactory.addTab('LAN dropped', [
      { metric: 'network_received_dropped', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'network_transmitted_dropped', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
    ], { setAggregated: true, label: 'LAN dropped' });

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class OvirtHostnicPage extends OvirtSingleItemPage {
  subsystem: string = 'host_nic';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'LAN ' + (item !== null ? item.label : this.itemId);

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.OVIRT, 'host_nic', [this.itemId]);
    tabFactory.addTab('LAN', [
      { metric: 'network_received', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.network.throughput.read },
      { metric: 'network_transmitted', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.network.throughput.write },
    ]);
    tabFactory.addTab('LAN utilization', [
      { metric: 'network_received_percent', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.network.throughput.read },
      { metric: 'network_transmitted_percent', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.network.throughput.write },
    ]);
    tabFactory.addTab('LAN dropped', [
      { metric: 'network_received_dropped', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.network.error.read },
      { metric: 'network_transmitted_dropped', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.network.error.write },
    ]);

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}


export class OvirtVmPage extends OvirtSingleItemPage {
  subsystem: string = 'vm';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'VM ' + (item !== null ? item.label : this.itemId);

    let extraTabs: Tab[] = [];

    const summary = await (new Summary(this.itemId, this.request)).gen();
    if (summary) {
      extraTabs.push(summary);
    }

    const metricsWrapper = await (new MetricsWrapper(['cpu_cores'], [this.itemId])).getLastDailyValuesFromTable();
    const maxCpuCore = metricsWrapper[this.itemId]?.['cpu_cores'];

    const vmTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.OVIRT, 'vm', [item.item_id]);

    await vmTabFactory.addSubtabWithPredictions(
      'CPU', 'cpu', 'CPU',
      [
        { metric: 'cpu_cores', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.cpu.available },
        { metric: 'cpu_utilization_cores', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary },
      ],
      [
        { metric: 'cpu_utilization_cores', color: Color.palette.redDark, frequency: '20m', command: 'predict_cpu', interval: 'month', max: maxCpuCore },
        { metric: 'cpu_utilization_cores', color: Color.palette.redDark, frequency: '6h', command: 'predict_cpu', interval: 'year', max: maxCpuCore },
      ],
    );

    vmTabFactory.addSubtab('CPU', 'cpu-max', 'CPU max', [
      { metric: 'cpu_cores', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.cpu.available },
      { metric: 'cpu_utilization_cores_max', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary },
    ], { help: cpu_peak_help });

    await vmTabFactory.addSubtabWithPredictions(
      'CPU', 'cpu-percent', 'CPU %',
      { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary },
      [
        { metric: 'cpu_utilization_percent', color: Color.metric.primary, frequency: '20m', command: 'predict_vm', interval: 'month', max: 100 },
        { metric: 'cpu_utilization_percent', color: Color.metric.cpu.used, frequency: '6h', command: 'predict_vm', interval: 'year', max: 100 },
      ],
    );

    vmTabFactory.addSubtab('CPU', 'cpu-percent-max', 'CPU % max',
      { metric: 'cpu_utilization_percent_max', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary },
      { help: cpu_peak_help },
    );

    vmTabFactory.addTab('Memory', [
      { metric: 'used_mem', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.ovirt.metric.memory.used },
      { metric: 'buffered_mem', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.ovirt.metric.memory.buffered },
      { metric: 'cached_mem', type: CHART_TYPE.area, stacked: true, order: 3, color: Color.ovirt.metric.memory.cached },
      { metric: 'free_mem', type: CHART_TYPE.area, stacked: true, order: 4, color: Color.ovirt.metric.memory.free },
    ], { tabId: 'memory' });

    vmTabFactory.addTab('Memory Used %',
      { metric: 'mem_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.ovirt.metric.memory.used },
    );

    const nics = await this.objectItemsRepository.find({
      where: {
        subsystem: 'vm_nic',
        parents: {
          parent: item.item_id
        }
      },
      relations: {
        parents: true
      }
    });

    const nicTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.OVIRT, 'vm_nic', nics.map(nic => nic.item_id));

    nicTabFactory.addTab('LAN', [
      { metric: 'network_received', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'network_transmitted', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
    ], { tabId: 'lan', setAggregated: true, label: 'LAN' });
    nicTabFactory.addTab('LAN utilization', [
      { metric: 'network_received_percent', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'network_transmitted_percent', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
    ], { tabId: 'lan-utilization', setAggregated: true, label: 'LAN utilization' });
    nicTabFactory.addTab('LAN dropped', [
      { metric: 'network_received_dropped', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'network_transmitted_dropped', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
    ], { tabId: 'lan-dropped', setAggregated: true, label: 'LAN dropped' });

    const disks = await this.objectItemsRepository.find({
      where: {
        subsystem: 'disk',
        parents: {
          parent: item.item_id
        }
      },
      relations: {
        parents: true
      }
    });

    const diskTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.OVIRT, 'disk', disks.map(disk => disk.item_id));
    diskTabFactory.addTab('IO', [
      { metric: 'disk_read_iops', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'disk_write_iops', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
    ], { tabId: 'io', setAggregated: true, label: 'Disk' });
    diskTabFactory.addTab('Data', [
      { metric: 'disk_read', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'disk_write', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
    ], { tabId: 'data', setAggregated: true, label: 'Disk' });
    diskTabFactory.addTab('Latency', [
      { metric: 'disk_read_latency', type: CHART_TYPE.line, stacked: false, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'disk_write_latency', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
    ], { tabId: 'latency', setAggregated: true, label: 'Disk' });

    // mapped volumes
    let mapping = await Mapping.getMappingTab(this.itemId);
    if (mapping) {
      extraTabs.push(mapping);
    }

    const tabs: Tab[] = [...extraTabs, ...vmTabFactory.getTabs(), ...nicTabFactory.getTabs(), ...diskTabFactory.getTabs()];

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OvirtCapacityPage extends OvirtPage {

  withItemId: boolean = true;

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      item_id: this.itemId,
    });

    let title = 'Storage Domain ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [];

    let storageDomains = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'storage_domain',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    tabs.push({
      title: 'Storage Domain',
      content:
        await new CapacityTableBuilder("ovirt-storage-domain-capacity", "storage_domain", this.request)
          .setItemLabel("Storage Domain")
          .addItems(storageDomains.map(i => i.item_id))
          .addDefaultMetrics()
          .addUrl()
          .addPrediction(true)
          .addGrowth()
          .addUsed()
          .generateContentWithPredictions(),
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OvirtStoragedomaintotalsPage extends OvirtSingleItemPage {
  subsystem: string = 'storage_domain';

  async getPage() {
    let title = 'Storage domains';

    // This page serves two entry points: the root "Storage Domains" link
    // (no item_id -> aggregate across all storage domains) and a single
    // storage domain's "Totals" link (item_id -> just that domain).
    let storageDomains = await this.objectItemsRepository.find({
      where: {
        item_id: this.itemId,
        hw_type: this.hwType,
        subsystem: 'storage_domain',
      },
      relations: {
        parents: true,
      },
    });
    let storageDomainIds = storageDomains.map(sd => sd.item_id);

    let disks = storageDomainIds.length ? await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'disk',
        parents: {
          parent: In(storageDomainIds)
        }
      },
      relations: {
        parents: true
      }
    }) : [];

    const diskTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.OVIRT, 'disk', disks.map(disk => disk.item_id));
    diskTabFactory.addTab('IO', [
      { metric: 'disk_read_iops', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'disk_write_iops', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
    ], { setAggregated: true, label: 'Disk' });
    diskTabFactory.addTab('Data', [
      { metric: 'disk_read', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'disk_write', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
    ], { setAggregated: true, label: 'Disk' });
    diskTabFactory.addTab('Latency', [
      { metric: 'disk_read_latency', type: CHART_TYPE.line, stacked: false, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'disk_write_latency', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
    ], { setAggregated: true, label: 'Disk' });

    const storageDomainTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.OVIRT, 'storage_domain', storageDomainIds);

    // Single storage domain -> combined used+free+total like the detail page;
    // multiple domains -> aggregated, used only (free is not shown in aggregate).
    if (storageDomainIds.length === 1) {
      storageDomainTabFactory.addTab('Capacity', [
        { metric: 'used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.data.capacity.used },
        { metric: 'capacity_free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.free },
        { metric: 'total', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.data.capacity.available },
      ]);
      storageDomainTabFactory.addTab('Capacity %', { metric: 'capacity_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });
    } else {
      storageDomainTabFactory.addTab('Capacity used', { metric: 'used', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'Storage Domain' });
      storageDomainTabFactory.addTab('Capacity used %', { metric: 'capacity_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'Storage Domain' });
    }

    diskTabFactory.addTab('Disk Capacity',
      { metric: 'size', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: 'Disk' },
    );

    diskTabFactory.addTab('Disk Capacity %',
      { metric: 'capacity_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
      { setAggregated: true, label: 'Disk' },
    );
    const diskCapacityPercentTab = diskTabFactory.getTabs()[diskTabFactory.getTabs().length - 1];
    diskCapacityPercentTab.content!.push(
      await Prediction.generatePredictionBox({
        item_id: this.itemId,
        metric: {
          ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, HwTypeKey.OVIRT, 'storage_domain', 'capacity_used_percent'),
          metric: 'capacity_used_percent',
          type: CHART_TYPE.line,
          stacked: false,
          order: 0,
        } as Metric,
        other_metrics: [],
        frequency: '1d',
        command: 'predict_capacity',
        interval: 'year',
        max: 100,
      }),
    );

    const tabs: Tab[] = [...diskTabFactory.getTabs(), ...storageDomainTabFactory.getTabs()];

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OvirtStoragedomainPage extends OvirtSingleItemPage {
  subsystem: string = 'storage_domain';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Storage domain ' + (item !== null ? item.label : this.itemId);

    let disks = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'disk',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });

    const diskTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.OVIRT, 'disk', disks.map(disk => disk.item_id));
    diskTabFactory.addTab('IO', [
      { metric: 'disk_read_iops', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'disk_write_iops', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
    ], { setAggregated: true, label: 'Disk' });
    diskTabFactory.addTab('Data', [
      { metric: 'disk_read', type: CHART_TYPE.area, stacked: true, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'disk_write', type: CHART_TYPE.area, stacked: true, order: 1, aggregate: METRIC_AGGREGATE.items },
    ], { setAggregated: true, label: 'Disk' });
    diskTabFactory.addTab('Latency', [
      { metric: 'disk_read_latency', type: CHART_TYPE.line, stacked: false, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'disk_write_latency', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
    ], { setAggregated: true, label: 'Disk' });

    const storageDomainTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.OVIRT, 'storage_domain', [this.itemId]);
    storageDomainTabFactory.addTab('Capacity', [
      { metric: 'used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.data.capacity.used },
      { metric: 'capacity_free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.free },
      { metric: 'total', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.data.capacity.available },
    ]);
    storageDomainTabFactory.addTab('Capacity %', { metric: 'capacity_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

    const tabs: Tab[] = [...diskTabFactory.getTabs(), ...storageDomainTabFactory.getTabs()];

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OvirtDiskcapacityPage extends OvirtSingleItemPage {
  subsystem: string = 'storage_domain';

  async getPage() {
    const disks = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'disk',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });

    const capacityTable = await new CapacityTableBuilder("ovirt-disk-capacity", "disk", this.request)
      .setItemLabel("Disk")
      .addItems(disks.map(disk => disk.item_id))
      .addMetric("capacity_total", "Total")
      .addMetric("size", "Used")
      .addMetric("capacity_free", "Free")
      .addUsed({ used: "size", total: "capacity_total" })
      .addTotal()
      .generateBox();

    this.page = new Page('Disk Capacity', [{
      title: 'Disk',
      content: [capacityTable],
    }]);
    return this.page;
  }
}

export class OvirtDiskPage extends OvirtSingleItemPage {
  subsystem: string = 'disk';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Disk ' + (item !== null ? item.label : this.itemId);

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.OVIRT, 'disk', [this.itemId]);

    tabFactory.addTab('IO', [
      { metric: 'disk_read_iops', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.iops.read },
      { metric: 'disk_write_iops', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.iops.write },
    ]);

    tabFactory.addTab('Data', [
      { metric: 'disk_read', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.data.throughput.read },
      { metric: 'disk_write', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.data.throughput.write },
    ]);

    tabFactory.addTab('Latency', [
      { metric: 'disk_read_latency', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.data.latency.read },
      { metric: 'disk_write_latency', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.data.latency.write },
    ]);

    tabFactory.addTab('Capacity', [
      { metric: 'size', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.data.capacity.used },
      { metric: 'capacity_free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.free },
      { metric: 'capacity_total', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.data.capacity.available },
    ]);

    tabFactory.addTab('Capacity %',
      { metric: 'capacity_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary },
    );

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class OvirtGlobalcapacityPage extends OvirtPage {

  async getPage() {
    const storageDomains = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'storage_domain',
      },
    });

    let tabs: Tab[] = [];

    tabs.push({
      title: 'Storage Domain',
      content:
        await new CapacityTableBuilder("ovirt-storage", "storage_domain", this.request)
          .setItemLabel("Storage Domain")
          .addItems(storageDomains.map(domain => domain.item_id))
          .addDefaultMetrics()
          .addUrl()
          .addPrediction(true)
          .addGrowth()
          .addUsed()
          .addTotal()
          .generateContentWithPredictions()
    });
    this.page = new Page("Capacity", tabs);

    return this.page;
  }
}
// getAdvisorTableOvirt

export class OvirtAdvisorPage extends OvirtPage {
  advisor = new Advisor(this.hwType);

  async getPage() {
    return this.advisor.getPage('vm');
  }

  async getTab(tabName: string): Promise<Tab> {
    return await this.advisor.getTab(tabName, this.request, this.objectItemsRepository);
  }
}

export class OvirtTopologyPage extends OvirtPage {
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

export class OvirtLogsPage extends OvirtPage {
  async getPage() {
    return LogWrapper.generateOsAgentLogPage(this.hwType);
  }
}
