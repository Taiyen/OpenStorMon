import { In } from 'typeorm';
import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE, UNIT_PREFIX } from '@xormon/common/constants/pageResponse.constants';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@xormon/common/menuResponse.dto';
import { ChartType, FourGraphBox, Metric, MetricAggregate, Page, Tab, TextBox } from '@xormon/common/pageResponse.dto';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { Color } from '@const/color.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';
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

export class OvirtTopPage extends OvirtPage {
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
    const hostTable = new ConfigurationTable(hosts.map(item => item.item_id), ['fqdn_or_ip', 'memory_size', 'swap_size', 'cpu_model', 'cpu_speed', 'number_of_cores', 'number_of_sockets', 'host_os', 'kernel_version', 'kvm_version', 'threads_per_core', 'hardware_product_name', 'hardware_serial_number'], ['datacenter', 'cluster']);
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
    const vmTable = new ConfigurationTable(vms.map(item => item.item_id), ['power_state', 'status', 'vm_type', 'memory_size', 'cpu_per_socket', 'number_of_sockets', 'operating_system'], ['datacenter', 'cluster']);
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
    const storageDomainTable = new ConfigurationTable(storageDomains.map(item => item.item_id), ['total_disk_size', 'free_disk_size', 'used_disk_size'], ['datacenter']);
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
    const diskTable = new ConfigurationTable(disks.map(item => item.item_id), ['vm_disk_size'], ['datacenter', 'storage_domain', 'vm']);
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
    menuItems.push(new MenuLink('Advisor', this.hwType + '/advisor', 'advisor'));
    menuItems.push(new MenuLink('Capacity', this.hwType + '/global-capacity', 'capacity'));
    menuItems.push(new MenuLink('Storage Domains', this.hwType + '/storage-domain-totals', 'storage-domain-totals'));
    menuItems.push(new MenuLink('VM TOP', this.hwType + '/top', 'top'));
    menuItems.push(new MenuLink('Overview', this.hwType + '/overview', 'overview'));
    menuItems.push(new MenuLink('Topology', this.hwType + '/topology', 'topology'));

    if (await LogWrapper.checkOsAgentLogPage(this.hwType)) {
      menuItems.push(new MenuLink(LogWrapper.LOG_PAGE_TITLE, this.hwType + '/logs', 'logs'));
    }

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

