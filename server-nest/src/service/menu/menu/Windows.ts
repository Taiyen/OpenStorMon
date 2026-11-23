import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE, TEXT_STYLE_CLASS, GRAPH_INTERVAL } from '@const/pageResponse.constants';
import { Color } from '@const/color.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants';
import { MenuFolder, MenuLink, Newable } from "@dto/menuResponse.dto";
import { Page, Tab, Box, TextBox, MultiGraphBox, SingleGraphBox, MenuFormPageItem, GraphBaseInterval } from "@dto/pageResponse.dto";
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { ItemPropertiesWrapper } from '@xormon/service/configuration/ItemPropertiesWrapper';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { Heatmap } from './Heatmap';
import { URL } from './URL';
import { Top } from './Top';
import { Any, In, IsNull, Not } from 'typeorm';
import { getGroupFoldersMenu, UniversalGroupAbstractFolder, UniversalGroupAbstractPage } from './AbstractMenu';
import { Summary } from './Summary';
import { User } from '@xormon/service/users/User';
import { CustomTop } from './CustomTop';
import { Advisor } from "@xormon/service/menu/menu/Advisor";
import { ConfigurationTable } from './ConfigurationTable';
import { Topology } from "./Topology";
import { TabFactory, MetricWithDefault, TabOptions } from './TabFactory';

function buildDayWeekMonthContent(tabFactory: TabFactory, mp: MetricWithDefault, options: TabOptions & { headerText: string; }): Box[] {
  const { headerText, ...rest } = options;
  return [
    { type: BOX_TYPE.TextBox, styleClass: TEXT_STYLE_CLASS.h2, text: headerText } as TextBox,
    tabFactory.buildBox(mp, BOX_TYPE.MultiGraphBox, [GRAPH_INTERVAL.day, GRAPH_INTERVAL.week], rest),
    tabFactory.buildBox(mp, BOX_TYPE.SingleGraphBox, 'month', rest),
  ];
}

export class WindowsFolder extends UniversalGroupAbstractFolder {
  hwType: string = HwTypeKey.WINDOWS;
}

export class WindowsSubsystemFolder extends WindowsFolder {
  subsystem: string;
  itemId: string;

  constructor(itemId?: string, request?: any, group_id?: string) {
    super(itemId, request, group_id);
    if (itemId !== null) {
      this.itemId = itemId;
    }
  }
}

export class WindowsPage extends UniversalGroupAbstractPage {
  hwType: string = HwTypeKey.WINDOWS;
  withItemId: boolean = true;
  rootFolder: Newable<UniversalGroupAbstractFolder> = WindowsRootFolder;
}

export class WindowsRootFolder extends WindowsFolder {
  hwType: string = HwTypeKey.WINDOWS;

  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
    menuItems.push(new MenuLink('Advisor', this.hwType + '/advisor', 'advisor'));
    menuItems.push(new MenuLink('VM TOP', this.hwType + '/vm-top', 'vm-top'));
    menuItems.push(new MenuLink('Topology', this.hwType + '/topology', 'topology'));

    const { groupItems} = await getGroupFoldersMenu(this.request, 'windows/group', 'group', WindowsGroupFolder, undefined, this.hwType);
    menuItems.push(...groupItems);

    let domains = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: 'domain'
    });

    domains.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (let domain of domains) {
      let path = this.hwType + '/domain?ids=' + domain.item_id;
      menuItems.push(new MenuFolder(domain.label, path, this.hwType, 'domain', domain.item_id, WindowsDomainFolder));
    }

    let clusters = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: 'cluster'
    });

    for (let cluster of clusters) {
      let path = this.hwType + '/cluster?ids=' + cluster.item_id;
      menuItems.push(new MenuFolder(cluster.label, path, this.hwType, 'cluster', cluster.item_id, WindowsClusterFolder));
    }
    return menuItems;
  }
}

export class WindowsGroupconfigurationPage extends WindowsPage {
  withItemId: boolean = true;
  async getPage() {
    const menuFormPageItem: MenuFormPageItem = {
      hwType: "windows",
      subsystem: "server",
      class: ClassKey.VIRTUALIZATION
    };
    this.page = new Page("Windows Server Groups Configuration", [], { title: "Windows Server", hwTypes: [menuFormPageItem] });
    return this.page;
  }
}

export class WindowsGroupFolder extends WindowsFolder {
  subsystem: string = "group";

