import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE, TEXT_STYLE_CLASS, GRAPH_INTERVAL } from '@xormon/common/constants/pageResponse.constants';
import { Color } from '@const/color.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { MenuFolder, MenuLink, Newable } from "@xormon/common/menuResponse.dto";
import { Page, Tab, Metric, ChartType, MetricAggregate, FourGraphBox, TextBox, MultiGraphBox, SingleGraphBox, MenuFormPageItem, GraphBaseInterval } from "@xormon/common/pageResponse.dto";
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { ItemPropertiesWrapper } from '@xormon/service/configuration/ItemPropertiesWrapper';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { Prediction } from '@xormon/service/metrics/Prediction';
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

    menuItems.push(...await getGroupFoldersMenu(this.request, 'windows/group', 'group', WindowsGroupFolder, undefined, this.hwType));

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
    const tabs: Tab[] = [];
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

    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('server', 'cpu_usage')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used),
          ],
          uuids: serverIds,
          aggregated: true,
          withoutDeleted: true,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'CPU %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('server', 'cpu_usage_perc')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used)
          ],
          uuids: serverIds,
          aggregated: true,
          withoutDeleted: true,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Memory Used %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('server', 'memory_percent')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.memory.used)
          ],
          uuids: serverIds,
          aggregated: true,
          withoutDeleted: true,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Memory Used',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('server', 'used_bytes')
              .getGraph(CHART_TYPE.area, true, 0, Color.metric.memory.used)
          ],
          uuids: serverIds,
          aggregated: true,
          withoutDeleted: true,
        } as FourGraphBox
      ],
    });

    tabs.push({
      title: 'Memory Free',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('server', 'avail_m_bytes')
              .getGraph(CHART_TYPE.area, true, 2, Color.metric.memory.free),
          ],
          uuids: serverIds,
          aggregated: true,
          withoutDeleted: true,
        } as FourGraphBox
      ],
    });

    this.page = new Page("Windows Server Group Totals", tabs);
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

    let tabs: Tab[] = [];
    tabs.push({
      title: 'Capacity',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('fixed_disk', 'Size')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.capacity.available),
            new WindowsMetrics.Metric('fixed_disk', 'UsedSpace')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.data.capacity.used),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Used %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('fixed_disk', 'disk_percent_used')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.capacity.used),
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
            new WindowsMetrics.Metric('fixed_disk', 'DiskReadBytesPersec')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.throughput.read),
            new WindowsMetrics.Metric('fixed_disk', 'DiskWriteBytesPerse')
              .getGraph(CHART_TYPE.line, false, -1, Color.metric.data.throughput.write)
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'IO',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('fixed_disk', 'DiskReadsPersec')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.iops.read),
            new WindowsMetrics.Metric('fixed_disk', 'DiskWritesPersec')
              .getGraph(CHART_TYPE.line, false, -1, Color.metric.iops.write)
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Latency',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('fixed_disk', 'AvgDisksecPerRead')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.latency.read),
            new WindowsMetrics.Metric('fixed_disk', 'AvgDisksecPerWrite')
              .getGraph(CHART_TYPE.line, false, -1, Color.metric.data.latency.write)
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    const page = new Page(title, tabs);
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
    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('vm', 'cpu_utilization_cores')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used),
            new WindowsMetrics.Metric('vm', 'vmCPU')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.cpu.available)
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'CPU %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('vm', 'cpu_usage_perc')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used)
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Memory',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('vm', 'memory_total')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.memory.total),
            new WindowsMetrics.Metric('vm', 'memory_used')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.memory.used),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Memory %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('vm', 'memory_usage_perc')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.memory.used)
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Disk',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('vm', 'disk_read_bytes_persec')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.throughput.read),
            new WindowsMetrics.Metric('vm', 'disk_write_bytes_persec')
              .getGraph(CHART_TYPE.line, false, -1, Color.metric.data.throughput.write)
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'LAN',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('vm', 'bytes_received_persec')
              .getGraph(CHART_TYPE.line, false, -1, Color.metric.network.throughput.read),
            new WindowsMetrics.Metric('vm', 'bytes_sent_persec')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.network.throughput.write)
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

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

    let tabs: Tab[] = [];

    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('cluster', 'cpu_usage')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used),
            new WindowsMetrics.Metric('cluster', 'vCPU')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.available)
          ],
          uuids: [this.itemId],
          aggregated: false,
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
      title: 'VM aggregated',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('vm', 'cpu_utilization_cores')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: vms.map(item => item.item_id),
          aggregated: true,
        } as FourGraphBox
      ],
    });
    tabs.push({
      title: 'Memory',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('cluster', 'used_bytes')
              .getGraph(CHART_TYPE.area, true, 0, Color.metric.memory.used),
            new WindowsMetrics.Metric('cluster', 'cache_bytes')
              .getGraph(CHART_TYPE.area, true, 1, Color.metric.memory.cache),
            new WindowsMetrics.Metric('cluster', 'avail_m_bytes')
              .getGraph(CHART_TYPE.area, true, 2, Color.metric.memory.available),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Memory %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('cluster', 'memory_percent')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.memory.used)
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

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

    tabs.push({
      title: 'Nodes',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('server', 'cpu_usage')
              .getAggrGraph(CHART_TYPE.line, false, 0, METRIC_AGGREGATE.items)
          ],
          uuids: servers.map(server => server.item_id),
          aggregated: true,
        } as FourGraphBox,
      ],
    });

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
      tabs.push({
        title: 'IO',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new WindowsMetrics.Metric('s2d_cluster', 'read_io')
                .getGraph(CHART_TYPE.line, false, 1, Color.metric.iops.read),
              new WindowsMetrics.Metric('s2d_cluster', 'write_io')
                .getGraph(CHART_TYPE.line, false, -1, Color.metric.iops.write),
            ],
            uuids: [s2dcluster.item_id],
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
              new WindowsMetrics.Metric('s2d_cluster', 'read')
                .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.throughput.read),
              new WindowsMetrics.Metric('s2d_cluster', 'write')
                .getGraph(CHART_TYPE.line, false, -1, Color.metric.data.throughput.write),
            ],
            uuids: [s2dcluster.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
      tabs.push({
        title: 'Latency',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new WindowsMetrics.Metric('s2d_cluster', 'resp_t_r')
                .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.latency.read),
              new WindowsMetrics.Metric('s2d_cluster', 'resp_t_w')
                .getGraph(CHART_TYPE.line, false, -1, Color.metric.data.latency.write),
            ],
            uuids: [s2dcluster.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
      tabs.push({
        title: 'Capacity',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new WindowsMetrics.Metric('s2d_cluster', 'capacity_used')
                .getGraph(CHART_TYPE.area, true, 0, Color.metric.data.capacity.used),
              new WindowsMetrics.Metric('s2d_cluster', 'capacity_free')
                .getGraph(CHART_TYPE.area, true, 1, Color.metric.data.capacity.free),
              new WindowsMetrics.Metric('s2d_cluster', 'capacity_total')
                .getGraph(CHART_TYPE.line, false, 2, Color.metric.data.capacity.total),
            ],
            uuids: [s2dcluster.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }

    if (itemProperties) {
      tabs.push({
        title: 'Configuration',
        content: [
          nodesTable.generateBox(),
        ],
      });
    }

    const page = new Page(title, tabs);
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
              new WindowsMetrics.Metric('server', 'cpu_usage')
                .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary),
              new WindowsMetrics.Metric('server', 'vCPU')
                .getGraph(CHART_TYPE.line, false, 1, Color.metric.cpu.available)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
          await Prediction.generatePredictionBox({
            item_id: this.itemId,
            metric: new WindowsMetrics.Metric('server', 'cpu_usage').getGraph(CHART_TYPE.line, false, 0, Color.palette.redDark),
            other_metrics: [],
            frequency: '6h',
            command: 'predict_cpu',
            interval: 'year',
            max: maxCpuCore,
          }),
          await Prediction.generatePredictionBox({
            item_id: this.itemId,
            metric: new WindowsMetrics.Metric('server', 'cpu_usage').getGraph(CHART_TYPE.line, false, 0, Color.palette.redDark),
            other_metrics: [],
            frequency: '5m',
            command: 'predict_cpu',
            interval: 'month',
            max: maxCpuCore,
          }),
        ],
      }, {
        title: 'CPU %',
        tabId: 'cpu-percent',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new WindowsMetrics.Metric('server', 'cpu_usage_perc')
                .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      }, {
        title: 'CPU queue',
        tabId: 'cpu-queue',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new WindowsMetrics.Metric('server', 'ProcessorQueueLength')
                .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      }]
    });

    tabs.push({
      title: 'Process',
      tabId: 'process',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('server', 'processes')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary),
            new WindowsMetrics.Metric('server', 'threads')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.secondary),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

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
            title: 'CPU',
            tabId: 'job-cpu',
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
                      new WindowsMetrics.Metric('job', 'time_difference')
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
                      new WindowsMetrics.Metric('job', 'time_difference')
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
                  new WindowsMetrics.Metric('job', 'time_difference')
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
            title: 'Memory',
            tabId: 'job-mem',
            content: [
              {
                type: BOX_TYPE.TextBox,
                styleClass: TEXT_STYLE_CLASS.h2,
                text: "JOB MEM"
              } as TextBox,
              {
                type: BOX_TYPE.MultiGraphBox,
                graphs: [
                  {
                    metrics: [
                      new WindowsMetrics.Metric('job', 'rss')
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
                      new WindowsMetrics.Metric('job', 'rss')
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
                  new WindowsMetrics.Metric('job', 'rss')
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
              } as SingleGraphBox,
            ]
          }
        ]
      });
    }

    let licenceTable;
    let itemPropertiesL;
    const itemPropertiesMax = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'LICENCE_MAX' } });
    if (itemPropertiesMax) {
      itemPropertiesL = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'LICENCE_MAX' } });
      // console.log("moje",itemPropertiesL)
      // LICENCE header
      licenceTable = this.table()
        .addHeader({ value: 'InstanceID' })
        .addHeader({ value: 'OS' })
        .addHeader({ value: 'OS-version' })
        .addHeader({ value: 'LastBoot' })
        .addHeader({ value: 'License' })
        .addHeader({ value: 'Cores' })
        .addHeader({ value: 'Min_MacAddress' })
        .addHeader({ value: 'Max_MacAddress' })
        .addHeader({ value: 'Min_WWPNAddress' })
        .addHeader({ value: 'Max_WWPNAddress' })
        .addHeader({ value: 'Numa_Spanning_Enabled' })
        .addHeader({ value: 'IdentifyingNumber' });
      if (itemPropertiesL) {
        let licenceLines: { [item_id: string]: { InstanceID: string; OS: string; OS_version: string; LastBoot: string; License: string; Cores: string; Min_MacAddress: string; Max_MacAddress: string; Min_WWPNAddress: string; Max_WWPNAddress: string; Numa_Spanning_Enabled: string; IdentifyingNumber: string; }; } = JSON.parse(itemPropertiesL.property_value);
        for (const itemId in licenceLines) {
          const line = licenceLines[itemId];
          licenceTable.addRow([
            { order: 0, value: line.InstanceID },
            { order: 1, value: line.OS },
            { order: 2, value: line.OS_version },
            { order: 3, value: line.LastBoot },
            { order: 4, value: line.License },
            { order: 5, value: line.Cores },
            { order: 6, value: line.Min_MacAddress },
            { order: 7, value: line.Max_MacAddress },
            { order: 8, value: line.Min_WWPNAddress },
            { order: 9, value: line.Max_WWPNAddress },
            { order: 10, value: line.Numa_Spanning_Enabled },
            { order: 11, value: line.IdentifyingNumber },
          ]);
        }
      }
    }
    else {
      itemPropertiesL = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'LICENCE' } });
      // console.log("moje",itemPropertiesL)
      // LICENCE header
      licenceTable = this.table()
        .addHeader({ value: 'InstanceID' })
        .addHeader({ value: 'OS' })
        .addHeader({ value: 'OS-version' })
        .addHeader({ value: 'LastBoot' })
        .addHeader({ value: 'License' })
        .addHeader({ value: 'Cores' })
        .addHeader({ value: 'Log.processors' })
        .addHeader({ value: 'Proc.status' })
        .addHeader({ value: 'IdentifyingNumber' });
      if (itemPropertiesL) {
        let licenceLines: { [item_id: string]: { InstanceID: string; OS: string; OS_version: string; LastBoot: string; License: string; Cores: string; Log_processors: string; Proc_status: string; IdentifyingNumber: string; }; } = JSON.parse(itemPropertiesL.property_value);
        for (const itemId in licenceLines) {
          const line = licenceLines[itemId];
          licenceTable.addRow([
            { order: 0, value: line.InstanceID },
            { order: 1, value: line.OS },
            { order: 2, value: line.OS_version },
            { order: 3, value: line.LastBoot },
            { order: 4, value: line.License },
            { order: 5, value: line.Cores },
            { order: 6, value: line.Log_processors },
            { order: 7, value: line.Proc_status },
            { order: 8, value: line.IdentifyingNumber },
          ]);
        }
      }
    }
    const itemProperties = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'ADAPTERS' } });
    // console.log("moje",itemProperties)
    // ADAPTERS header
    let adaptersTable = this.table()
      .addHeader({ value: 'Description' })
      .addHeader({ value: 'DHCPServer' })
      .addHeader({ value: 'DNSHostName' })
      .addHeader({ value: 'IPAddress' })
      .addHeader({ value: 'MACAddress' })
      .addHeader({ value: 'ServiceName' })
      .addHeader({ value: 'SettingID' });
    if (itemProperties) {
      let adaptersLines: { [item_id: string]: { Description: string; DHCPServer: string; DNSHostName: string; IPAddress: string; MACAddress: string; ServiceName: string; SettingID: string; }; } = JSON.parse(itemProperties.property_value);
      for (const itemId in adaptersLines) {
        const line = adaptersLines[itemId];
        adaptersTable.addRow([
          { order: 0, value: line.Description },
          { order: 1, value: line.DHCPServer },
          { order: 2, value: line.DNSHostName },
          { order: 3, value: line.IPAddress },
          { order: 4, value: line.MACAddress },
          { order: 5, value: line.ServiceName },
          { order: 6, value: line.SettingID },
        ]);
      }
    }
    const itemPropertiesV = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'VM_CONF' } });
    // console.log("moje",itemPropertiesV)
    // VM_CONF header
    let vm_confTable = this.table()
      .addHeader({ value: 'VM' })
      .addHeader({ value: 'vCPU' })
      .addHeader({ value: 'Reservation' })
      .addHeader({ value: 'Max_Limit' })
      .addHeader({ value: 'Weight' })
      .addHeader({ value: 'Enabled_state_or_Uptime' })
      .addHeader({ value: 'HeartBeat' })
      .addHeader({ value: 'MacAddr' })
      .addHeader({ value: 'DynamicMem' })
      .addHeader({ value: 'TimeSync' })
      .addHeader({ value: 'Vss_Status' });
    if (itemPropertiesV) {
      let vm_confLines: { [item_id: string]: { VM: string; vCPU: string; Reservation: string; Max_Limit: string; Weight: string; Enabled_state_or_Uptime: string; HeartBeat: string, MacAddr: string, DynamicMem: string, TimeSync: string, Vss_Status: string; }; } = JSON.parse(itemPropertiesV.property_value);
      for (const itemId in vm_confLines) {
        const line = vm_confLines[itemId];
        vm_confTable.addRow([
          { order: 0, value: line.VM },
          { order: 1, value: line.vCPU },
          { order: 2, value: line.Reservation },
          { order: 3, value: line.Max_Limit },
          { order: 4, value: line.Weight },
          { order: 5, value: line.Enabled_state_or_Uptime },
          { order: 6, value: line.HeartBeat },
          { order: 6, value: line.MacAddr },
          { order: 6, value: line.DynamicMem },
          { order: 6, value: line.TimeSync },
          { order: 6, value: line.Vss_Status },
        ]);
      }
    }
    const itemPropertiesD = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'VM_VHD_CONF' } });
    // console.log("moje",itemPropertiesD)
    // VM_VHD_CONF header
    let vm_vhd_confTable = this.table()
      .addHeader({ value: 'VM' })
      .addHeader({ value: 'Controller' })
      .addHeader({ value: 'Location' })
      .addHeader({ value: 'Path' });
    if (itemPropertiesV) {
      let vm_vhd_confLines: { [item_id: string]: { VM: string; Controller: string; Location: string; Path: string; }; } = JSON.parse(itemPropertiesD.property_value);
      for (const itemId in vm_vhd_confLines) {
        const line = vm_vhd_confLines[itemId];
        vm_vhd_confTable.addRow([
          { order: 0, value: line.VM },
          { order: 1, value: line.Controller },
          { order: 2, value: line.Location },
          { order: 3, value: line.Path },
        ]);
      }
    }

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
      tabs.push({
        title: 'VM aggregated',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new WindowsMetrics.Metric('vm', 'cpu_utilization_cores')
                .getAggrGraph(CHART_TYPE.area, true, 0)
            ],
            uuids: vms.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox
        ],
      });
    }

    tabs.push({
      title: 'Memory',
      content: [],
      subTabs: [{
        title: 'Memory',
        tabId: 'memory',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new WindowsMetrics.Metric('server', 'used_bytes')
                .getGraph(CHART_TYPE.area, true, 0, Color.metric.memory.used),
              new WindowsMetrics.Metric('server', 'cache_bytes')
                .getGraph(CHART_TYPE.area, true, 1, Color.metric.memory.cache),
              new WindowsMetrics.Metric('server', 'avail_m_bytes')
                .getGraph(CHART_TYPE.area, true, 2, Color.metric.memory.free),
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      }, {
        title: 'Memory%',
        tabId: 'memory-percent',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new WindowsMetrics.Metric('server', 'memory_percent')
                .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      }, {
        title: 'Paging 1',
        tabId: 'paging-1',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new WindowsMetrics.Metric('server', 'pages_output_persec')
                .getGraph(CHART_TYPE.line, false, 1, Color.metric.secondary),
              new WindowsMetrics.Metric('server', 'pages_input_persec')
                .getGraph(CHART_TYPE.line, false, -1, Color.metric.primary),
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      }, {
        title: 'Paging 2',
        tabId: 'paging-2',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new WindowsMetrics.Metric('server', 'disk_tranfers_persec')
                .getGraph(CHART_TYPE.line, false, 1, Color.metric.secondary),
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      }]
    });

    tabs.push({
      title: 'Disk',
      content: [],
      subTabs: [{
        title: 'IO',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new WindowsMetrics.Metric('server', 'disk_reads_persec')
                .getGraph(CHART_TYPE.line, false, 1, Color.metric.iops.read),
              new WindowsMetrics.Metric('server', 'disk_writes_persec')
                .getGraph(CHART_TYPE.line, false, -1, Color.metric.iops.write)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      }, {
        title: 'Data',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new WindowsMetrics.Metric('server', 'disk_read_bytes_persec')
                .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.throughput.read),
              new WindowsMetrics.Metric('server', 'disk_write_bytes_persec')
                .getGraph(CHART_TYPE.line, false, -1, Color.metric.data.throughput.write)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ]
      }]
    });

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
    tabs.push({
      title: 'LAN',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('server', 'bytes_received_persec')
              .getGraph(CHART_TYPE.line, false, -1, Color.metric.network.throughput.read),
            new WindowsMetrics.Metric('server', 'bytes_sent_persec')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.network.throughput.write)
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    if (itemProperties && itemPropertiesL) {
      tabs.push({
        title: 'Configuration',
        content: [
          licenceTable.generateBox(),
          adaptersTable.generateBox(),
          vm_confTable.generateBox(),
          vm_vhd_confTable.generateBox(),
        ],
      });
    }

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

    const configurationTableStorages = this.configTable(server_storages.map(fixed_disk => fixed_disk.item_id), ['TotalSpace', 'UsedSpace', 'FreeSpace']);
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

    let tabs: Tab[] = [];
    tabs.push({
      title: 'IO',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('s2d_disk', 'read_io')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.iops.read),
            new WindowsMetrics.Metric('s2d_disk', 'write_io')
              .getGraph(CHART_TYPE.line, false, -1, Color.metric.iops.write),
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
            new WindowsMetrics.Metric('s2d_disk', 'read')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.throughput.read),
            new WindowsMetrics.Metric('s2d_disk', 'write')
              .getGraph(CHART_TYPE.line, false, -1, Color.metric.data.throughput.write),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Latency',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('s2d_disk', 'resp_t_r')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.latency.read),
            new WindowsMetrics.Metric('s2d_disk', 'resp_t_w')
              .getGraph(CHART_TYPE.line, false, -1, Color.metric.data.latency.write),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    const page = new Page(title, tabs);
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

    let tabs: Tab[] = [];
    tabs.push({
      title: 'IO',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('s2d_volume', 'read_io')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.iops.read),
            new WindowsMetrics.Metric('s2d_volume', 'write_io')
              .getGraph(CHART_TYPE.line, false, -1, Color.metric.iops.write),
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
            new WindowsMetrics.Metric('s2d_volume', 'read')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.throughput.read),
            new WindowsMetrics.Metric('s2d_volume', 'write')
              .getGraph(CHART_TYPE.line, false, -1, Color.metric.data.throughput.write),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Latency',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('s2d_volume', 'resp_t_r')
              .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.latency.read),
            new WindowsMetrics.Metric('s2d_volume', 'resp_t_w')
              .getGraph(CHART_TYPE.line, false, -1, Color.metric.data.latency.write),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Capacity',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new WindowsMetrics.Metric('s2d_volume', 'capacity_used')
              .getGraph(CHART_TYPE.area, true, 0, Color.metric.data.capacity.used),
            new WindowsMetrics.Metric('s2d_volume', 'capacity_free')
              .getGraph(CHART_TYPE.area, true, 1, Color.metric.data.capacity.free),
            new WindowsMetrics.Metric('s2d_volume', 'capacity_total')
              .getGraph(CHART_TYPE.line, false, 2, Color.metric.data.capacity.total),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    const page = new Page(title, tabs);
    return page;
  }
}

export class WindowsMetrics {
  static Metric = class extends Metric {
    constructor(subsystem: string, metric: string) {
      super();
      this.metric = metric;

      const definition = MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, HwTypeKey.WINDOWS, subsystem, metric);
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
