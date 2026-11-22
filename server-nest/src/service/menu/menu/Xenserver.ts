import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE, UNIT_PREFIX } from '@const/pageResponse.constants';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@dto/menuResponse.dto';
import { ChartType, FourGraphBox, GraphTableProperty, HtmlTextBox, Metric, MetricAggregate, Page, SunburstBox, SunburstItem, Tab, TextBox } from '@dto/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemRelation } from '@entity/itemRelation.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { User } from '@xormon/service/users/User';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { Item } from '@xormon/service/configuration/Item';
import { Color } from '@const/color.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants';
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { Request } from 'express';
import { In } from 'typeorm';
import { HealthStatus } from './HealthStatus';
import { Heatmap } from './Heatmap';
import { Mapping, MappingType } from './Mapping';
import { Overview } from './Overview';
import { Table } from './Table';
import { Top } from './Top';
import { URL } from './URL';
import { GraphBuilder } from './GraphBuilder';
import { ConfigurationTable } from './ConfigurationTable';
import { ConfigurationDetection } from '@xormon/service/configuration/ConfigurationDetection';
import { AbstractFolder, AbstractPage } from './AbstractMenu';
import { Summary } from './Summary';
import { CustomTop } from './CustomTop';
import { LogWrapper } from './LogWrapper';
import { Advisor, errorNoAvailablePerfData } from './Advisor';
import { CapacityTableBuilder } from "./CapacityTableBuilder";
import { Topology } from "./Topology";
import { TabFactory } from "./TabFactory";

// menu folders
export class XenserverFolder extends AbstractFolder {
  hwType: string = 'xenserver';
  children?: Array<MenuItem>;

  objectItemsRepository = getDataSource().getRepository(ObjectItem);
  itemRelationsRepository = getDataSource().getRepository(ItemRelation);

  async getChildren(): Promise<Array<MenuItem>> {
    return null;
  }
}

export class XenserverSubsystemFolder extends XenserverFolder {
  subsystem: string;
  itemId: string;

  constructor(itemId?: string) {
    super();
    if (itemId !== null) {
      //console.log('itemId: ', itemId)
      this.itemId = itemId;
    }
  }
}

export class XenserverRootFolder extends AbstractFolder {
  hwType = 'xenserver';

  async getChildren() {
    let menuItems = [];
    menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
    menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration', 'configuration'));
    menuItems.push(new MenuLink('Capacity', this.hwType + '/global-capacity', 'capacity'));
    menuItems.push(new MenuLink('Topology', this.hwType + '/topology', 'topology'));
    //menuItems.push(new MenuLink('Health Status', this.hwType + '/health-status', 'health-status'));
    menuItems.push(new MenuLink('VM TOP', this.hwType + '/top', 'top'));
    menuItems.push(new MenuLink('Performance View', this.hwType + '/vm-performance', 'vm-performance'));
    menuItems.push(new MenuFolder('Totals', this.hwType + '/totals', this.hwType, 'totals', null, XenserverTotalsFolder));


    let subsystemPool = 'pool';
    let pools = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: subsystemPool,
    });
    pools.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    for (let item of pools) {
      let path = this.hwType + '/' + subsystemPool + '?ids=' + item.item_id;
      menuItems.push(new MenuFolder(item.label, path, this.hwType, subsystemPool, item.item_id, XenserverPoolFolder));
    }

    return menuItems;
  }
}



export class XenserverPage extends AbstractPage {
  hwType: string = 'xenserver';
  withItemId: boolean = true;
  rootFolder: Newable<AbstractFolder> = XenserverRootFolder;

  objectItemsRepository = getDataSource().getRepository(ObjectItem);
  itemRelationsRepository = getDataSource().getRepository(ItemRelation);
}

export class XenserverConfigurationPage extends XenserverPage {
  title: string = 'Configuration';