  async getChildren() {
    let menuItems = [];

    const sGroup = await this.serverGroupRepository.findOne({
      where: {
        server_group_id: this.itemId,
        server_group_items: {
          isPrimary: true,
          _item: {
            deletedAt: IsNull()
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

      if (sGroup.server_group_items?.length) {
        menuItems.push(new MenuLink('Totals', this.hwType + '/group-totals?item_id=' + this.itemId, 'group', this.itemId));
      }
      for (const { _item: item } of sGroup.server_group_items) {
        menuItems.push(
          new MenuFolder(
            item.label,
            item.hw_type + "/server?ids=" + item.item_id + "&group_id=" + this.itemId,
            item.hw_type,
            "server",
            item.item_id + '&group_id=' + this.itemId,
            WindowsServerFolder
          )
        );
      }
    }

    this.children = menuItems;

    return menuItems;
  }
}

export class WindowsGrouptotalsPage extends WindowsPage {
  async getPage() {
    const serverIds = (await this.groupItemsRepository.find({
      where: {
        server_group_id: this.itemId,
        _item: {
          hw_type: this.hwType,
          subsystem: 'server',
          deletedAt: IsNull()
        }
      }
    })).map(item => item.item_id);

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.WINDOWS, 'server', serverIds);

    tabFactory.addTab('CPU', { metric: 'cpu_usage', order: 0, color: Color.metric.cpu.used }, { setAggregated: true, withoutDeleted: true });
    tabFactory.addTab('CPU %', { metric: 'cpu_usage_perc', order: 0, color: Color.metric.cpu.used }, { setAggregated: true, withoutDeleted: true });
    tabFactory.addTab('Memory Used %', { metric: 'memory_percent', order: 0, color: Color.metric.memory.used }, { setAggregated: true, withoutDeleted: true });
    tabFactory.addTab('Memory Used', { metric: 'used_bytes', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.memory.used }, { setAggregated: true, withoutDeleted: true });
    tabFactory.addTab('Memory Free', { metric: 'avail_m_bytes', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.metric.memory.free }, { setAggregated: true, withoutDeleted: true });

    this.page = new Page("Windows Server Group Totals", tabFactory.getTabs());
    return this.page;
  }
}

export class WindowsDomainFolder extends WindowsSubsystemFolder {
  async getChildren() {
    let menuItems = [];
    const user = this.request ? await User.getUserByRequest(this.request) : null;
    const sgItems = user
      ? (await this.serverGroupItemsRepository.find({
        where: {
          _server_group: {
            user_id: user.user_id,
            hw_type: this.hwType
          },
          isPrimary: true
        },
        relations: {
          _server_group: true
        }
      })).map(sg => sg.item_id)
      : [];
    let servers = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'server',
        parents: {
          parent: this.itemId
        },
        item_id: Not(Any(sgItems))
      },
      relations: {
        parents: true
      }
    });

    servers.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (let server of servers) {
      let path = this.hwType + '/server?ids=' + server.item_id;
      menuItems.push(new MenuFolder(server.label, path, this.hwType, 'server', server.item_id, WindowsServerFolder));
    }
    return menuItems;
  }
}

export class WindowsClusterFolder extends WindowsSubsystemFolder {
  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Totals', this.hwType + '/cluster?item_id=' + this.itemId, 'cluster', this.itemId));

    // if any vm under cluster
    if (this.objectItemsRepository.findOne({
      where: {
        subsystem: 'vm',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    }) !== null) {
      menuItems.push(new MenuFolder('VM', this.hwType + '/vm?ids=' + this.itemId, this.hwType, 'vm', this.itemId, WindowsVmFolder));
    }

    if (await (this.objectItemsRepository.findOne({
      where: {
        subsystem: 's2d_volume',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    })) !== null) {
      menuItems.push(new MenuFolder('S2D Volume', this.hwType + '/s2d-volume?ids=' + this.itemId, this.hwType, 's2d_volume', this.itemId, WindowsS2dvolumeFolder));
    }

    if (await (this.objectItemsRepository.findOne({
      where: {
        subsystem: 's2d_disk',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    })) !== null) {
      menuItems.push(new MenuFolder('S2D Disk', this.hwType + '/s2d-disk?ids=' + this.itemId, this.hwType, 's2d_disk', this.itemId, WindowsS2ddiskFolder));
    }
    return menuItems;
  }
}

export class WindowsServerFolder extends WindowsSubsystemFolder {
  async getChildren(request?: any, group_id?: string) {
    let menuItems = [];

    const groupedItemId = group_id ? this.itemId + "&group_id=" + group_id : this.group_id ? this.itemId + "&group_id=" + this.group_id : this.itemId;
    menuItems.push(new MenuLink('Totals', this.hwType + '/server?item_id=' + groupedItemId, 'server', groupedItemId));
    menuItems.push(new MenuFolder('Storage', this.hwType + '/storage?ids=' + groupedItemId, this.hwType, 'storage', groupedItemId, WindowsStorageFolder));

    // if any vm under server
    const relations = await this.itemRelationsRepository.findBy({ parent: this.itemId });
    let vms = await this.objectItemsRepository.find({
      where: {
        subsystem: 'vm',
        item_id: In(relations.map(relation => relation.child))
      }, relations: {
        parents: {
          _parent: true
        }
      }
    });
    vms = vms.filter(vm => vm.parents.find(relation => relation._parent.subsystem === 'cluster') === undefined);
    if (vms.length >= 1) {
      menuItems.push(new MenuFolder('VM', this.hwType + '/vm?ids=' + groupedItemId, this.hwType, 'vm', groupedItemId, WindowsVmFolder));
    }

    return menuItems;
  }
}

export class WindowsStorageFolder extends WindowsSubsystemFolder {
  async getChildren() {
    let menuItems = [];

    let storages = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'fixed_disk',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });

    storages.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (let storage of storages) {
      const groupedItemId = this.group_id ? storage.item_id + "&group_id=" + this.group_id : storage.item_id;
      menuItems.push(new MenuLink(storage.label, this.hwType + '/storage?item_id=' + groupedItemId, 'storage', groupedItemId));
    }

    return menuItems;
  }
}

