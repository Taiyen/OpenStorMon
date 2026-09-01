import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE, UNIT_PREFIX } from '@xormon/common/constants/pageResponse.constants';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@xormon/common/menuResponse.dto';
import { ChartType, FourGraphBox, HtmlTextBox, Metric, MetricAggregate, Page, SunburstBox, SunburstItem, Tab, TextBox } from '@xormon/common/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { Item } from '@xormon/service/configuration/Item';
import { Color } from '@const/color.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants'; import { Metric as MetricService } from '@xormon/service/metrics/Metric';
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
import { ConfigurationTable } from './ConfigurationTable';
import { Prediction } from '@xormon/service/metrics/Prediction';
import { ConfigurationDetection } from '@xormon/service/configuration/ConfigurationDetection';
import { GraphBuilder } from './GraphBuilder';
import { AbstractFolder, AbstractPage } from './AbstractMenu';
import { Summary } from './Summary';
import { CustomTop } from './CustomTop';
import { LogWrapper } from './LogWrapper';
import { Advisor, errorNoAvailablePerfData } from './Advisor';
import { CapacityTableBuilder } from "./CapacityTableBuilder";

// metrics anad graph new variant
export class XenserverMetrics2 {
  static Metric = class extends Metric {
    constructor(subsystem: string, metric: string) {
      super();
      this.metric = metric;
      const definition = MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, HwTypeKey.XENSERVER, subsystem, metric);
      if (definition) {
        this.unit = definition.unit;
        this.unitLabel = definition.unitLabel;
        this.shortcut = definition.shortcut;
        this.label = definition.label;
        this.defaultPrecision = definition.defaultPrecision ? definition.defaultPrecision : undefined;
        this.defaultPrefix = definition.defaultPrefix ? definition.defaultPrefix : undefined;
      }
    }
    getGraph(type: ChartType, stacked?: boolean, order?: number, color?: string) {
      this.type = type;
      this.stacked = stacked ? stacked : false;
      this.order = order ? order : 0;
      this.color = color ? color : undefined;
      return this;
    }
  };
}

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
    //menuItems.push(new MenuLink('Health Status', this.hwType + '/health-status', 'health-status'));
    menuItems.push(new MenuLink('VM TOP', this.hwType + '/top', 'top'));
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
      ['power_state', 'ip_address', 'memory_actual', 'vcpu_number', 'vcpu_at_startup', 'vcpu_max', 'os'],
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
        .addHeader({ value: 'Virtual Allocation', unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, number: true, decimal: 0 });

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

    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new XenserverMetrics2.Metric('host', 'cpu_utilization_cores')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.used),
            new XenserverMetrics2.Metric('host', 'cpu_cores')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.total),
          ],
          uuids: [this.itemId],
          aggregated: false,


        } as FourGraphBox,
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new XenserverMetrics2.Metric('host', 'cpu_utilization_cores').getGraph(CHART_TYPE.line, false, 0, Color.palette.redDark),
          other_metrics: [],
          frequency: '6h',
          command: 'predict_cpu',
          interval: 'year',
          max: maxCpu,
        }),
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new XenserverMetrics2.Metric('host', 'cpu_utilization_cores').getGraph(CHART_TYPE.line, false, 0, Color.palette.redDark),
          other_metrics: [],
          frequency: '5m',
          command: 'predict_cpu',
          interval: 'month',
          max: maxCpu,
        }),
      ]
    });
    tabs.push({
      title: 'CPU %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new XenserverMetrics2.Metric('host', 'cpu_utilization_percent')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox
      ]
    });
    tabs.push({
      title: 'VM CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new XenserverMetrics2.Metric('vm', 'cpu_utilization_cores')
              .getGraph(CHART_TYPE.area, true, 0, undefined),
          ],
          uuids: items,
          aggregated: true,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'VM CPU %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new XenserverMetrics2.Metric('vm', 'cpu_utilization_percent')
              .getGraph(CHART_TYPE.area, true, 0, undefined),
          ],
          uuids: items,
          aggregated: true,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Memory',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            /* new XenserverMetrics2.Metric('host', 'memory_total')
              .getGraph(CHART_TYPE.line, false, 2, Color.palette.black), */
            new XenserverMetrics2.Metric('host', 'memory_free')
              .getGraph(CHART_TYPE.area, true, 1, Color.metric.memory.free),
            new XenserverMetrics2.Metric('host', 'memory_used')
              .getGraph(CHART_TYPE.area, true, 0, Color.metric.memory.used),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Memory Used %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new XenserverMetrics2.Metric('host', 'memory_used_percent')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.memory.used),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'VM Memory Used',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new XenserverMetrics2.Metric('vm', 'memory_used')
              .getGraph(CHART_TYPE.area, true, 0, undefined),
          ],
          uuids: items,
          aggregated: true,
        } as FourGraphBox,
      ]
    });
    tabs.push({
      title: 'VM Memory Free',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new XenserverMetrics2.Metric('vm', 'memory_internal_free')
              .getGraph(CHART_TYPE.area, true, 0, undefined),
          ],
          uuids: items,
          aggregated: true,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'LAN',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new XenserverMetrics2.Metric('host', 'netin')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.network.throughput.read),
            new XenserverMetrics2.Metric('host', 'netout')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.network.throughput.write),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    this.page = new Page(title, tabs);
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

    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new XenserverMetrics2.Metric('vm', 'cpu_cores')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.total),
            new XenserverMetrics2.Metric('vm', 'cpu_utilization_cores')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.cpu.used)
          ],
          uuids: [this.itemId]
        } as FourGraphBox,
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new XenserverMetrics2.Metric('vm', 'cpu_utilization_cores').getGraph(CHART_TYPE.line, false, 0, Color.palette.redDark),
          other_metrics: [],
          frequency: '6h',
          command: 'predict_cpu',
          interval: 'year',
          max: maxCpu,
        }),
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new XenserverMetrics2.Metric('vm', 'cpu_utilization_cores').getGraph(CHART_TYPE.line, false, 0, Color.palette.redDark),
          other_metrics: [],
          frequency: '5m',
          command: 'predict_cpu',
          interval: 'month',
          max: maxCpu,
        }),
      ]
    });

    tabs.push({
      title: 'CPU %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new XenserverMetrics2.Metric('vm', 'cpu_utilization_percent')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.cpu.used)
          ],
          uuids: [this.itemId]
        } as FourGraphBox
      ]
    });

    tabs.push({
      title: 'Memory',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            /* await new XenserverMetrics2.Metric('vm', 'memory')
              .getGraph(CHART_TYPE.line, false, 2, Color.palette.black), */
            await new XenserverMetrics2.Metric('vm', 'memory_internal_free')
              .getGraph(CHART_TYPE.area, true, 1, Color.metric.memory.free),
            await new XenserverMetrics2.Metric('vm', 'memory_used')
              .getGraph(CHART_TYPE.area, true, 0, Color.metric.memory.used),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Memory Used %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new XenserverMetrics2.Metric('vm', 'memory_used_percent')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.memory.used)
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new XenserverMetrics2.Metric('vm', 'vbd_read')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.throughput.read),
            await new XenserverMetrics2.Metric('vm', 'vbd_write')
              .getGraph(CHART_TYPE.line, false, -1, Color.metric.data.throughput.write),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox
      ]
    });

    tabs.push({
      title: 'IO',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new XenserverMetrics2.Metric('vm', 'vbd_iops_read')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.iops.read),
            await new XenserverMetrics2.Metric('vm', 'vbd_iops_write')
              .getGraph(CHART_TYPE.line, false, -1, Color.metric.iops.write),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox
      ]
    });

    tabs.push({
      title: 'Latency',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new XenserverMetrics2.Metric('vm', 'vbd_read_latency')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.latency.read),
            await new XenserverMetrics2.Metric('vm', 'vbd_write_latency')
              .getGraph(CHART_TYPE.line, false, -1, Color.metric.data.latency.write),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox
      ]
    });

    tabs.push({
      title: 'LAN',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new XenserverMetrics2.Metric('vm', 'netin')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.network.throughput.read),
            await new XenserverMetrics2.Metric('vm', 'netout')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.network.throughput.write),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox
      ]
    });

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

    tabs.push({
      title: 'Data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new XenserverMetrics2.Metric('storage', 'read')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.throughput.read),
            new XenserverMetrics2.Metric('storage', 'write')
              .getGraph(CHART_TYPE.line, false, -1, Color.metric.data.throughput.write)
          ],
          uuids: [this.itemId]
        } as FourGraphBox
      ]
    });

    tabs.push({
      title: 'IO',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new XenserverMetrics2.Metric('storage', 'iops_read')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.iops.read),
            new XenserverMetrics2.Metric('storage', 'iops_write')
              .getGraph(CHART_TYPE.line, false, -1, Color.metric.iops.write)
          ],
          uuids: [this.itemId]
        } as FourGraphBox
      ]
    });

    tabs.push({
      title: 'Latency',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new XenserverMetrics2.Metric('storage', 'read_latency')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.latency.read),
            new XenserverMetrics2.Metric('storage', 'write_latency')
              .getGraph(CHART_TYPE.line, false, -1, Color.metric.data.latency.write)
          ],
          uuids: [this.itemId]
        } as FourGraphBox
      ]
    });

    tabs.push({
      title: 'Capacity',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new XenserverMetrics2.Metric('storage', 'physical_capacity_used')
              .getGraph(CHART_TYPE.area, true, 0, Color.metric.data.capacity.used),
            new XenserverMetrics2.Metric('storage', 'physical_capacity_free')
              .getGraph(CHART_TYPE.area, true, 1, Color.metric.data.capacity.free),
            new XenserverMetrics2.Metric('storage', 'physical_capacity_total')
              .getGraph(CHART_TYPE.line, false, 2, Color.palette.black)
          ],
          uuids: [this.itemId]
        } as FourGraphBox
      ]
    });

    tabs.push({
      title: 'Capacity %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new XenserverMetrics2.Metric('storage', 'physical_capacity_used_percent')
              .getGraph(CHART_TYPE.line, false, 0, Color.palette.redDark)
          ],
          uuids: [this.itemId]
        } as FourGraphBox,
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new XenserverMetrics2.Metric('storage', 'physical_capacity_used_percent')
            .getGraph(CHART_TYPE.line, false, 0, Color.metric.data.capacity.used),
          other_metrics: [],
          frequency: '1d',
          command: 'predict_capacity',
          interval: 'year',
          max: 100,
        }),
      ]
    });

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

    let tabs: Tab[] = [];
    let title = 'Host Totals ' + (item !== null ? item.label : this.itemId);

    // CPU
    tabs.push({
      title: 'CPU',
      content: [],
      subTabs: [
        {
          title: 'CPU',
          tabId: 'host-totals-cpu',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('host', 'cpu_utilization_cores')
                  .getGraph(CHART_TYPE.area, true, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
        {
          title: 'CPU %',
          tabId: 'host-totals-cpu-percent',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('host', 'cpu_utilization_percent')
                  .getGraph(CHART_TYPE.line, false, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
      ],
    });

    // Memory
    tabs.push({
      title: 'Memory',
      content: [],
      subTabs: [
        {
          title: 'Used',
          tabId: 'host-totals-memory-used',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('host', 'memory_used')
                  .getGraph(CHART_TYPE.area, true, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
        {
          title: 'Used %',
          tabId: 'host-totals-memory-used-percent',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('host', 'memory_used_percent')
                  .getGraph(CHART_TYPE.line, false, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
        {
          title: 'Free',
          tabId: 'host-totals-memory-free',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('host', 'memory_free')
                  .getGraph(CHART_TYPE.area, true, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
      ],
    });

    // LAN
    tabs.push({
      title: 'LAN',
      content: [],
      subTabs: [
        {
          title: 'In',
          tabId: 'host-totals-lan-in',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('host', 'netin')
                  .getGraph(CHART_TYPE.line, false, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
        {
          title: 'Out',
          tabId: 'host-totals-lan-out',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('host', 'netout')
                  .getGraph(CHART_TYPE.line, false, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
      ],
    });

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

    let tabs: Tab[] = [];
    let title = 'VM Totals ' + (item !== null ? item.label : this.itemId);

    // CPU
    tabs.push({
      title: 'CPU',
      content: [],
      subTabs: [
        {
          title: 'CPU',
          tabId: 'vm-totals-cpu',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('vm', 'cpu_utilization_cores')
                  .getGraph(CHART_TYPE.area, true, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
        {
          title: 'CPU %',
          tabId: 'vm-totals-cpu-percent',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('vm', 'cpu_utilization_percent')
                  .getGraph(CHART_TYPE.line, false, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
      ],
    });

    // Memory
    tabs.push({
      title: 'Memory',
      content: [],
      subTabs: [
        {
          title: 'Used',
          tabId: 'vm-totals-memory-used',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('vm', 'memory_used')
                  .getGraph(CHART_TYPE.area, true, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
        {
          title: 'Used %',
          tabId: 'vm-totals-memory-used-percent',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('vm', 'memory_used_percent')
                  .getGraph(CHART_TYPE.line, false, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
        {
          title: 'Free',
          tabId: 'vm-totals-memory-free',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('vm', 'memory_internal_free')
                  .getGraph(CHART_TYPE.area, true, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
      ],
    });

    // Data
    tabs.push({
      title: 'Data',
      content: [],
      subTabs: [
        {
          title: 'Read',
          tabId: 'vm-totals-data-read',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('vm', 'vbd_read')
                  .getGraph(CHART_TYPE.area, true, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
        {
          title: 'Write',
          tabId: 'vm-totals-data-write',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('vm', 'vbd_write')
                  .getGraph(CHART_TYPE.area, true, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
      ],
    });

    // IOPS
    tabs.push({
      title: 'IO',
      content: [],
      subTabs: [
        {
          title: 'Read',
          tabId: 'vm-totals-iops-read',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('vm', 'vbd_iops_read')
                  .getGraph(CHART_TYPE.area, false, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
        {
          title: 'Write',
          tabId: 'vm-totals-iops-write',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('vm', 'vbd_iops_write')
                  .getGraph(CHART_TYPE.area, true, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
      ],
    });

    // Latency
    tabs.push({
      title: 'Latency',
      content: [],
      subTabs: [
        {
          title: 'Read',
          tabId: 'vm-totals-latency-read',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('vm', 'vbd_read_latency')
                  .getGraph(CHART_TYPE.line, false, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
        {
          title: 'Write',
          tabId: 'vm-totals-latency-write',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('vm', 'vbd_write_latency')
                  .getGraph(CHART_TYPE.line, false, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
      ],
    });

    // LAN
    tabs.push({
      title: 'LAN',
      content: [],
      subTabs: [
        {
          title: 'In',
          tabId: 'vm-totals-lan-in',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('vm', 'netin')
                  .getGraph(CHART_TYPE.area, true, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
        {
          title: 'Out',
          tabId: 'vm-totals-lan-out',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('vm', 'netout')
                  .getGraph(CHART_TYPE.area, true, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
      ],
    });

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

    let tabs: Tab[] = [];
    let title = 'Storage Totals ' + (item !== null ? item.label : this.itemId);

    // Data
    tabs.push({
      title: 'Data',
      content: [],
      subTabs: [
        {
          title: 'Read',
          tabId: 'storage-totals-data-read',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('storage', 'read').getGraph(CHART_TYPE.area, true, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
        {
          title: 'Write',
          tabId: 'storage-totals-data-write',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('storage', 'write').getGraph(CHART_TYPE.area, true, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
      ],
    });

    // IOPS
    tabs.push({
      title: 'IO',
      content: [],
      subTabs: [
        {
          title: 'Read',
          tabId: 'storage-totals-iops-read',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('storage', 'iops_read').getGraph(CHART_TYPE.area, true, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
        {
          title: 'Write',
          tabId: 'storage-totals-iops-write',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('storage', 'iops_write').getGraph(CHART_TYPE.area, true, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
      ],
    });

    // Latency
    tabs.push({
      title: 'Latency',
      content: [],
      subTabs: [
        {
          title: 'Read',
          tabId: 'storage-totals-latency-read',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('storage', 'read_latency').getGraph(CHART_TYPE.line, false, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
        {
          title: 'Write',
          tabId: 'storage-totals-latency-write',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new XenserverMetrics2.Metric('storage', 'write_latency').getGraph(CHART_TYPE.line, false, 0, undefined),
              ],
              uuids: ids,
              aggregated: true,
              skipNull: true
            } as FourGraphBox,
          ],
        },
      ],
    });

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

    let tabs: Tab[] = [];
    let title = 'Host Totals';

    // CPU
    tabs.push({
      title: 'CPU',
      content: [],
      subTabs: [
        {
          title: 'CPU',
          tabId: 'totals-host-cpu',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('host', 'cpu_utilization_cores').getGraph(CHART_TYPE.area, true, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'Host',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
        {
          title: 'CPU %',
          tabId: 'totals-host-cpu-percent',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('host', 'cpu_utilization_percent').getGraph(CHART_TYPE.line, false, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'Host',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
      ],
    });

    // Memory
    tabs.push({
      title: 'Memory',
      content: [],
      subTabs: [
        {
          title: 'Used',
          tabId: 'totals-host-memory-used',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('host', 'memory_used').getGraph(CHART_TYPE.area, true, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'Host',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
        {
          title: 'Used %',
          tabId: 'totals-host-memory-used-percent',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('host', 'memory_used_percent').getGraph(CHART_TYPE.line, false, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'Host',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
        {
          title: 'Free',
          tabId: 'totals-host-memory-free',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('host', 'memory_free').getGraph(CHART_TYPE.area, true, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'Host',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
      ],
    });

    // LAN
    tabs.push({
      title: 'LAN',
      content: [],
      subTabs: [
        {
          title: 'In',
          tabId: 'totals-host-lan-in',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('host', 'netin').getGraph(CHART_TYPE.line, false, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'Host',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
        {
          title: 'Out',
          tabId: 'totals-host-lan-out',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('host', 'netout').getGraph(CHART_TYPE.line, false, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'Host',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
      ],
    });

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

    let tabs: Tab[] = [];
    let title = 'VM Totals';

    // CPU
    tabs.push({
      title: 'CPU',
      content: [],
      subTabs: [
        {
          title: 'CPU',
          tabId: 'totals-vm-cpu',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('vm', 'cpu_utilization_cores').getGraph(CHART_TYPE.area, true, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'VM',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
        {
          title: 'CPU %',
          tabId: 'totals-vm-cpu-percent',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('vm', 'cpu_utilization_percent').getGraph(CHART_TYPE.line, false, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'VM',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
      ],
    });

    // Memory
    tabs.push({
      title: 'Memory',
      content: [],
      subTabs: [
        {
          title: 'Used',
          tabId: 'totals-vm-memory-used',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('vm', 'memory_used').getGraph(CHART_TYPE.area, true, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'VM',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
        {
          title: 'Used %',
          tabId: 'totals-vm-memory-used-percent',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('vm', 'memory_used_percent').getGraph(CHART_TYPE.line, false, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'VM',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
        {
          title: 'Free',
          tabId: 'totals-vm-memory-free',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('vm', 'memory_internal_free').getGraph(CHART_TYPE.area, true, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'VM',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
      ],
    });

    // Data
    tabs.push({
      title: 'Data',
      content: [],
      subTabs: [
        {
          title: 'Read',
          tabId: 'totals-vm-data-read',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('vm', 'vbd_read').getGraph(CHART_TYPE.area, true, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'VM',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
        {
          title: 'Write',
          tabId: 'totals-vm-data-write',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('vm', 'vbd_write').getGraph(CHART_TYPE.area, true, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'VM',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
      ],
    });

    // IOPS
    tabs.push({
      title: 'IO',
      content: [],
      subTabs: [
        {
          title: 'Read',
          tabId: 'totals-vm-iops-read',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('vm', 'vbd_iops_read').getGraph(CHART_TYPE.area, false, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'VM',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
        {
          title: 'Write',
          tabId: 'totals-vm-iops-write',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('vm', 'vbd_iops_write').getGraph(CHART_TYPE.area, true, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'VM',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
      ],
    });

    // Latency
    tabs.push({
      title: 'Latency',
      content: [],
      subTabs: [
        {
          title: 'Read',
          tabId: 'totals-vm-latency-read',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('vm', 'vbd_read_latency').getGraph(CHART_TYPE.line, false, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'VM',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
        {
          title: 'Write',
          tabId: 'totals-vm-latency-write',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('vm', 'vbd_write_latency').getGraph(CHART_TYPE.line, false, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'VM',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
      ],
    });

    // LAN
    tabs.push({
      title: 'LAN',
      content: [],
      subTabs: [
        {
          title: 'In',
          tabId: 'totals-vm-lan-in',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('vm', 'netin').getGraph(CHART_TYPE.area, true, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'VM',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
        {
          title: 'Out',
          tabId: 'totals-vm-lan-out',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('vm', 'netout').getGraph(CHART_TYPE.area, true, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'VM',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
      ],
    });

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

    let tabs: Tab[] = [];
    let title = 'Storage Totals';

    // Data
    tabs.push({
      title: 'Data',
      content: [],
      subTabs: [
        {
          title: 'Read',
          tabId: 'totals-storage-data-read',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('storage', 'read').getGraph(CHART_TYPE.area, true, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'Storage',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
        {
          title: 'Write',
          tabId: 'totals-storage-data-write',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('storage', 'write').getGraph(CHART_TYPE.area, true, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'Storage',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
      ],
    });

    // IOPS
    tabs.push({
      title: 'IO',
      content: [],
      subTabs: [
        {
          title: 'Read',
          tabId: 'totals-storage-iops-read',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('storage', 'iops_read').getGraph(CHART_TYPE.area, true, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'Storage',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
        {
          title: 'Write',
          tabId: 'totals-storage-iops-write',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('storage', 'iops_write').getGraph(CHART_TYPE.area, true, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'Storage',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
      ],
    });

    // Latency
    tabs.push({
      title: 'Latency',
      content: [],
      subTabs: [
        {
          title: 'Read',
          tabId: 'totals-storage-latency-read',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('storage', 'read_latency').getGraph(CHART_TYPE.line, false, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'Storage',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
        {
          title: 'Write',
          tabId: 'totals-storage-latency-write',
          content: [{
            type: BOX_TYPE.FourGraphBox,
            metrics: [new XenserverMetrics2.Metric('storage', 'write_latency').getGraph(CHART_TYPE.line, false, 0, undefined)],
            uuids: ids,
            aggregated: true,
            label: 'Storage',
            parent: { label: 'Pool', subsystem: 'pool' },
            skipNull: true
          } as FourGraphBox],
        },
      ],
    });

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