    let tabs: Tab[] = [];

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

    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('host', 'cpu_utilization_cores')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: hosts.map(host => host.item_id),
          aggregated: true,
          label: 'Host',
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'CPU %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('host', 'cpu_utilization_percent')
              .getAggrGraph(CHART_TYPE.line, false, 0)
          ],
          uuids: hosts.map(host => host.item_id),
          aggregated: true,
          label: 'Host',
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Memory Used',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('host', 'used_mem')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: hosts.map(host => host.item_id),
          aggregated: true,
          label: 'Host',
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Memory Free',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('host', 'free_mem')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: hosts.map(host => host.item_id),
          aggregated: true,
          label: 'Host',
        } as FourGraphBox,
      ],
    });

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

    tabs.push({
      title: 'VM CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('vm', 'cpu_utilization_cores')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: vms.map(vm => vm.item_id),
          aggregated: true,
          label: 'VM',
          parent: {
            label: 'Host',
            subsystem: 'host'
          }
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'VM CPU %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('vm', 'cpu_utilization_percent')
              .getAggrGraph(CHART_TYPE.line, false, 0)
          ],
          uuids: vms.map(vm => vm.item_id),
          aggregated: true,
          label: 'VM',
          parent: {
            label: 'Host',
            subsystem: 'host'
          }
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'VM Memory Used',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('vm', 'used_mem')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: vms.map(vm => vm.item_id),
          aggregated: true,
          label: 'VM',
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'VM Memory Free',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('vm', 'free_mem')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: vms.map(vm => vm.item_id),
          aggregated: true,
          label: 'VM',
        } as FourGraphBox,
      ],
    });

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

    tabs.push({
      title: "LAN",
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric("host_nic", "network_received").getAggrGraph(CHART_TYPE.area, true, -1),
            new OvirtMetrics.Metric("host_nic", "network_transmitted").getAggrGraph(CHART_TYPE.area, true, 1),
          ],
          parent: { label: 'Host', subsystem: 'host' },
          uuids: nics.map(nic => nic.item_id),
          aggregated: true,
          label: 'LAN',
        } as FourGraphBox,
      ],
    });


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

    let tabs: Tab[] = [];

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

    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('host', 'cpu_utilization_cores')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: hosts.map(host => host.item_id),
          aggregated: true,
          label: 'Host',
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'CPU %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('host', 'cpu_utilization_percent')
              .getAggrGraph(CHART_TYPE.line, false, 0)
          ],
          uuids: hosts.map(host => host.item_id),
          aggregated: true,
          label: 'Host',
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Memory Used',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('host', 'used_mem')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: hosts.map(host => host.item_id),
          aggregated: true,
          label: 'Host',
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Memory Free',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('host', 'free_mem')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: hosts.map(host => host.item_id),
          aggregated: true,
          label: 'Host',
        } as FourGraphBox,
      ],
    });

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

    tabs.push({
      title: 'VM CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('vm', 'cpu_utilization_cores')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: vms.map(vm => vm.item_id),
          aggregated: true,
          label: 'VM',
          parent: {
            label: 'Host',
            subsystem: 'host'
          }
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'VM CPU %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('vm', 'cpu_utilization_percent')
              .getAggrGraph(CHART_TYPE.line, false, 0)
          ],
          uuids: vms.map(vm => vm.item_id),
          aggregated: true,
          label: 'VM',
          parent: {
            label: 'Host',
            subsystem: 'host'
          }
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'VM Memory Used',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('vm', 'used_mem')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: vms.map(vm => vm.item_id),
          aggregated: true,
          label: 'VM',
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'VM Memory Free',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('vm', 'free_mem')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: vms.map(vm => vm.item_id),
          aggregated: true,
          label: 'VM',
        } as FourGraphBox,
      ],
    });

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

    // Single storage domain -> combined used+free+total like the detail page;
    // multiple domains -> aggregated, used only (free is not shown in aggregate).
    if (storageDomainIds.length === 1) {
      tabs.push({
        title: 'Capacity',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new OvirtMetrics.Metric('storage_domain', 'used')
                .getGraph(CHART_TYPE.area, true, 0, Color.metric.data.capacity.used),
              new OvirtMetrics.Metric('storage_domain', 'capacity_free')
                .getGraph(CHART_TYPE.area, true, 1, Color.metric.data.capacity.free),
              new OvirtMetrics.Metric('storage_domain', 'total')
                .getGraph(CHART_TYPE.line, false, 2, Color.metric.data.capacity.available),
            ],
            uuids: storageDomainIds,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Capacity %',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new OvirtMetrics.Metric('storage_domain', 'capacity_used_percent')
                .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary),
            ],
            uuids: storageDomainIds,
          } as FourGraphBox,
        ],
      });
    } else {
      tabs.push({
        title: 'Capacity used',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new OvirtMetrics.Metric('storage_domain', 'used')
                .getAggrGraph(CHART_TYPE.area, true, 0),
            ],
            uuids: storageDomainIds,
            aggregated: true,
            label: 'Storage Domain',
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Capacity used %',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new OvirtMetrics.Metric('storage_domain', 'capacity_used_percent')
                .getAggrGraph(CHART_TYPE.line, false, 0),
            ],
            uuids: storageDomainIds,
            aggregated: true,
            label: 'Storage Domain',
          } as FourGraphBox,
        ],
      });
    }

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

    let tabs: Tab[] = [];

    const summary = await (new Summary(this.itemId, this.request)).gen();
    if (summary) {
      tabs.push(summary);
    }

    const metricsWrapper = await (new MetricsWrapper(['cpu_cores'], [this.itemId])).getLastDailyValuesFromTable();
    const maxCpuCore = metricsWrapper[this.itemId]?.['cpu_cores'];

    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('host', 'cpu_cores')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.available),
            new OvirtMetrics.Metric('host', 'cpu_utilization_cores')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)
          ],
          uuids: [item.item_id],
        } as FourGraphBox,
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new OvirtMetrics.Metric('host', 'cpu_utilization_cores').getGraph(CHART_TYPE.line, false, 0, Color.palette.redDark),
          other_metrics: [],
          frequency: '6h',
          command: 'predict_cpu',
          interval: 'year',
          max: maxCpuCore,
        }),
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new OvirtMetrics.Metric('host', 'cpu_utilization_cores').getGraph(CHART_TYPE.line, false, 0, Color.palette.redDark),
          other_metrics: [],
          frequency: '5m',
          command: 'predict_cpu',
          interval: 'month',
          max: maxCpuCore,
        }),
      ],
    });

    tabs.push({
      title: 'CPU max',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('host', 'cpu_cores')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.available),
            new OvirtMetrics.Metric('host', 'cpu_utilization_cores_max')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)
          ],
          uuids: [item.item_id],
        } as FourGraphBox,
      ],
      help: cpu_peak_help,
    });

    tabs.push({
      title: 'CPU %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('host', 'cpu_utilization_percent')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)
          ],
          uuids: [item.item_id],
        } as FourGraphBox,
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new OvirtMetrics.Metric('host', 'cpu_utilization_percent')
            .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used),
          other_metrics: [],
          frequency: '6h',
          command: 'predict_cpu',
          interval: 'year',
          max: 100
        }),
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new OvirtMetrics.Metric('host', 'cpu_utilization_percent')
            .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used),
          other_metrics: [],
          frequency: '5m',
          command: 'predict_cpu',
          interval: 'month',
          max: 100
        }),
      ],
    });

    tabs.push({
      title: 'CPU % max',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('host', 'cpu_utilization_percent_max')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)
          ],
          uuids: [item.item_id],
        } as FourGraphBox,
      ],
      help: cpu_peak_help,
    });

    tabs.push({
      title: 'Memory',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('host', 'used_mem')
              .getGraph(CHART_TYPE.area, true, 1, Color.metric.memory.used),
            new OvirtMetrics.Metric('host', 'free_mem')
              .getGraph(CHART_TYPE.area, true, 2, Color.metric.memory.free)
          ],
          uuids: [item.item_id],
        } as FourGraphBox,
      ],
    });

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

    tabs.push({
      title: 'VM CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('vm', 'cpu_utilization_cores')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: vms.map(vm => vm.item_id),
          aggregated: true,
          label: 'VM',
          parent: {
            label: 'Host',
            subsystem: 'host'
          }
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'VM CPU %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('vm', 'cpu_utilization_percent')
              .getAggrGraph(CHART_TYPE.line, false, 0)
          ],
          uuids: vms.map(vm => vm.item_id),
          aggregated: true,
          label: 'VM',
          parent: {
            label: 'Host',
            subsystem: 'host'
          }
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'VM Memory Used',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('vm', 'used_mem')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: vms.map(vm => vm.item_id),
          aggregated: true,
          label: 'VM',
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'VM Memory Free',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('vm', 'free_mem')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: vms.map(vm => vm.item_id),
          aggregated: true,
          label: 'VM',
        } as FourGraphBox,
      ],
    });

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


    tabs.push({
      title: "LAN",
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric("host_nic", "network_received").getAggrGraph(CHART_TYPE.area, true, -1),
            new OvirtMetrics.Metric("host_nic", "network_transmitted").getAggrGraph(CHART_TYPE.area, true, 1),
          ],
          uuids: nics.map(nic => nic.item_id),
          aggregated: true,
          label: 'LAN',
        } as FourGraphBox,
      ],
    });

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

    let tabs: Tab[] = [];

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

    tabs.push({
      title: 'LAN',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('host_nic', 'network_received')
              .getAggrGraph(CHART_TYPE.area, true, -1),
            new OvirtMetrics.Metric('host_nic', 'network_transmitted')
              .getAggrGraph(CHART_TYPE.area, true, 1)
          ],
          uuids: nics.map(nic => nic.item_id),
          aggregated: true,
          label: 'LAN',
        } as FourGraphBox,
      ],
    });

    this.page = new Page(title, tabs);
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

    let tabs: Tab[] = [];

    tabs.push({
      title: 'LAN',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('host_nic', 'network_received')
              .getGraph(CHART_TYPE.line, false, -1, Color.metric.network.throughput.read),
            new OvirtMetrics.Metric('host_nic', 'network_transmitted')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.network.throughput.write)
          ],
          uuids: [this.itemId]
        } as FourGraphBox,
      ],
    });

    this.page = new Page(title, tabs);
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

    let tabs: Tab[] = [];

    const summary = await (new Summary(this.itemId, this.request)).gen();
    if (summary) {
      tabs.push(summary);
    }

    const metricsWrapper = await (new MetricsWrapper(['cpu_cores'], [this.itemId])).getLastDailyValuesFromTable();
    const maxCpuCore = metricsWrapper[this.itemId]?.['cpu_cores'];

    tabs.push({
      title: 'CPU',
      content: [],
      subTabs: [{
        title: 'CPU',
        tabId: 'cpu',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new OvirtMetrics.Metric('vm', 'cpu_cores')
                .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.available),
              new OvirtMetrics.Metric('vm', 'cpu_utilization_cores')
                .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)
            ],
            uuids: [item.item_id],
          } as FourGraphBox,
          await Prediction.generatePredictionBox({
            item_id: this.itemId,
            metric: new OvirtMetrics.Metric('vm', 'cpu_utilization_cores').getGraph(CHART_TYPE.line, false, 0, Color.palette.redDark),
            other_metrics: [],
            frequency: '6h',
            command: 'predict_cpu',
            interval: 'year',
            max: maxCpuCore,
          }),
          await Prediction.generatePredictionBox({
            item_id: this.itemId,
            metric: new OvirtMetrics.Metric('vm', 'cpu_utilization_cores').getGraph(CHART_TYPE.line, false, 0, Color.palette.redDark),
            other_metrics: [],
            frequency: '5m',
            command: 'predict_cpu',
            interval: 'month',
            max: maxCpuCore,
          }),
        ],
      }, {
        title: 'CPU max',
        tabId: 'cpu-max',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new OvirtMetrics.Metric('vm', 'cpu_cores')
                .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.available),
              new OvirtMetrics.Metric('vm', 'cpu_utilization_cores_max')
                .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)
            ],
            uuids: [item.item_id],
          } as FourGraphBox,
        ],
        help: cpu_peak_help,
      }, {
        title: 'CPU %',
        tabId: 'cpu-percent',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new OvirtMetrics.Metric('vm', 'cpu_utilization_percent')
                .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)
            ],
            uuids: [item.item_id],
          } as FourGraphBox,
          await Prediction.generatePredictionBox({
            item_id: this.itemId,
            metric: new OvirtMetrics.Metric('vm', 'cpu_utilization_percent')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used),
            other_metrics: [],
            frequency: '6h',
            command: 'predict_vm',
            interval: 'year',
            max: 100
          }),
          await Prediction.generatePredictionBox({
            item_id: this.itemId,
            metric: new OvirtMetrics.Metric('vm', 'cpu_utilization_percent')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary),
            other_metrics: [],
            frequency: '5m',
            command: 'predict_vm',
            interval: 'month',
            max: 100
          }),
        ],
      }, {
        title: 'CPU % max',
        tabId: 'cpu-percent-max',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new OvirtMetrics.Metric('vm', 'cpu_utilization_percent_max')
                .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)
            ],
            uuids: [item.item_id],
          } as FourGraphBox,
        ],
        help: cpu_peak_help,
      }]
    });

    tabs.push({
      title: 'Memory',
      tabId: 'memory',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('vm', 'used_mem')
              .getGraph(CHART_TYPE.area, true, 1, Color.ovirt.metric.memory.used),
            new OvirtMetrics.Metric('vm', 'buffered_mem')
              .getGraph(CHART_TYPE.area, true, 2, Color.ovirt.metric.memory.buffered),
            new OvirtMetrics.Metric('vm', 'cached_mem')
              .getGraph(CHART_TYPE.area, true, 3, Color.ovirt.metric.memory.cached),
            new OvirtMetrics.Metric('vm', 'free_mem')
              .getGraph(CHART_TYPE.area, true, 4, Color.ovirt.metric.memory.free),
          ],
          uuids: [item.item_id],
        } as FourGraphBox,
      ],
    });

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

    tabs.push({
      title: 'LAN',
      tabId: 'lan',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('vm_nic', 'network_received')
              .getAggrGraph(CHART_TYPE.line, true, -1),
            new OvirtMetrics.Metric('vm_nic', 'network_transmitted')
              .getAggrGraph(CHART_TYPE.line, true, 1)
          ],
          uuids: nics.map(item => item.item_id),
          aggregated: true,
          label: 'LAN',
        } as FourGraphBox,
      ],
    });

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

    tabs.push({
      title: 'IO',
      tabId: 'io',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('disk', 'disk_read_iops')
              .getAggrGraph(CHART_TYPE.area, true, -1),
            new OvirtMetrics.Metric('disk', 'disk_write_iops')
              .getAggrGraph(CHART_TYPE.area, true, 1)
          ],
          uuids: disks.map(item => item.item_id),
          aggregated: true,
          label: 'Disk',
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Data',
      tabId: 'data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('disk', 'disk_read')
              .getAggrGraph(CHART_TYPE.area, true, -1),
            new OvirtMetrics.Metric('disk', 'disk_write')
              .getAggrGraph(CHART_TYPE.area, true, 1)
          ],
          uuids: disks.map(item => item.item_id),
          aggregated: true,
          label: 'Disk',
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Latency',
      tabId: 'latency',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('disk', 'disk_read_latency')
              .getAggrGraph(CHART_TYPE.line, false, -1),
            new OvirtMetrics.Metric('disk', 'disk_write_latency')
              .getAggrGraph(CHART_TYPE.line, false, 1)
          ],
          uuids: disks.map(item => item.item_id),
          aggregated: true,
          label: 'Disk',
        } as FourGraphBox,
      ],
    });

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

    let tabs: Tab[] = [];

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

    tabs.push({
      title: 'IO',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('disk', 'disk_read_iops')
              .getAggrGraph(CHART_TYPE.area, true, -1),
            new OvirtMetrics.Metric('disk', 'disk_write_iops')
              .getAggrGraph(CHART_TYPE.area, true, 1)
          ],
          uuids: disks.map(disk => disk.item_id),
          aggregated: true,
          label: 'Disk',
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('disk', 'disk_read')
              .getAggrGraph(CHART_TYPE.area, true, -1),
            new OvirtMetrics.Metric('disk', 'disk_write')
              .getAggrGraph(CHART_TYPE.area, true, 1)
          ],
          uuids: disks.map(disk => disk.item_id),
          aggregated: true,
          label: 'Disk',
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Latency',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('disk', 'disk_read_latency')
              .getAggrGraph(CHART_TYPE.line, false, -1),
            new OvirtMetrics.Metric('disk', 'disk_write_latency')
              .getAggrGraph(CHART_TYPE.line, false, 1)
          ],
          uuids: disks.map(disk => disk.item_id),
          aggregated: true,
          label: 'Disk',
        } as FourGraphBox,
      ],
    });

    // Single storage domain -> combined used+free+total like the detail page;
    // multiple domains -> aggregated, used only (free is not shown in aggregate).
    if (storageDomainIds.length === 1) {
      tabs.push({
        title: 'Capacity',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new OvirtMetrics.Metric('storage_domain', 'used')
                .getGraph(CHART_TYPE.area, true, 0, Color.metric.data.capacity.used),
              new OvirtMetrics.Metric('storage_domain', 'capacity_free')
                .getGraph(CHART_TYPE.area, true, 1, Color.metric.data.capacity.free),
              new OvirtMetrics.Metric('storage_domain', 'total')
                .getGraph(CHART_TYPE.line, false, 2, Color.metric.data.capacity.available),
            ],
            uuids: storageDomainIds,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Capacity %',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new OvirtMetrics.Metric('storage_domain', 'capacity_used_percent')
                .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary),
            ],
            uuids: storageDomainIds,
          } as FourGraphBox,
        ],
      });
    } else {
      tabs.push({
        title: 'Capacity used',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new OvirtMetrics.Metric('storage_domain', 'used')
                .getAggrGraph(CHART_TYPE.area, true, 0),
            ],
            uuids: storageDomainIds,
            aggregated: true,
            label: 'Storage Domain',
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Capacity used %',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new OvirtMetrics.Metric('storage_domain', 'capacity_used_percent')
                .getAggrGraph(CHART_TYPE.line, false, 0),
            ],
            uuids: storageDomainIds,
            aggregated: true,
            label: 'Storage Domain',
          } as FourGraphBox,
        ],
      });
    }

    tabs.push({
      title: 'Disk Capacity',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('disk', 'size')
              .getAggrGraph(CHART_TYPE.area, true, 0),
          ],
          uuids: disks.map(disk => disk.item_id),
          aggregated: true,
          label: 'Disk',
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Disk Capacity %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('disk', 'capacity_used_percent')
              .getAggrGraph(CHART_TYPE.line, false, 0),
          ],
          uuids: disks.map(disk => disk.item_id),
          aggregated: true,
          label: 'Disk',
        } as FourGraphBox,
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new OvirtMetrics.Metric('storage_domain', 'capacity_used_percent')
            .getGraph(CHART_TYPE.line, false, 0),
          other_metrics: [],
          frequency: '1d',
          command: 'predict_capacity',
          interval: 'year',
          max: 100,
        }),
      ],
    });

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

    let tabs: Tab[] = [];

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

    tabs.push({
      title: 'IO',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('disk', 'disk_read_iops')
              .getAggrGraph(CHART_TYPE.area, true, -1),
            new OvirtMetrics.Metric('disk', 'disk_write_iops')
              .getAggrGraph(CHART_TYPE.area, true, 1)
          ],
          uuids: disks.map(disk => disk.item_id),
          aggregated: true,
          label: 'Disk',
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('disk', 'disk_read')
              .getAggrGraph(CHART_TYPE.area, true, -1),
            new OvirtMetrics.Metric('disk', 'disk_write')
              .getAggrGraph(CHART_TYPE.area, true, 1)
          ],
          uuids: disks.map(disk => disk.item_id),
          aggregated: true,
          label: 'Disk',
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Latency',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('disk', 'disk_read_latency')
              .getAggrGraph(CHART_TYPE.line, false, -1),
            new OvirtMetrics.Metric('disk', 'disk_write_latency')
              .getAggrGraph(CHART_TYPE.line, false, 1)
          ],
          uuids: disks.map(disk => disk.item_id),
          aggregated: true,
          label: 'Disk',
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Capacity',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('storage_domain', 'used')
              .getGraph(CHART_TYPE.area, true, 0, Color.metric.data.capacity.used),
            new OvirtMetrics.Metric('storage_domain', 'capacity_free')
              .getGraph(CHART_TYPE.area, true, 1, Color.metric.data.capacity.free),
            new OvirtMetrics.Metric('storage_domain', 'total')
              .getGraph(CHART_TYPE.line, false, 2, Color.metric.data.capacity.available),
          ],
          uuids: [this.itemId]
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Capacity %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('storage_domain', 'capacity_used_percent')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary),
          ],
          uuids: [this.itemId],
        } as FourGraphBox,
      ],
    });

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

    let tabs: Tab[] = [];

    tabs.push({
      title: 'IO',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('disk', 'disk_read_iops')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.iops.read),
            new OvirtMetrics.Metric('disk', 'disk_write_iops')
              .getGraph(CHART_TYPE.line, false, -1, Color.metric.iops.write)
          ],
          uuids: [this.itemId]
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('disk', 'disk_read')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.throughput.read),
            new OvirtMetrics.Metric('disk', 'disk_write')
              .getGraph(CHART_TYPE.line, false, -1, Color.metric.data.throughput.write)
          ],
          uuids: [item.item_id],
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Latency',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('disk', 'disk_read_latency')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.latency.read),
            new OvirtMetrics.Metric('disk', 'disk_write_latency')
              .getGraph(CHART_TYPE.line, false, -1, Color.metric.data.latency.write)
          ],
          uuids: [this.itemId]
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Capacity',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('disk', 'size')
              .getGraph(CHART_TYPE.area, true, 0, Color.metric.data.capacity.used),
            new OvirtMetrics.Metric('disk', 'capacity_free')
              .getGraph(CHART_TYPE.area, true, 1, Color.metric.data.capacity.free),
            new OvirtMetrics.Metric('disk', 'capacity_total')
              .getGraph(CHART_TYPE.line, false, 2, Color.metric.data.capacity.available),
          ],
          uuids: [this.itemId]
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Capacity %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OvirtMetrics.Metric('disk', 'capacity_used_percent')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary),
          ],
          uuids: [this.itemId],
        } as FourGraphBox,
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OvirtMetrics {
  static Metric = class extends Metric {
    constructor(subsystem: string, metric: string) {
      super();
      this.metric = metric;

      const definition = MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, HwTypeKey.OVIRT, subsystem, metric);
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