export class WindowsVmFolder extends WindowsSubsystemFolder {
  async getChildren() {
    let menuItems = [];

    const parent = await this.objectItemsRepository.findOneBy({
      item_id: this.itemId
    });

    const relations = await this.itemRelationsRepository.findBy({ parent: this.itemId });

    let vms = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'vm',
        item_id: In(relations.map(relation => relation.child))
      },
      relations: {
        parents: parent.subsystem === 'cluster'
          ? true
          : {
            _parent: true
          }
      }
    });

    if (parent.subsystem === 'server') {
      vms = vms.filter(vm => vm.parents.find(relation => relation._parent.subsystem === 'cluster') === undefined);
    }

    vms.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (let vm of vms) {
      const groupedItemId = this.group_id ? vm.item_id + "&group_id=" + this.group_id : vm.item_id;
      menuItems.push(new MenuLink(vm.label, this.hwType + '/vm?item_id=' + groupedItemId, 'vm', groupedItemId));
    }

    return menuItems;
  }
}

export class WindowsS2dvolumeFolder extends WindowsSubsystemFolder {
  subsystem: string = 's2d_volume';

  async getChildren() {
    let menuItems = [];

    let volumes = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });

    volumes.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (let volume of volumes) {
      menuItems.push(new MenuLink(volume.label, this.hwType + '/s2d-volume?item_id=' + volume.item_id, 's2d_volume', volume.item_id));
    }

    return menuItems;
  }
}

export class WindowsS2ddiskFolder extends WindowsSubsystemFolder {
  subsystem: string = 's2d_disk';

  async getChildren() {
    let menuItems = [];

    let disks = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });

    disks.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (let disk of disks) {
      menuItems.push(new MenuLink(disk.label, this.hwType + '/s2d-disk?item_id=' + disk.item_id, 's2d_disk', disk.item_id));
    }

    return menuItems;
  }
}

export class WindowsStoragePage extends WindowsPage {
  subsystem: string = 'fixed_disk';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Storage ' + (item !== null ? item.label : this.itemId);

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.WINDOWS, this.subsystem, [this.itemId]);

    tabFactory.addTab('Capacity', [
      { metric: 'Size', order: 1, color: Color.metric.data.capacity.available },
      { metric: 'UsedSpace', order: 0, color: Color.metric.primary },
    ]);
    tabFactory.addTab('Used %', { metric: 'disk_percent_used', order: 1, color: Color.metric.primary });
    tabFactory.addTab('Data', [
      { metric: 'DiskReadBytesPersec', order: 1, color: Color.metric.data.throughput.read },
      { metric: 'DiskWriteBytesPerse', order: -1, color: Color.metric.data.throughput.write },
    ]);
    tabFactory.addTab('IO', [
      { metric: 'DiskReadsPersec', order: 1, color: Color.metric.iops.read },
      { metric: 'DiskWritesPersec', order: -1, color: Color.metric.iops.write },
    ]);
    tabFactory.addTab('Latency', [
      { metric: 'AvgDisksecPerRead', order: 1, color: Color.metric.data.latency.read },
      { metric: 'AvgDisksecPerWrite', order: -1, color: Color.metric.data.latency.write },
    ]);

    const page = new Page(title, tabFactory.getTabs());
    return page;
  }
}

export class WindowsVmPage extends WindowsPage {
  subsystem: string = 'vm';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'VM ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [];
    const summary = await (new Summary(this.itemId, this.request, undefined, this.group_id)).gen();
    if (summary) {
      tabs.push(summary);
    }

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.WINDOWS, this.subsystem, [this.itemId]);

    tabFactory.addTab('CPU', [
      { metric: 'cpu_utilization_cores', order: 0, color: Color.metric.primary },
      { metric: 'vmCPU', order: 1, color: Color.metric.cpu.available },
    ]);
    tabFactory.addTab('CPU %', { metric: 'cpu_usage_perc', order: 0, color: Color.metric.primary });
    tabFactory.addTab('Memory', [
      { metric: 'memory_total', order: 0, color: Color.metric.memory.total },
      { metric: 'memory_used', order: 1, color: Color.metric.primary },
    ]);
    tabFactory.addTab('Memory %', { metric: 'memory_usage_perc', order: 0, color: Color.metric.memory.used });
    tabFactory.addTab('Disk', [
      { metric: 'disk_read_bytes_persec', order: 1, color: Color.metric.data.throughput.read },
      { metric: 'disk_write_bytes_persec', order: -1, color: Color.metric.data.throughput.write },
    ]);
    tabFactory.addTab('LAN', [
      { metric: 'bytes_received_persec', order: -1, color: Color.metric.network.throughput.read },
      { metric: 'bytes_sent_persec', order: 1, color: Color.metric.network.throughput.write },
    ]);

    tabs.push(...tabFactory.getTabs());

    const page = new Page(title, tabs);
    return page;
  }
}

export class WindowsClusterPage extends WindowsPage {
  subsystem: string = 'cluster';
  withItemId: boolean = true;

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Cluster ' + (item !== null ? item.label : this.itemId);