  async getPage() {
    let title = 'Configuration';
    let tabs: Tab[] = [];

    // Hosts
    let hosts = await this.objectItemsRepository.find({
      where: {
        hw_type: 'xenserver',
        subsystem: 'host'
      }
    });

    // ACL filter
    hosts = await ACLCheck.filterObjectItemsWithRequest(this.request, hosts);

    const hostTable = new ConfigurationTable(hosts.map(host => host.item_id),
      ['ip_address', 'memory_actual', 'cpu_count', 'socket_count', 'cpu_model', 'xen_version'],
      ['pool']
    );
    hostTable.setAcl(this.request);
    hostTable.setItemLabel('Host');
    hostTable.sortByColumn(0, 'desc', true);

    tabs.push({
      title: 'Host',
      content: [await hostTable.generate()]
    });

    // VMs
    let vms = await this.objectItemsRepository.find({
      where: {
        hw_type: 'xenserver',
        subsystem: 'vm'
      }
    });

    // ACL filter
    vms = await ACLCheck.filterObjectItemsWithRequest(this.request, vms);

    const vmTable = new ConfigurationTable(vms.map(vm => vm.item_id),
      ['power_state_vm', 'ip_address', 'memory_actual', 'vcpu_number', 'vcpu_at_startup', 'vcpu_max', 'os'],
      ['pool', 'host']
    );
    vmTable.setAcl(this.request);
    vmTable.setItemLabel('VM');
    vmTable.sortByColumn(0, 'desc', true);

    tabs.push({
      title: 'VM',
      content: [await vmTable.generate()]
    });

    // Storage – custom table to support shared storage with multiple host parents
    let storages: any = await this.objectItemsRepository.find({
      where: {
        hw_type: 'xenserver',
        subsystem: 'storage',
      },
      relations: {
        properties: true,
        parents: true
      }
    });

    // Filter out internal/system storage types that are not useful for the user.
    // udev = local device passthrough, tmpfs = temporary in-memory,
    // xenserver-tools = built-in tools ISO repository.
    const hiddenSrTypes = ['udev', 'tmpfs', 'xenserver-tools'];
    const filteredStorages = storages.filter(storageItem => {
      const typeProp = storageItem.properties.find(
        (prop) => prop.property_name === 'type'
      );
      return !hiddenSrTypes.includes(typeProp?.property_value);
    });

    // ACL filter
    const aclFilteredStorages = await ACLCheck.filterObjectItemsWithRequest(this.request, filteredStorages);

    if (aclFilteredStorages.length > 0) {
      // Resolve all parent object items (host parents)
      const parentIds = new Set<string>();
      for (const sr of aclFilteredStorages) {
        if (sr.parents) {
          for (const rel of sr.parents) {
            parentIds.add(rel.parent);
          }
        }
      }
      const parentItems = parentIds.size > 0
        ? await this.objectItemsRepository.findBy({ item_id: In(Array.from(parentIds)) })
        : [];
      const parentMap: Record<string, ObjectItem> = {};
      for (const p of parentItems) {
        parentMap[p.item_id] = p;
      }

      const storageTable = new Table()
        .addHeader({ value: 'Storage' })
        .addHeader({ value: 'Pool' })
        .addHeader({ value: 'Hosts' })
        .addHeader({ value: 'Type' })
        .addHeader({ value: 'Shared' })
        .addHeader({ value: 'Physical Usage', unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, number: true, decimal: 0 })
        .addHeader({ value: 'Physical Size', unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, number: true, decimal: 0 })
        .addHeader({ value: 'Virtual Allocation', unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, number: true, decimal: 0 })
        .addHeader({ value: 'Volume ID (SCSIid)' });

      for (const sr of aclFilteredStorages) {
        const props: Record<string, string> = {};
        if (sr.properties) {
          for (const prop of sr.properties) {
            props[prop.property_name] = prop.property_value;
          }
        }

        // Find all host parents for this storage
        const hostParents = (sr.parents || [])
          .map(rel => parentMap[rel.parent])
          .filter(p => p && p.subsystem === 'host');

        // Sort host parents alphabetically and collect labels/URLs as arrays for a single row
        const sortedHostParents = hostParents.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
        const hostLabels = sortedHostParents.length > 0 ? sortedHostParents.map(h => h.label) : [' '];
        const hostUrls = sortedHostParents.length > 0 ? sortedHostParents.map(h => URL.generate('xenserver', 'host', h.item_id)) : [undefined];
        const poolParent = (sr.parents || [])
          .map(rel => parentMap[rel.parent])
          .find(p => p && p.subsystem === 'pool');

        storageTable.addRow([
          { order: 0, value: sr.label, url: URL.generate('xenserver', 'storage', sr.item_id) },
          { order: 1, value: poolParent ? poolParent.label : ' ', url: poolParent ? URL.generate('xenserver', 'pool', poolParent.item_id) : undefined },
          { order: 2, value: hostLabels, url: hostUrls },
          { order: 3, value: props['type'] ?? null },
          { order: 4, value: props['shared'] ?? null },
          { order: 5, value: props['physical_utilisation'] ? +props['physical_utilisation'] : null },
          { order: 6, value: props['physical_size'] ? +props['physical_size'] : null },
          { order: 7, value: props['virtual_allocation'] ? +props['virtual_allocation'] : null },
          { order: 8, value: props['scsi_id'] ?? null },
        ]);
      }

      storageTable.sortByIndex(0, false, true);

      tabs.push({
        title: 'Storage',
        content: [storageTable.generateBox()]
      });
    } else {
      tabs.push({
        title: 'Storage',
        content: [{ type: BOX_TYPE.TextBox, text: 'No storage items found' } as TextBox]
      });
    }

    // Volumes – custom table to support multiple VM parents per volume
    let volumes: any = await this.objectItemsRepository.find({
      where: {
        hw_type: 'xenserver',
        subsystem: 'volume',
      },
      relations: {
        properties: true,
        parents: true
      }
    });

    // ACL filter
    volumes = await ACLCheck.filterObjectItemsWithRequest(this.request, volumes);

    if (volumes.length > 0) {
      // Resolve all parent object items (storage + vm)
      const parentIds = new Set<string>();
      for (const vol of volumes) {
        if (vol.parents) {
          for (const rel of vol.parents) {
            parentIds.add(rel.parent);
          }
        }
      }
      const parentItems = parentIds.size > 0
        ? await this.objectItemsRepository.findBy({ item_id: In(Array.from(parentIds)) })
        : [];
      const parentMap: Record<string, ObjectItem> = {};
      for (const p of parentItems) {
        parentMap[p.item_id] = p;
      }

      const volumeTable = new Table()
        .addHeader({ value: 'Volume' })
        .addHeader({ value: 'Storage' })
        .addHeader({ value: 'VM' })
        .addHeader({ value: 'Virtual Size', unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, number: true, decimal: 0 })
        .addHeader({ value: 'Physical Utilisation', unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, number: true, decimal: 0 })
        .addHeader({ value: 'Sharable' })
        .addHeader({ value: 'Read Only' });

      for (const vol of volumes) {
        const props: Record<string, string> = {};
        if (vol.properties) {
          for (const prop of vol.properties) {
            props[prop.property_name] = prop.property_value;
          }
        }

        // Find storage parent
        const storageParents = (vol.parents || [])
          .map(rel => parentMap[rel.parent])
          .filter(p => p && p.subsystem === 'storage');
        const storage = storageParents[0];

        // Find all VM parents (volume can be attached to multiple VMs)
        const vmParents = (vol.parents || [])
          .map(rel => parentMap[rel.parent])
          .filter(p => p && p.subsystem === 'vm');

        const vmValues = vmParents.length > 0 ? vmParents.map(vm => vm.label) : [' '];
        const vmUrls = vmParents.length > 0 ? vmParents.map(vm => URL.generate('xenserver', 'vm', vm.item_id)) : [undefined];

        volumeTable.addRow([
          { order: 0, value: vol.label },
          { order: 1, value: storage ? storage.label : ' ', url: storage ? URL.generate('xenserver', 'storage', storage.item_id) : undefined },
          { order: 2, value: vmValues, url: vmUrls },
          { order: 3, value: props['virtual_size'] ? +props['virtual_size'] : null },
          { order: 4, value: props['physical_utilisation'] ? +props['physical_utilisation'] : null },
          { order: 5, value: props['sharable'] ?? null },
          { order: 6, value: props['read_only'] ?? null },
        ]);
      }

      volumeTable.sortByIndex(0, false, true);

      tabs.push({
        title: 'Volume',
        content: [volumeTable.generateBox()]
      });
    } else {
      tabs.push({
        title: 'Volume',
        content: [{ type: BOX_TYPE.TextBox, text: 'No volumes found' } as TextBox]
      });
    }

    // LAN
    // LAN
    let interfaces = await this.objectItemsRepository.find({
      where: {
        hw_type: 'xenserver',
        subsystem: 'lan'
      }
    });

    interfaces = await ACLCheck.filterObjectItemsWithRequest(this.request, interfaces);

    const lanTable = new ConfigurationTable(interfaces.map(pif => pif.item_id),
      ['mac_address', 'ip_address', 'netmask', 'gateway', 'vlan_id',
        'nic_type', 'speed', 'duplex', 'mtu', 'management', 'attached', 'device_name'],
      ['pool', 'host']
    );
    lanTable.setAcl(this.request);
    lanTable.setItemLabel('Interface');
    lanTable.disableItemUrl();
    lanTable.setFilterEmpty();
    lanTable.sortByColumn(0, 'desc', true);

    tabs.push({
      title: 'LAN',
      content: [await lanTable.generate()]
    });

    tabs.push({
      title: 'CFG Changes',
      content: [
        ConfigurationDetection.genConfigurationChangesBox('xenserver')
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class XenserverTopologyPage extends XenserverPage {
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

export class XenserverHeatmapPage extends XenserverPage {
  title: string = 'Heatmap';

  async getPage() {
    let title = 'Heatmap';

    let tabs: Tab[] = [];

    tabs.push({
      title: 'Host',
      content:
        Object.values(await new Heatmap('xenserver', 'host', true)
          .virtHeatmapBox(this.request))
      ,
    });

    // Host table
    let hostTable = new Table()
      .addHeader({ value: 'Host' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true })
      .addHeader({ value: 'Memory', unit: UNIT.percent, number: true });

    let hosts = await this.objectItemsRepository.find({
      where: {
        hw_type: 'xenserver',
        subsystem: 'host'
      },
      relations: {
        heatmaps: true,
      }
    });

    // ACL filter
    hosts = await ACLCheck.filterObjectItemsWithRequest(this.request, hosts);

    for (const host of hosts) {
      const cpu = host.heatmaps.find(heatmap => heatmap.metric === 'cpu_utilization_percent');
      const memory = host.heatmaps.find(heatmap => heatmap.metric === 'memory_used');
      hostTable.addRow([
        { order: 0, value: host.label, url: URL.generate('xenserver', 'host', host.item_id) },
        { order: 1, value: cpu ? cpu.value : null },
        { order: 2, value: memory ? memory.value : null },
      ]);
    }

    hostTable.sortByIndex(1);
    hostTable.setBoxExport("xenserver-host-heatmap");

    tabs.push({
      title: 'Host table',
      content: [hostTable.generateBox()],
    });

    tabs.push({
      title: 'VM',
      content:
        Object.values(await new Heatmap('xenserver', 'vm', true)
          .virtHeatmapBox(this.request))
      ,
    });

    // VM table
    let vmTable = new Table()
      .addHeader({ value: 'VM' })
      .addHeader({ value: 'Host' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true })
      .addHeader({ value: 'Memory', unit: UNIT.percent, number: true });

    let vms = await this.objectItemsRepository.find({
      where: {
        hw_type: 'xenserver',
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
      const host = vm.parents.find(parent => parent._parent.subsystem === 'host');
      const cpu = vm.heatmaps.find(heatmap => heatmap.metric === 'cpu_utilization_percent');
      const memory = vm.heatmaps.find(heatmap => heatmap.metric === 'memory_used');
      vmTable.addRow([
        { order: 0, value: vm.label, url: URL.generate('xenserver', 'vm', vm.item_id) },
        { order: 1, value: host ? host._parent.label : 'undefined', url: host ? URL.generate('xenserver', 'host', host.parent) : undefined },
        { order: 2, value: cpu ? cpu.value : null },
        { order: 3, value: memory ? memory.value : null },
      ]);
    }

    vmTable.sortByIndex(2);
    vmTable.setBoxExport("xenserver-vm-heatmap");

    tabs.push({
      title: 'VM table',
      content: [vmTable.generateBox()],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class XenserverTopPage extends XenserverPage {
  title: string = 'VM TOP';

  async getPage() {
    const top = new Top();
    top.setSubsystem('xenserver', 'vm');
    top.setParentSubsystem('pool');
    top.setAcl(this.request);

    const tabs = await top.genTabs();

    const customTop = CustomTop.generateRequestBox(
      this.hwType,
      'vm',
      undefined,
      ['pool'],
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

export class XenserverOverviewPage extends XenserverPage {
  title: string = 'Overview';

  async getPage() {
    let title = 'Overview';
    let tabs: Tab[] = [];

    /* const overview = new Overview('proxmox');
    let nodes = await this.objectItemsRepository.findBy({ hw_type: HwTypeKey.PROXMOX, subsystem: 'node' });

    // ACL filter
    nodes = await ACLCheck.filterObjectItemsWithRequest(this.request, nodes);

    overview.addCategory('Node', nodes.map(item => {
      return {
        label: item.label,
        item_id: item.item_id
      }
    }))

    tabs.push({
      title: 'Node',
      content: [
        overview.form()
      ],
    }); */

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class XenserverPoolFolder extends XenserverSubsystemFolder {
  subsystem: string = 'pool';

  async getChildren() {
    let menuItems = [];
    // menuItems.push(new MenuLink('Health Status', this.hwType + '/health-status?item_id=' + this.itemId, 'healthstatus', this.itemId));
    let subsystems = ['Host', 'VM', 'Storage'];
    let subsystemClasses = {
      'Host': XenserverHostFolder,
      'VM': XenserverVmFolder,
      'Storage': XenserverStorageFolder,
    };
    this.children = menuItems;

    menuItems.push(
      new MenuFolder('Totals', this.hwType + '/pool-totals' + (this.itemId !== null ? '?ids=' + this.itemId : ''), this.hwType, 'pool-totals', this.itemId, XenserverPooltotalsFolder)
    );
    menuItems.push(new MenuLink('Capacity', this.hwType + '/capacity' + '?item_id=' + this.itemId, 'storage-capacity', this.itemId));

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

    return menuItems;
  }
}

export class XenserverChildSubsystemFolder extends XenserverSubsystemFolder {
  async getChildren() {
    let menuItems = [];

    //menuItems.push(new MenuLink('Capacity', this.hwType + '/capacity' + '?item_id=' + this.itemId, 'storage-capacity', this.itemId));
    const whereClause: any = {
      hw_type: this.hwType,
      subsystem: this.subsystem
    };
    if (this.itemId) {
      whereClause.parents = { parent: this.itemId.toString() };
    }
    let items = await this.objectItemsRepository.find({
      relations: {
        parents: true
      }, where: whereClause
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

export class XenserverHostFolder extends XenserverChildSubsystemFolder {
  subsystem: string = 'host';
}

export class XenserverVmFolder extends XenserverChildSubsystemFolder {
  subsystem: string = 'vm';
}

export class XenserverStorageFolder extends XenserverChildSubsystemFolder {
  subsystem: string = 'storage';

  async getChildren() {
    let menuItems = [];

    const items = await this.objectItemsRepository.find({
      relations: {
        parents: {
          _parent: true,
        },
        properties: true,
      },
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
      },
    });

    const filteredItems = this.itemId
      ? items.filter(item => (item.parents || []).some(rel => rel.parent === this.itemId))
      : items;

    filteredItems.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (const item of filteredItems) {
      const path = this.hwType + '/' + this.subsystem + '?item_id=' + item.item_id;

      const props: Record<string, string> = {};
      for (const prop of item.properties || []) {
        props[prop.property_name] = prop.property_value;
      }

      const isShared = String(props['shared']).toLowerCase() === 'true';
      const hostParents = (item.parents || [])
        .map(rel => rel._parent)
        .filter(parent => parent && parent.subsystem === 'host');
      const hostParent = hostParents[0];

      const menuLabel = isShared
        /* ? `${item.label} (shared, ${hostParents.length} hosts)` */
        ? `${item.label}`
        : (hostParent?.label ? `${item.label} (${hostParent.label})` : item.label);

      menuItems.push(new MenuLink(menuLabel, path, this.subsystem, item.item_id));
    }

    this.children = menuItems;

    return menuItems;
  }
}

export class XenserverPooltotalsFolder extends XenserverSubsystemFolder {
  subsystem: string = 'pool';

  async getChildren() {
    let menuItems = [];
    const subsystems = ['Host', 'VM', 'Storage'];

    for (const childSubsystem of subsystems) {
      const childSubsystemCheck = await this.objectItemsRepository.findOneBy({
        hw_type: this.hwType,
        subsystem: childSubsystem.toLowerCase(),
      });
      if (childSubsystemCheck) {
        menuItems.push(
          new MenuLink(
            childSubsystem,
            this.hwType + '/' + this.subsystem + '-' + childSubsystem.toLowerCase() + '-totals' + (this.itemId !== null ? '?item_id=' + this.itemId : ''),
            childSubsystem.toLowerCase() + '-totals',
            this.itemId,
            childSubsystem === 'Host' ? true : undefined
          )
        );
      }
    }

    return menuItems;
  }
}

export class XenserverTotalsFolder extends XenserverFolder {
  async getChildren() {
    let menuItems = [];
    const subsystems = ['Host', 'VM', 'Storage'];

    for (const childSubsystem of subsystems) {
      const childSubsystemCheck = await this.objectItemsRepository.findOneBy({
        hw_type: this.hwType,
        subsystem: childSubsystem.toLowerCase(),
      });
      if (childSubsystemCheck) {
        menuItems.push(
          new MenuLink(
            childSubsystem,
            this.hwType + '/totals-' + childSubsystem.toLowerCase(),
            'totals-' + childSubsystem.toLowerCase(),
            undefined,
            childSubsystem === 'Host' ? true : undefined
          )
        );
      }
    }

    return menuItems;
  }
}

export class XenserverHostPage extends XenserverPage {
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

    let child_vms = [];
    let vms = await this.objectItemsRepository.findBy({ hw_type: this.hwType, subsystem: 'vm' });

    // ACL filter – ensure VMs respect user permissions
    vms = await ACLCheck.filterObjectItemsWithRequest(this.request, vms);

    for (let vm of vms) {
      child_vms.push(vm.item_id);
    }

    let items = [];
    let itemRelations = await this.itemRelationsRepository.findBy({ parent: this.itemId, child: In(child_vms) });
    for (let relation of itemRelations) {
      items.push(relation.child);
    }

    const metricsWrapper = await (new MetricsWrapper(['cpu_cores'], [this.itemId])).getLastDailyValuesFromTable();
    const maxCpu = metricsWrapper[this.itemId]?.['cpu_cores'];

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.XENSERVER, 'host', [this.itemId]);

    await tabFactory.addTabWithPredictions(
      'CPU',
      [
        { metric: 'cpu_utilization_cores', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.used },
        { metric: 'cpu_cores', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.total },
      ],
      [
        { command: 'predict_cpu', frequency: '20m', interval: 'month', max: maxCpu },
        { command: 'predict_cpu', frequency: '6h', interval: 'year', max: maxCpu },
      ],
    );

    tabFactory.addTab('CPU %', { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

    tabFactory.addTab('Memory', [
      { metric: 'memory_free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.memory.free },
      { metric: 'memory_used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.memory.used },
    ]);

    tabFactory.addTab('Memory Used %', { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.memory.used });

    tabFactory.addTab('LAN', [
      { metric: 'netin', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.network.throughput.read },
      { metric: 'netout', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.network.throughput.write },
    ]);

    const vmTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.XENSERVER, 'vm', items);
    vmTabFactory.addTab('VM CPU', { metric: 'cpu_utilization_cores', type: CHART_TYPE.area, stacked: true, order: 0 }, { setAggregated: true });
    vmTabFactory.addTab('VM CPU %', { metric: 'cpu_utilization_percent', type: CHART_TYPE.area, stacked: true, order: 0 }, { setAggregated: true });
    vmTabFactory.addTab('VM Memory Used', { metric: 'memory_used', type: CHART_TYPE.area, stacked: true, order: 0 }, { setAggregated: true });
    vmTabFactory.addTab('VM Memory Free', { metric: 'memory_internal_free', type: CHART_TYPE.area, stacked: true, order: 0 }, { setAggregated: true });

    const [cpuTab, cpuPercentTab, memoryTab, memoryUsedPercentTab, lanTab] = tabFactory.getTabs();
    const [vmCpuTab, vmCpuPercentTab, vmMemoryUsedTab, vmMemoryFreeTab] = vmTabFactory.getTabs();
    tabs.push(cpuTab, cpuPercentTab, vmCpuTab, vmCpuPercentTab, memoryTab, memoryUsedPercentTab, vmMemoryUsedTab, vmMemoryFreeTab, lanTab);

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class XenserverVmperformancePage extends XenserverPage {
  title: string = 'Performance View';
  withItemId: boolean = false;

  protected async buildBoxIngredients(): Promise<{ itemIds: string[]; properties: GraphTableProperty[]; filterProperties: string[]; builder: GraphBuilder; }> {
    let vms = await this.objectItemsRepository.findBy({
      hw_type: HwTypeKey.XENSERVER,
      subsystem: 'vm',
    });

    // ACL filter
    if (this.request) {
      const user = await User.getUserByRequest(this.request, true);
      const allowedIds = await ACLCheck.filterItems(user.groups.map(group => group.group_id), vms.map(vm => vm.item_id));
      vms = vms.filter(vm => allowedIds.includes(vm.item_id));
    }

    const vmIds = vms.map(vm => vm.item_id);
    const poolProperty = await GraphBuilder.addParentAsProperty('Pool', vmIds, 'pool');
    const hostProperty = await GraphBuilder.addParentAsProperty('Host', vmIds, 'host');

    const filterProperties = ['Pool', 'Host'];
    const properties = [poolProperty, hostProperty];

    const builder = new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.XENSERVER, 'vm')
      .addMetric('cpu_utilization_percent', CHART_TYPE.line, false, 0, Color.metric.cpu.used)
      .addMetric('cpu_utilization_cores', CHART_TYPE.line, false, 1, Color.metric.cpu.total)
      .addMetric('memory_used_percent', CHART_TYPE.line, false, 0, Color.metric.memory.used)
      .addItems(vmIds)
      .setAggregated()
      .setItemLabel('VMs')
      .addProperty(poolProperty)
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

export class XenserverVmPage extends XenserverPage {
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
    const maxCpu = metricsWrapper[this.itemId]?.['cpu_cores'];

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.XENSERVER, 'vm', [this.itemId]);

    await tabFactory.addTabWithPredictions(
      'CPU',
      [
        { metric: 'cpu_cores', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.cpu.total },
        { metric: 'cpu_utilization_cores', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.cpu.used },
      ],
      [
        { command: 'predict_cpu', frequency: '20m', interval: 'month', max: maxCpu },
        { command: 'predict_cpu', frequency: '6h', interval: 'year', max: maxCpu },
      ],
    );

    tabFactory.addTab('CPU %', { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.cpu.used });

    tabFactory.addTab('Memory', [
      { metric: 'memory_internal_free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.memory.free },
      { metric: 'memory_used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.memory.used },
    ]);

    tabFactory.addTab('Memory Used %', { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.memory.used });

    tabFactory.addTab('Data', [
      { metric: 'vbd_read', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.data.throughput.read },
      { metric: 'vbd_write', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.data.throughput.write },
    ]);

    tabFactory.addTab('IO', [
      { metric: 'vbd_iops_read', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.iops.read },
      { metric: 'vbd_iops_write', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.iops.write },
    ]);

    tabFactory.addTab('Latency', [
      { metric: 'vbd_read_latency', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.data.latency.read },
      { metric: 'vbd_write_latency', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.data.latency.write },
    ]);

    tabFactory.addTab('LAN', [
      { metric: 'netin', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.network.throughput.read },
      { metric: 'netout', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.network.throughput.write },
    ]);

    tabs.push(...tabFactory.getTabs());

    this.page = new Page(title, tabs);
    return this.page;
  }
}



export class XenserverStoragePage extends XenserverPage {
  subsystem: string = 'storage';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });

    //console.log('item here storage: ', item, this.itemId);

    let title = 'Storage ' + (item !== null ? item.label : this.itemId);
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.XENSERVER, 'storage', [this.itemId]);

    tabFactory.addTab('Data', [
      { metric: 'read', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.data.throughput.read },
      { metric: 'write', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.data.throughput.write },
    ]);

    tabFactory.addTab('IO', [
      { metric: 'iops_read', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.iops.read },
      { metric: 'iops_write', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.iops.write },
    ]);

    tabFactory.addTab('Latency', [
      { metric: 'read_latency', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.data.latency.read },
      { metric: 'write_latency', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.data.latency.write },
    ]);

    tabFactory.addTab('Capacity', [
      { metric: 'physical_capacity_used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.data.capacity.used },
      { metric: 'physical_capacity_free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.free },
      { metric: 'physical_capacity_total', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.palette.black },
    ]);

    await tabFactory.addTabWithPredictions(
      'Capacity %',
      { metric: 'physical_capacity_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.palette.redDark },
      [
        { command: 'predict_capacity', frequency: '1d', interval: 'year', max: 100, color: Color.metric.data.capacity.used },
      ],
    );

    tabs.push(...tabFactory.getTabs());

    this.page = new Page(title, tabs);
    return this.page;
  }
}

/* export class XenserverHealthstatusPage extends XenserverPage {
  title: string = 'Health Status';
  withItemId: boolean = true;

  async getPage() {
    let title = 'Health Status';
    let tabs: Tab[] = [];

    const healthStatusService = new HealthStatus()
      .setAcl(this.request)
      .useLinkToItem(true);

    if (this.itemId) {
      // Pool-level overview
      const globalStatus = await healthStatusService.getGlobalStatus(undefined, undefined, undefined, [this.itemId]);
      const healthStatus = HealthStatus.getGlobalStatusTable('all', globalStatus);

      tabs.push({
        title: 'Overview',
        content: [healthStatus]
      });

      // Per-subsystem details for selected pool
      const hostHealthStatus = await healthStatusService.getStatusByParametersParent('host', 'virtualization', 'Host', 'xenserver', this.itemId);
      const vmHealthStatus = await healthStatusService.getStatusByParametersParent('vm', 'virtualization', 'Virtual Machine', 'xenserver', this.itemId);
      const storageHealthStatus = await healthStatusService.getStatusByParametersParent('storage', 'virtualization', 'Storage', 'xenserver', this.itemId);

      tabs.push({ title: 'Host', content: [hostHealthStatus] });
      tabs.push({ title: 'Virtual Machine', content: [vmHealthStatus] });
      tabs.push({ title: 'Storage', content: [storageHealthStatus] });
    } else {
      // Global (all pools)
      const poolHealthStatus = await healthStatusService.getStatusByParameters('pool', 'virtualization', 'Pool', 'xenserver');
      const hostHealthStatus = await healthStatusService.getStatusByParameters('host', 'virtualization', 'Host', 'xenserver');
      const vmHealthStatus = await healthStatusService.getStatusByParameters('vm', 'virtualization', 'Virtual Machine', 'xenserver');
      const storageHealthStatus = await healthStatusService.getStatusByParameters('storage', 'virtualization', 'Storage', 'xenserver');

      tabs.push({ title: 'Pool', content: [poolHealthStatus] });
      tabs.push({ title: 'Host', content: [hostHealthStatus] });
      tabs.push({ title: 'Virtual Machine', content: [vmHealthStatus] });
      tabs.push({ title: 'Storage', content: [storageHealthStatus] });
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
} */

export class XenserverTotalsPage extends XenserverPage {
  objectItemsRepository = getDataSource().getRepository(ObjectItem);
  itemRelationsRepository = getDataSource().getRepository(ItemRelation);
}

export abstract class XenserverPoolTotalsPage extends XenserverTotalsPage {
  subsystem: string = 'pool';
  itemId: string;
  withItemId: boolean = true;
}

export class XenserverPoolhosttotalsPage extends XenserverPoolTotalsPage {

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });

    // hosts in this pool
    let hosts = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'host',
        parents: { parent: this.itemId ? this.itemId : undefined }
      },
      relations: { parents: true }
    });

    // ACL filter
    hosts = await ACLCheck.filterObjectItemsWithRequest(this.request, hosts);

    const ids = hosts.map(i => i.item_id);

    let title = 'Host Totals ' + (item !== null ? item.label : this.itemId);

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.XENSERVER, 'host', ids);
    const opts = { setAggregated: true, skipNull: true };

    tabFactory.addSubtab('CPU', 'host-totals-cpu', 'CPU', { metric: 'cpu_utilization_cores', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);
    tabFactory.addSubtab('CPU', 'host-totals-cpu-percent', 'CPU %', { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0 }, opts);

    tabFactory.addSubtab('Memory', 'host-totals-memory-used', 'Used', { metric: 'memory_used', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);
    tabFactory.addSubtab('Memory', 'host-totals-memory-used-percent', 'Used %', { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false, order: 0 }, opts);
    tabFactory.addSubtab('Memory', 'host-totals-memory-free', 'Free', { metric: 'memory_free', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);

    tabFactory.addSubtab('LAN', 'host-totals-lan-in', 'In', { metric: 'netin', type: CHART_TYPE.line, stacked: false, order: 0 }, opts);
    tabFactory.addSubtab('LAN', 'host-totals-lan-out', 'Out', { metric: 'netout', type: CHART_TYPE.line, stacked: false, order: 0 }, opts);

    const tabs = tabFactory.getTabs();

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class XenserverPoolvmtotalsPage extends XenserverPoolTotalsPage {

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });

    // vms in this pool
    let vms = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'vm',
        parents: { parent: this.itemId ? this.itemId : undefined }
      },
      relations: { parents: true }
    });

    // ACL filter
    vms = await ACLCheck.filterObjectItemsWithRequest(this.request, vms);

    const ids = vms.map(i => i.item_id);

    let title = 'VM Totals ' + (item !== null ? item.label : this.itemId);

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.XENSERVER, 'vm', ids);
    const opts = { setAggregated: true, skipNull: true };

    tabFactory.addSubtab('CPU', 'vm-totals-cpu', 'CPU', { metric: 'cpu_utilization_cores', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);
    tabFactory.addSubtab('CPU', 'vm-totals-cpu-percent', 'CPU %', { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0 }, opts);

    tabFactory.addSubtab('Memory', 'vm-totals-memory-used', 'Used', { metric: 'memory_used', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);
    tabFactory.addSubtab('Memory', 'vm-totals-memory-used-percent', 'Used %', { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false, order: 0 }, opts);
    tabFactory.addSubtab('Memory', 'vm-totals-memory-free', 'Free', { metric: 'memory_internal_free', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);

    tabFactory.addSubtab('Data', 'vm-totals-data-read', 'Read', { metric: 'vbd_read', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);
    tabFactory.addSubtab('Data', 'vm-totals-data-write', 'Write', { metric: 'vbd_write', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);

    tabFactory.addSubtab('IO', 'vm-totals-iops-read', 'Read', { metric: 'vbd_iops_read', type: CHART_TYPE.area, stacked: false, order: 0 }, opts);
    tabFactory.addSubtab('IO', 'vm-totals-iops-write', 'Write', { metric: 'vbd_iops_write', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);

    tabFactory.addSubtab('Latency', 'vm-totals-latency-read', 'Read', { metric: 'vbd_read_latency', type: CHART_TYPE.line, stacked: false, order: 0 }, opts);
    tabFactory.addSubtab('Latency', 'vm-totals-latency-write', 'Write', { metric: 'vbd_write_latency', type: CHART_TYPE.line, stacked: false, order: 0 }, opts);

    tabFactory.addSubtab('LAN', 'vm-totals-lan-in', 'In', { metric: 'netin', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);
    tabFactory.addSubtab('LAN', 'vm-totals-lan-out', 'Out', { metric: 'netout', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);

    const tabs = tabFactory.getTabs();

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class XenserverPoolstoragetotalsPage extends XenserverPoolTotalsPage {

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });

    // storages in this pool
    let storages = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'storage',
        parents: { parent: this.itemId ? this.itemId : undefined }
      },
      relations: { parents: true }
    });

    // ACL filter
    storages = await ACLCheck.filterObjectItemsWithRequest(this.request, storages);

    const ids = storages.map(i => i.item_id);

    let title = 'Storage Totals ' + (item !== null ? item.label : this.itemId);

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.XENSERVER, 'storage', ids);
    const opts = { setAggregated: true, skipNull: true };

    tabFactory.addSubtab('Data', 'storage-totals-data-read', 'Read', { metric: 'read', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);
    tabFactory.addSubtab('Data', 'storage-totals-data-write', 'Write', { metric: 'write', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);

    tabFactory.addSubtab('IO', 'storage-totals-iops-read', 'Read', { metric: 'iops_read', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);
    tabFactory.addSubtab('IO', 'storage-totals-iops-write', 'Write', { metric: 'iops_write', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);

    tabFactory.addSubtab('Latency', 'storage-totals-latency-read', 'Read', { metric: 'read_latency', type: CHART_TYPE.line, stacked: false, order: 0 }, opts);
    tabFactory.addSubtab('Latency', 'storage-totals-latency-write', 'Write', { metric: 'write_latency', type: CHART_TYPE.line, stacked: false, order: 0 }, opts);

    const tabs = tabFactory.getTabs();

    this.page = new Page(title, tabs);
    return this.page;
  }
}

// ========== VM TOP > Totals pages (per-pool aggregation) ==========

export class XenserverTotalshostPage extends XenserverTotalsPage {
  withItemId: boolean = false;

  async getPage() {
    let hosts = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'host',
      },
      relations: { parents: true }
    });

    hosts = await ACLCheck.filterObjectItemsWithRequest(this.request, hosts);
    const ids = hosts.map(i => i.item_id);

    let title = 'Host Totals';

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.XENSERVER, 'host', ids);
    const opts = { setAggregated: true, skipNull: true, label: 'Host', parent: { label: 'Pool', subsystem: 'pool' } };

    tabFactory.addSubtab('CPU', 'totals-host-cpu', 'CPU', { metric: 'cpu_utilization_cores', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);
    tabFactory.addSubtab('CPU', 'totals-host-cpu-percent', 'CPU %', { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0 }, opts);

    tabFactory.addSubtab('Memory', 'totals-host-memory-used', 'Used', { metric: 'memory_used', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);
    tabFactory.addSubtab('Memory', 'totals-host-memory-used-percent', 'Used %', { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false, order: 0 }, opts);
    tabFactory.addSubtab('Memory', 'totals-host-memory-free', 'Free', { metric: 'memory_free', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);

    tabFactory.addSubtab('LAN', 'totals-host-lan-in', 'In', { metric: 'netin', type: CHART_TYPE.line, stacked: false, order: 0 }, opts);
    tabFactory.addSubtab('LAN', 'totals-host-lan-out', 'Out', { metric: 'netout', type: CHART_TYPE.line, stacked: false, order: 0 }, opts);

    const tabs = tabFactory.getTabs();

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class XenserverTotalsvmPage extends XenserverTotalsPage {
  withItemId: boolean = false;

  async getPage() {
    let vms = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'vm',
      },
      relations: { parents: true }
    });

    vms = await ACLCheck.filterObjectItemsWithRequest(this.request, vms);
    const ids = vms.map(i => i.item_id);

    let title = 'VM Totals';

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.XENSERVER, 'vm', ids);
    const opts = { setAggregated: true, skipNull: true, label: 'VM', parent: { label: 'Pool', subsystem: 'pool' } };

    tabFactory.addSubtab('CPU', 'totals-vm-cpu', 'CPU', { metric: 'cpu_utilization_cores', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);
    tabFactory.addSubtab('CPU', 'totals-vm-cpu-percent', 'CPU %', { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0 }, opts);

    tabFactory.addSubtab('Memory', 'totals-vm-memory-used', 'Used', { metric: 'memory_used', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);
    tabFactory.addSubtab('Memory', 'totals-vm-memory-used-percent', 'Used %', { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false, order: 0 }, opts);
    tabFactory.addSubtab('Memory', 'totals-vm-memory-free', 'Free', { metric: 'memory_internal_free', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);

    tabFactory.addSubtab('Data', 'totals-vm-data-read', 'Read', { metric: 'vbd_read', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);
    tabFactory.addSubtab('Data', 'totals-vm-data-write', 'Write', { metric: 'vbd_write', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);

    tabFactory.addSubtab('IO', 'totals-vm-iops-read', 'Read', { metric: 'vbd_iops_read', type: CHART_TYPE.area, stacked: false, order: 0 }, opts);
    tabFactory.addSubtab('IO', 'totals-vm-iops-write', 'Write', { metric: 'vbd_iops_write', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);

    tabFactory.addSubtab('Latency', 'totals-vm-latency-read', 'Read', { metric: 'vbd_read_latency', type: CHART_TYPE.line, stacked: false, order: 0 }, opts);
    tabFactory.addSubtab('Latency', 'totals-vm-latency-write', 'Write', { metric: 'vbd_write_latency', type: CHART_TYPE.line, stacked: false, order: 0 }, opts);

    tabFactory.addSubtab('LAN', 'totals-vm-lan-in', 'In', { metric: 'netin', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);
    tabFactory.addSubtab('LAN', 'totals-vm-lan-out', 'Out', { metric: 'netout', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);

    const tabs = tabFactory.getTabs();

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class XenserverTotalsstoragePage extends XenserverTotalsPage {
  withItemId: boolean = false;

  async getPage() {
    let storages = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'storage',
      },
      relations: { parents: true }
    });

    storages = await ACLCheck.filterObjectItemsWithRequest(this.request, storages);
    const ids = storages.map(i => i.item_id);

    let title = 'Storage Totals';

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.XENSERVER, 'storage', ids);
    const opts = { setAggregated: true, skipNull: true, label: 'Storage', parent: { label: 'Pool', subsystem: 'pool' } };

    tabFactory.addSubtab('Data', 'totals-storage-data-read', 'Read', { metric: 'read', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);
    tabFactory.addSubtab('Data', 'totals-storage-data-write', 'Write', { metric: 'write', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);

    tabFactory.addSubtab('IO', 'totals-storage-iops-read', 'Read', { metric: 'iops_read', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);
    tabFactory.addSubtab('IO', 'totals-storage-iops-write', 'Write', { metric: 'iops_write', type: CHART_TYPE.area, stacked: true, order: 0 }, opts);

    tabFactory.addSubtab('Latency', 'totals-storage-latency-read', 'Read', { metric: 'read_latency', type: CHART_TYPE.line, stacked: false, order: 0 }, opts);
    tabFactory.addSubtab('Latency', 'totals-storage-latency-write', 'Write', { metric: 'write_latency', type: CHART_TYPE.line, stacked: false, order: 0 }, opts);

    const tabs = tabFactory.getTabs();

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class XenserverCapacityPage extends XenserverPage {
  withItemId: boolean = true;

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      item_id: this.itemId,
    });

    let title = 'Storage ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [];

    let storages = await this.objectItemsRepository.find({
      where: {
        hw_type: 'xenserver',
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
        await new CapacityTableBuilder("xenserver-storage", "storage", this.request)
          .setItemLabel("Storage")
          .addItems(storages.map(i => i.item_id))
          .addDefaultMetrics()
          .setUrlParentSubsystem("pool")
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

export class XenserverGlobalcapacityPage extends XenserverPage {

  async getPage() {
    let storages = await this.objectItemsRepository.findBy({
      hw_type: 'xenserver',
      subsystem: 'storage'
    });

    let tabs: Tab[] = [];

    tabs.push({
      title: 'Storage',
      content:
        await new CapacityTableBuilder("xenserver-storage", "storage", this.request)
          .setItemLabel("Storage")
          .addItems(storages.map(i => i.item_id))
          .addDefaultMetrics()
          .setUrlParentSubsystem("pool")
          .addUrl()
          .addPrediction(true)
          .addGrowth()
          .addUsed()
          .generateContentWithPredictions(),
    });
    this.page = new Page("Capacity", tabs);
    return this.page;
  }
}