    const itemProperties = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'NODE_CONF' } });
    // console.log("moje",itemProperties)
    // NODE_CONF header
    let nodesTable = this.table()
      .addHeader({ value: 'Cluster' })
      .addHeader({ value: 'Domain' })
      .addHeader({ value: 'Node' })
      .addHeader({ value: 'RoleOfNode' })
      .addHeader({ value: 'StateOfNode' });
    if (itemProperties) {
      let nodeLines: { [item_id: string]: { Cluster: string; Domain: string; Node: string; RoleOfNode: string; StateOfNode: string; }; } = JSON.parse(itemProperties.property_value);
      for (const itemId in nodeLines) {
        const line = nodeLines[itemId];
        nodesTable.addRow([
          { order: 0, value: line.Cluster },
          { order: 1, value: line.Domain },
          { order: 2, value: line.Node },
          { order: 3, value: line.RoleOfNode },
          { order: 4, value: line.StateOfNode },
        ]);
      }
    }

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.WINDOWS, this.subsystem, [this.itemId]);

    tabFactory.addTab('CPU', [
      { metric: 'cpu_usage', order: 0, color: Color.metric.cpu.used },
      { metric: 'vCPU', order: 0, color: Color.metric.cpu.available },
    ]);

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
    tabFactory.setSubsystem('vm');
    tabFactory.setItems(vms.map(item => item.item_id));
    tabFactory.addTab('VM aggregated', { metric: 'cpu_utilization_cores', type: CHART_TYPE.area, stacked: true, order: 0 }, { setAggregated: true });

    tabFactory.setSubsystem('cluster');
    tabFactory.setItems([this.itemId]);
    tabFactory.addTab('Memory', [
      { metric: 'used_bytes', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.memory.used },
      { metric: 'cache_bytes', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.memory.cache },
      { metric: 'avail_m_bytes', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.metric.memory.free },
    ]);
    tabFactory.addTab('Memory %', { metric: 'memory_percent', order: 0, color: Color.metric.memory.used });

    let servers = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'server',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });

    tabFactory.setSubsystem('server');
    tabFactory.setItems(servers.map(server => server.item_id));
    tabFactory.addTab('Nodes', { metric: 'cpu_usage', order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true });

    // S2D Magic
    const s2dcluster = await this.objectItemsRepository.findOne({
      relations: {
        parents: true,
      },
      where: {
        subsystem: 's2d_cluster',
        parents: {
          parent: this.itemId
        }
      }
    });

    if (s2dcluster) {
      tabFactory.setSubsystem('s2d_cluster');
      tabFactory.setItems([s2dcluster.item_id]);
      tabFactory.addTab('IO', [
        { metric: 'read_io', order: 1, color: Color.metric.iops.read },
        { metric: 'write_io', order: -1, color: Color.metric.iops.write },
      ]);
      tabFactory.addTab('Data', [
        { metric: 'read', order: 1, color: Color.metric.data.throughput.read },
        { metric: 'write', order: -1, color: Color.metric.data.throughput.write },
      ]);
      tabFactory.addTab('Latency', [
        { metric: 'resp_t_r', order: 1, color: Color.metric.data.latency.read },
        { metric: 'resp_t_w', order: -1, color: Color.metric.data.latency.write },
      ]);
      tabFactory.addTab('Capacity', [
        { metric: 'capacity_used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.data.capacity.used },
        { metric: 'capacity_free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.free },
        { metric: 'capacity_total', order: 2, color: Color.metric.data.capacity.total },
      ]);
    }

    if (itemProperties) {
      tabFactory.addContentTab('Configuration', [
        nodesTable.generateBox(),
      ]);
    }

    const page = new Page(title, tabFactory.getTabs());
    return page;
  }
}

export class WindowsServerPage extends WindowsPage {
  subsystem: string = 'server';
  withItemId: boolean = true;

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Server ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [];
    const summary = await (new Summary(this.itemId, this.request, undefined, this.group_id)).gen();
    if (summary) {
      tabs.push(summary);
    }

    const metricsWrapper = await (new MetricsWrapper(['vCPU'], [this.itemId])).getLastDailyValuesFromTable();
    const maxCpuCore = metricsWrapper[this.itemId]?.['vCPU'];

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.WINDOWS, this.subsystem, [this.itemId]);

    await tabFactory.addSubtabWithPredictions('CPU', 'cpu', 'CPU', [
      { metric: 'cpu_usage', order: 0, color: Color.metric.primary },
      { metric: 'vCPU', order: 1, color: Color.metric.cpu.available },
    ], [
      { metric: 'cpu_usage', color: Color.palette.redDark, frequency: '20m', command: 'predict_cpu', interval: 'month', max: maxCpuCore },
      { metric: 'cpu_usage', color: Color.palette.redDark, frequency: '6h', command: 'predict_cpu', interval: 'year', max: maxCpuCore },
    ]);
    tabFactory.addSubtab('CPU', 'cpu-percent', 'CPU %', { metric: 'cpu_usage_perc', order: 0, color: Color.metric.primary });
    tabFactory.addSubtab('CPU', 'cpu-queue', 'CPU queue', { metric: 'ProcessorQueueLength', order: 0, color: Color.metric.primary });

    tabFactory.addTab('Process', [
      { metric: 'processes', order: 0, color: Color.metric.primary },
      { metric: 'threads', order: 0, color: Color.metric.secondary },
    ], { tabId: 'process' });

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
      const jobIds = jobs.map(job => job.item_id);
      const jobProperties = [
        { label: "User", values: jobUsers },
        { label: "Command", values: jobCommands },
      ];

      tabFactory.setSubsystem('job');
      tabFactory.setItems(jobIds);

      tabFactory.addContentSubtab('Job', 'job-cpu', 'CPU', buildDayWeekMonthContent(
        tabFactory, { metric: 'time_difference', type: CHART_TYPE.area, stacked: true, order: 1 },
        { setAggregated: true, label: 'PID', properties: jobProperties, headerText: 'JOB CPU' },
      ));
      tabFactory.addContentSubtab('Job', 'job-mem', 'Memory', buildDayWeekMonthContent(
        tabFactory, { metric: 'rss', type: CHART_TYPE.area, stacked: true, order: 1 },
        { setAggregated: true, label: 'PID', properties: jobProperties, headerText: 'JOB MEM' },
      ));

      tabFactory.setSubsystem(this.subsystem);
      tabFactory.setItems([this.itemId]);
    }

//    let licenceTable;
//    let itemPropertiesL;
//    const itemPropertiesMax = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'LICENCE_MAX' } });
//    if (itemPropertiesMax) {
//      itemPropertiesL = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'LICENCE_MAX' } });
//      // console.log("moje",itemPropertiesL)
//      // LICENCE header
//      licenceTable = this.table()
//        .addHeader({ value: 'Server' })
//        .addHeader({ value: 'OS' })
//        .addHeader({ value: 'OS version' })
//        .addHeader({ value: 'Last Boot' })
//        .addHeader({ value: 'License' })
//        .addHeader({ value: 'Cores' })
//		.addHeader({ value: 'WWPN Address' })
//        .addHeader({ value: 'Numa Spanning Enabled' })
//        .addHeader({ value: 'Identifying Number' });
//      if (itemPropertiesL) {
//        let licenceLines: { [item_id: string]: { InstanceID: string; OS: string; OS_version: string; LastBoot: string; License: string; Cores: string; CurrentWWNN: string; Numa_Spanning_Enabled: string; IdentifyingNumber: string; }; } = JSON.parse(itemPropertiesL.property_value);
//        for (const itemId in licenceLines) {
//          const line = licenceLines[itemId];
//          licenceTable.addRow([
//            { order: 0, value: line.InstanceID },
//            { order: 1, value: line.OS },
//            { order: 2, value: line.OS_version },
//            { order: 3, value: line.LastBoot },
//            { order: 4, value: line.License },
//            { order: 5, value: line.Cores },
//            { order: 6, value: line.CurrentWWNN },
//            { order: 7, value: line.Numa_Spanning_Enabled },
//            { order: 8, value: line.IdentifyingNumber },
//          ]);
//        }
//      }
//    }
//    else {
//      itemPropertiesL = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'LICENCE' } });
//      // console.log("moje",itemPropertiesL)
//      // LICENCE header
//      licenceTable = this.table()
//        .addHeader({ value: 'Server' })
//        .addHeader({ value: 'OS' })
//        .addHeader({ value: 'OS version' })
//        .addHeader({ value: 'Last Boot' })
//        .addHeader({ value: 'License' })
//        .addHeader({ value: 'Cores' })
//        .addHeader({ value: 'Log.processors' })
//        .addHeader({ value: 'Proc.status ' })
//        .addHeader({ value: 'IdentifyingNumber' });
//      if (itemPropertiesL) {
//        let licenceLines: { [item_id: string]: { InstanceID: string; OS: string; OS_version: string; LastBoot: string; License: string; Cores: string; Log_processors: string; Proc_status: string; IdentifyingNumber: string; }; } = JSON.parse(itemPropertiesL.property_value);
//        for (const itemId in licenceLines) {
//          const line = licenceLines[itemId];
//          licenceTable.addRow([
//            { order: 0, value: line.InstanceID },
//            { order: 1, value: line.OS },
//            { order: 2, value: line.OS_version },
//            { order: 3, value: line.LastBoot },
//            { order: 4, value: line.License },
//            { order: 5, value: line.Cores },
//            { order: 6, value: line.Log_processors },
//            { order: 7, value: line.Proc_status },
//            { order: 8, value: line.IdentifyingNumber },
//          ]);
//        }
//      }
//    }
//    const itemProperties = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'ADAPTERS' } });
//    // console.log("moje",itemProperties)
//    // ADAPTERS header
//    let adaptersTable = this.table()
//      .addHeader({ value: 'Description' })
//      .addHeader({ value: 'DHCP Server' })
//      .addHeader({ value: 'DNS Host Name' })
//      .addHeader({ value: 'IP Address' })
//      .addHeader({ value: 'MAC Address' })
//      .addHeader({ value: 'Service Name' });
//    if (itemProperties) {
//      let adaptersLines: { [item_id: string]: { Description: string; DHCPServer: string; DNSHostName: string; IPAddress: string; MACAddress: string; ServiceName: string; }; } = JSON.parse(itemProperties.property_value);
//      for (const itemId in adaptersLines) {
//        const line = adaptersLines[itemId];
//        adaptersTable.addRow([
//          { order: 0, value: line.Description },
//          { order: 1, value: line.DHCPServer },
//          { order: 2, value: line.DNSHostName },
//          { order: 3, value: line.IPAddress },
//          { order: 4, value: line.MACAddress },
//          { order: 5, value: line.ServiceName },
//        ]);
//      }
//    }
//    const itemPropertiesV = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'VM_CONF' } });
//    // console.log("moje",itemPropertiesV)
//    // VM_CONF header
//    let vm_confTable = this.table()
//      .addHeader({ value: 'VM' })
//      .addHeader({ value: 'vCPU' })
//      .addHeader({ value: 'Reservation' })
//      .addHeader({ value: 'Max Limit' })
//      .addHeader({ value: 'Weight' })
//      .addHeader({ value: 'Enabled state or Uptime' })
//      .addHeader({ value: 'Heart Beat' })
//      .addHeader({ value: 'Mac Address' })
//      .addHeader({ value: 'Dynamic Mem' })
//      .addHeader({ value: 'Memory' })
//      .addHeader({ value: 'Time Sync' })
//      .addHeader({ value: 'Vss Status' });
//    if (itemPropertiesV) {
//      let vm_confLines: { [item_id: string]: { VM: string; vCPU: string; Reservation: string; Max_Limit: string; Weight: string; Enabled_state_or_Uptime: string; HeartBeat: string, MacAddr: string, DynamicMem: string, Memory: string, TimeSync: string, Vss_Status: string; }; } = JSON.parse(itemPropertiesV.property_value);
//      for (const itemId in vm_confLines) {
//        const line = vm_confLines[itemId];
//        vm_confTable.addRow([
//          { order: 0, value: line.VM },
//          { order: 1, value: line.vCPU },
//          { order: 2, value: line.Reservation },
//          { order: 3, value: line.Max_Limit },
//          { order: 4, value: line.Weight },
//          { order: 5, value: line.Enabled_state_or_Uptime },
//          { order: 6, value: line.HeartBeat },
//          { order: 7, value: line.MacAddr },
//          { order: 8, value: line.DynamicMem },
//          { order: 9, value: line.Memory },
//          { order: 10, value: line.TimeSync },
//          { order: 11, value: line.Vss_Status },
//        ]);
//      }
//    }
//
//    const itemPropertiesD = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'VM_VHD_CONF' } });
//    // console.log("moje",itemPropertiesD)
//    // VM_VHD_CONF header
//    let vm_vhd_confTable = this.table()
//      .addHeader({ value: 'VM' })
//      .addHeader({ value: 'Controller' })
//      .addHeader({ value: 'Location' })
//      .addHeader({ value: 'Path' });
//    if (itemPropertiesV) {
//      let vm_vhd_confLines: { [item_id: string]: { VM: string; Controller: string; Location: string; Path: string; }; } = JSON.parse(itemPropertiesD.property_value);
//      for (const itemId in vm_vhd_confLines) {
//        const line = vm_vhd_confLines[itemId];
//        vm_vhd_confTable.addRow([
//          { order: 0, value: line.VM },
//          { order: 1, value: line.Controller },
//          { order: 2, value: line.Location },
//          { order: 3, value: line.Path },
//        ]);
//      }
//    }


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
    if (vms.length !== 0) {
      tabFactory.setSubsystem('vm');
      tabFactory.setItems(vms.map(item => item.item_id));
      tabFactory.addTab('VM aggregated', { metric: 'cpu_utilization_cores', type: CHART_TYPE.area, stacked: true, order: 0 }, { setAggregated: true });
      tabFactory.setSubsystem(this.subsystem);
      tabFactory.setItems([this.itemId]);
    }

    tabFactory.addSubtab('Memory', 'memory', 'Memory', [
      { metric: 'used_bytes', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.memory.used },
      { metric: 'cache_bytes', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.memory.cache },
      { metric: 'avail_m_bytes', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.metric.memory.free },
    ]);
    tabFactory.addSubtab('Memory', 'memory-percent', 'Memory %', { metric: 'memory_percent', order: 0, color: Color.metric.primary });
    tabFactory.addSubtab('Memory', 'paging-1', 'Paging 1', [
      { metric: 'pages_output_persec', order: 1, color: Color.metric.secondary },
      { metric: 'pages_input_persec', order: -1, color: Color.metric.primary },
    ]);
    tabFactory.addSubtab('Memory', 'paging-2', 'Paging 2', { metric: 'disk_tranfers_persec', order: 1, color: Color.metric.secondary });

    tabFactory.addSubtab('Disk', 'io', 'IO', [
      { metric: 'disk_reads_persec', order: 1, color: Color.metric.iops.read },
      { metric: 'disk_writes_persec', order: -1, color: Color.metric.iops.write },
    ]);
    tabFactory.addSubtab('Disk', 'data', 'Data', [
      { metric: 'disk_read_bytes_persec', order: 1, color: Color.metric.data.throughput.read },
      { metric: 'disk_write_bytes_persec', order: -1, color: Color.metric.data.throughput.write },
    ]);

    let fixed_disk = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'fixed_disk',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });
    tabFactory.addTab('LAN', [
      { metric: 'bytes_received_persec', order: -1, color: Color.metric.network.throughput.read },
      { metric: 'bytes_sent_persec', order: 1, color: Color.metric.network.throughput.write },
    ]);

    tabs.push(...tabFactory.getTabs());

// subtab Server
    const w_server = await this.objectItemsRepository.findBy({
		hw_type: this.hwType,
		item_id: this.itemId
	});
	// itemId: this.itemId
    // console.log("my win server",w_server)
    const licenceTablex = new ConfigurationTable(w_server.map( server => server.item_id), [
      'OS', 'OS_version', 'Last_Boot', 'Licence', 'Cores', 'Log_processors', 'Processor_status', 'TotalVisibleMemory', 'IdentifyingNumber'
    ]);
    // console.log("my win licenceTablex",licenceTablex)
    licenceTablex.setItemLabel('Server');
    licenceTablex.setAcl(this.request);


// subtab Net Adapter
    const net_adaptersx = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
 	  subsystem: 'net_adapter',
      parents: {
        parent: this.itemId
      }
    });
    // console.log("moje win net_adaptersx",net_adaptersx)
    const adaptersTablex = new ConfigurationTable(net_adaptersx.map( net_adapter => net_adapter.item_id), [
         'DHCPServer', 'DNSHostName', 'IPAddress', 'MACAddress', 'ServiceName'
    ]);
	// console.log("moje win adaptersTablex",adaptersTablex)

    adaptersTablex.setItemLabel('Description');
    adaptersTablex.setAcl(this.request);
    //   adaptersTablex.sortByColumn(0, 'desc', true);

// subtab VMs if there are any - not for standalone server
    const vmsx = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
 	  subsystem: 'vm',
      parents: {
        parent: this.itemId
      }
    });
    // console.log("moje win vms",vmsx)

    const vm_confTablex = new ConfigurationTable(vmsx.map(vm => vm.item_id), [
         'vCPU','Reservation','Max_Limit','Weight','Enabled_state_or_Uptime','HeartBeat','MacAddr','DynamicMem','Memory','wwns','Volume_total','Volume_used','TimeSync','Vss_Status'
    ]);
	// console.log("moje win vm_confTablex",vm_confTablex)

    vm_confTablex.setItemLabel('VM');
    vm_confTablex.setAcl(this.request);
    //   vm_confTablex.sortByColumn(0, 'desc', true);

// subtab disk controller
    const controllers = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
 	  subsystem: 'controller',
      parents: {
        parent: this.itemId
      }
    });
    // console.log("xx---moje win controllers",controllers)
    const vm_vhd_confTablex = new ConfigurationTable(controllers.map( controller => controller.item_id), [
         'Location', 'Path'
    ], ['vm']);
	// console.log("xx---moje win vm_vhd_confTablex",vm_vhd_confTablex)
    vm_vhd_confTablex.setItemLabel('Controller');
    vm_vhd_confTablex.setAcl(this.request);
    //   vm_vhd_confTablex.sortByColumn(0, 'desc', true);


//    if (itemProperties && itemPropertiesL) {
      tabs.push({
        title: 'Configuration',
        content: [],
        subTabs: [
          { title: 'OS', content: [await licenceTablex.generate()] },
          { title: 'Network', content: [await adaptersTablex.generate()] },
          { title: 'VM', content: [await vm_confTablex.generate()] },
          { title: 'Disk', content: [await vm_vhd_confTablex.generate()] },
        ],
      });
//    }

    let server_storages = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'fixed_disk',
        parents: {
          parent: this.itemId,
        },
      },
      relations: {
        parents: true,
        properties: true,
      },
    });
    // console.log("moje fixed disk",server_storages);

    const configurationTableStorages = this.configTable(server_storages.map(fixed_disk => fixed_disk.item_id), ['TotalSpace', 'UsedSpace', 'FreeSpace', 'wwns', 'FriendlyName']);
    configurationTableStorages.setItemLabel("Storage");
    configurationTableStorages.setAcl(this.request);

    tabs.push({
      title: 'Storage',
      content: [
        await configurationTableStorages.generate(),
      ],
    });


    const page = new Page(title, tabs);
    return page;
  }
}

export class WindowsS2ddiskPage extends WindowsPage {
  subsystem: string = 's2d_disk';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'S2D Disk ' + (item !== null ? item.label : this.itemId);

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.WINDOWS, this.subsystem, [this.itemId]);

    tabFactory.addTab('IO', [
      { metric: 'read_io', order: 1, color: Color.metric.iops.read },
      { metric: 'write_io', order: -1, color: Color.metric.iops.write },
    ]);
    tabFactory.addTab('Data', [
      { metric: 'read', order: 1, color: Color.metric.data.throughput.read },
      { metric: 'write', order: -1, color: Color.metric.data.throughput.write },
    ]);
    tabFactory.addTab('Latency', [
      { metric: 'resp_t_r', order: 1, color: Color.metric.data.latency.read },
      { metric: 'resp_t_w', order: -1, color: Color.metric.data.latency.write },
    ]);

    const page = new Page(title, tabFactory.getTabs());
    return page;
  }
}

export class WindowsS2dvolumePage extends WindowsPage {
  subsystem: string = 's2d_volume';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'S2D Volume ' + (item !== null ? item.label : this.itemId);

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.WINDOWS, this.subsystem, [this.itemId]);

    tabFactory.addTab('IO', [
      { metric: 'read_io', order: 1, color: Color.metric.iops.read },
      { metric: 'write_io', order: -1, color: Color.metric.iops.write },
    ]);
    tabFactory.addTab('Data', [
      { metric: 'read', order: 1, color: Color.metric.data.throughput.read },
      { metric: 'write', order: -1, color: Color.metric.data.throughput.write },
    ]);
    tabFactory.addTab('Latency', [
      { metric: 'resp_t_r', order: 1, color: Color.metric.data.latency.read },
      { metric: 'resp_t_w', order: -1, color: Color.metric.data.latency.write },
    ]);
    tabFactory.addTab('Capacity', [
      { metric: 'capacity_used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.data.capacity.used },
      { metric: 'capacity_free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.free },
      { metric: 'capacity_total', order: 2, color: Color.metric.data.capacity.total },
    ]);

    const page = new Page(title, tabFactory.getTabs());
    return page;
  }
}

export class WindowsVmtopPage extends WindowsPage {
  title: string = 'VM TOP';

  async getPage() {
    const top = new Top();
    top.setSubsystem('windows', 'vm');
    top.setParentSubsystem('server');
    top.setAcl(this.request);

    const tabs = await top.genTabs();

    const customTop = CustomTop.generateRequestBox(
      this.hwType,
      'vm',
      undefined,
      ['server'],
      undefined,
      true,
      true);

    tabs.push({
      title: 'Custom',
      content: [customTop],
    });

    const page = new Page(this.title, tabs);
    return page;
  }
}

export class WindowsTopologyPage extends WindowsPage {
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

export class WindowsHeatmapPage extends WindowsPage {
  title: string = 'Heatmap';

  async getPage() {
    let title = 'Heatmap';

    let tabs: Tab[] = [];

    // VM heatmap
    tabs.push({
      title: 'VM',
      content:
        Object.values(await new Heatmap('windows', 'vm', true)
          .virtHeatmapBox(this.request))
    });

    // VM table
    let vmTable = this.table()
      .addHeader({ value: 'Server' })
      .addHeader({ value: 'VM' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' })
      .addHeader({ value: 'Memory', unit: UNIT.percent, number: true, styleClass: 'heatmap' });

    let vms = await this.objectItemsRepository.find({
      where: {
        hw_type: 'windows',
        subsystem: 'vm',
        parents: {
          _parent: {
            subsystem: 'server'
          }
        }
      },
      relations: {
        heatmaps: true,
        parents: {
          _parent: true
        }
      }
    });

    // ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, vms.map(item => item.item_id));
      vms = vms.filter(item => ids.includes(item.item_id));
    }

    for (const vm of vms) {
      const server = vm.parents.find(parent => parent._parent.subsystem === 'server');
      const cpu = vm.heatmaps.find(heatmap => heatmap.metric === 'cpu_usage_proc');
      const memory = vm.heatmaps.find(heatmap => heatmap.metric === 'memory_proc');
      vmTable.addRow([
        { order: 0, value: server._parent.label },
        { order: 1, value: vm.label, url: URL.generate('windows', 'vm', vm.item_id) },
        { order: 2, value: cpu ? cpu.value : null },
        { order: 3, value: memory ? memory.value : null },
      ]);
    }

    vmTable.sortByIndex(2);
    vmTable.setBoxExport("windows_heatmap_vm_export");

    tabs.push({
      title: 'VM table',
      content: [vmTable.generateBox()],
    });

    // Server heatmap
    tabs.push({
      title: 'Server',
      content:
        Object.values(await new Heatmap('windows', 'server', true)
          .virtHeatmapBox(this.request))
    });

    // Server table
    let serverTable = this.table()
      .addHeader({ value: 'Server' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' })
      .addHeader({ value: 'Memory', unit: UNIT.percent, number: true, styleClass: 'heatmap' });

    let servers = await this.objectItemsRepository.find({
      where: {
        hw_type: 'windows',
        subsystem: 'server'
      },
      relations: {
        heatmaps: true,
        parents: {
          _parent: true
        }
      }
    });

    // ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, servers.map(item => item.item_id));
      servers = servers.filter(item => ids.includes(item.item_id));
    }

    for (const server of servers) {
      const cpu = server.heatmaps.find(heatmap => heatmap.metric === 'cpu_usage_perc');
      const memory = server.heatmaps.find(heatmap => heatmap.metric === 'memory_percent');
      serverTable.addRow([
        { order: 0, value: server.label ? server.label : null, url: server ? URL.generate('windows', 'server', server.item_id) : undefined },
        { order: 1, value: cpu ? cpu.value : null },
        { order: 2, value: memory ? memory.value : null },
      ]);
    }
    serverTable.sortByIndex(1);
    serverTable.setBoxExport("windows_heatmap_server_export");
    tabs.push({
      title: 'Server table',
      content: [serverTable.generateBox()],
    });

    const page = new Page(title, tabs);
    return page;
  }
}

export class WindowsAdvisorPage extends WindowsPage {
  advisor = new Advisor(this.hwType);

  async getPage() {
    return this.advisor.getPage('vm');
  }

  async getTab(tabName: string): Promise<Tab> {
    return await this.advisor.getTab(tabName, this.request, this.objectItemsRepository);
  }
}
