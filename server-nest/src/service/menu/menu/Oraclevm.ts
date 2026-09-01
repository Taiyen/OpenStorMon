import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE } from '@xormon/common/constants/pageResponse.constants';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@xormon/common/menuResponse.dto';
import { ChartType, FourGraphBox, Metric, MetricAggregate, Page, Tab } from '@xormon/common/pageResponse.dto';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { Color } from '@const/color.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { Top } from './Top';
import { URL } from './URL';
import { Heatmap } from './Heatmap';
import { Table } from './Table';
import { ConfigurationTable } from './ConfigurationTable';
import { Prediction } from '@xormon/service/metrics/Prediction';
import { AbstractFolder, AbstractPage } from "./AbstractMenu";
import { CustomTop } from './CustomTop';

const cpu_peak_help = {
  url: "https://xormon.com/max_vrs_average.php",
  text: "How it works?",
}
export class OraclevmFolder extends AbstractFolder {
  hwType: string = 'oraclevm';
}

export class OraclevmSubsystemFolder extends OraclevmFolder {
  subsystem: string;
  itemId: string;

  constructor(itemId?: string) {
    super();
    if (itemId !== null) {
      this.itemId = itemId.toString();
    }
  }
}

export class OraclevmPage extends AbstractPage {
  hwType: string = 'oraclevm';
  rootFolder: Newable<AbstractFolder> = OraclevmRootFolder;
}

export abstract class OraclevmSingleItemPage extends OraclevmPage {
  subsystem: string;
}

export class OraclevmHeatmapPage extends OraclevmPage {
  title: string = 'Heatmap';

  async getPage() {
    let title = 'Heatmap';

    let tabs: Tab[] = [];

    // vm
    tabs.push({
      title: 'VM',
      content:
        Object.values(await new Heatmap('oraclevm', 'vm', true)
          .virtHeatmapBox(this.request))
      ,
    });

    // vm table
    let vmTable = new Table()
      .addHeader({ value: 'VM' })
      .addHeader({ value: 'Manager' })
      .addHeader({ value: 'Server Pool' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' })

    let vms = await this.objectItemsRepository.find({
      where: {
        hw_type: 'oraclevm',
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
      const serverPool = vm.parents.find(parent => parent._parent.subsystem === 'server_pool');
      const manager = vm.parents.find(parent => parent._parent.subsystem === 'manager');
      const cpu = vm.heatmaps.find(heatmap => heatmap.metric === 'cpu_utilization_percent');
      vmTable.addRow([
        { order: 0, value: vm.label, url: URL.generate('oraclevm', 'vm', vm.item_id) },
        { order: 1, value: manager ? manager._parent.label : 'undefined' },
        { order: 2, value: serverPool ? serverPool._parent.label : 'undefined' },
        { order: 3, value: cpu ? cpu.value : null },
      ]);
    }

    vmTable.sortByIndex(3);
    vmTable.setBoxExport("oraclevm_heatmap_vm_export");

    tabs.push({
      title: 'VM table',
      content: [vmTable.generateBox()],
    });

    // server
    tabs.push({
      title: 'Server',
      content:
        Object.values(await new Heatmap('oraclevm', 'server', true)
          .virtHeatmapBox(this.request))
      ,
    });

    // server table
    let serverTable = new Table()
      .addHeader({ value: 'Server' })
      .addHeader({ value: 'Manager' })
      .addHeader({ value: 'Server Pool' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' })
      .addHeader({ value: 'Memory', unit: UNIT.percent, number: true, styleClass: 'heatmap' });

    let servers = await this.objectItemsRepository.find({
      where: {
        hw_type: 'oraclevm',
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
    servers = await ACLCheck.filterObjectItemsWithRequest(this.request, servers);

    for (const server of servers) {
      const serverPool = server.parents.find(parent => parent._parent.subsystem === 'server_pool');
      const manager = server.parents.find(parent => parent._parent.subsystem === 'manager');
      const cpu = server.heatmaps.find(heatmap => heatmap.metric === 'cpu_utilization_percent');
      const memory = server.heatmaps.find(heatmap => heatmap.metric === 'mem_perc');
      serverTable.addRow([
        { order: 0, value: server.label, url: URL.generate('oraclevm', 'server', server.item_id) },
        { order: 1, value: manager ? manager._parent.label : 'undefined' },
        { order: 2, value: serverPool ? serverPool._parent.label : 'undefined' },
        { order: 3, value: cpu ? cpu.value : null },
        { order: 4, value: memory ? memory.value : null },
      ]);
    }

    serverTable.sortByIndex(4);
    serverTable.setBoxExport("oraclevm_heatmap_server_export");

    tabs.push({
      title: 'Server table',
      content: [serverTable.generateBox()],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OraclevmTopPage extends OraclevmPage {
  title: string = 'VM TOP';

  async getPage() {
    const top = new Top();
    top.setSubsystem('oraclevm', 'vm');
    top.setParentSubsystem('manager');
    top.setAcl(this.request);

    const tabs = await top.genTabs();

    const customTop = CustomTop.generateRequestBox(
      this.hwType,
      'vm',
      undefined,
      ['manager'],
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

export class OraclevmConfigurationPage extends OraclevmPage {
  title: string = 'Configuration';

  async getPage() {
    let tabs: Tab[] = [];

    // server pool
    const serverPools = await this.objectItemsRepository.findBy({
      hw_type: HwTypeKey.ORACLEVM,
      subsystem: 'server'
    });
    const serverPoolTable = new ConfigurationTable(serverPools.map(item => item.item_id), ['serverpool_name', 'hostname', 'ip_address', 'total_memory', 'cpu_sockets', 'cpu_type', 'hypervisor_type', 'hypervisor_version', 'product_name', 'bios_version'])
    serverPoolTable.setAcl(this.request);
    serverPoolTable.setItemLabel("Server");

    tabs.push({
      title: 'Server Pool',
      content: [await serverPoolTable.generate()],
    });

    // vms
    const vms = await this.objectItemsRepository.findBy({
      hw_type: HwTypeKey.ORACLEVM,
      subsystem: 'vm'
    });
    const vmTable = new ConfigurationTable(vms.map(item => item.item_id), ['serverpool_name', 'server_name', 'total_memory', 'cpu_count', 'os_type', 'domain_type'])
    vmTable.setAcl(this.request);
    vmTable.setItemLabel("VM");

    tabs.push({
      title: 'VM',
      content: [await vmTable.generate()],
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export class OraclevmRootFolder extends OraclevmFolder {

  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
    menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration', 'configuration'));
    menuItems.push(new MenuLink('VM TOP', this.hwType + '/top', 'top'));
    //menuItems.push(new MenuLink('Overview', this.hwType + '/overview', 'overview'));

    const managers = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: 'manager'
    });

    for (let manager of managers) {
      let path = this.hwType + '/manager?ids=' + manager.item_id;
      menuItems.push(new MenuFolder(manager.label, path, this.hwType, 'manager', manager.item_id, OraclevmManagerFolder));
    }
    this.children = menuItems;

    return menuItems;
  }

  async getChildrenAcl() {
    let menuItems = [];

    const managers = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: 'manager'
    });
    for (const manager of managers) {
      let path = this.hwType + '/manager?ids=' + manager.item_id;
      menuItems.push(new MenuFolder(manager.label, path, this.hwType, 'manager', manager.item_id, OraclevmManagerFolder));
    }
    this.children = menuItems;
    return menuItems;
  }
}

export class OraclevmManagerFolder extends OraclevmSubsystemFolder {
  subsystem: string = 'manager';

  async getChildren() {
    let menuItems = [];

    menuItems.push(
      new MenuLink(
        'Totals',
        this.hwType + '/' + this.subsystem + '-totals' + '?item_id=' + this.itemId,
        this.subsystem + '-totals',
        this.itemId
      )
    );

    const pools = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'server_pool',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    })

    for (const pool of pools) {
      let path = this.hwType + '/server-pool?ids=' + pool.item_id;
      menuItems.push(new MenuFolder(pool.label, path, this.hwType, 'server_pool', pool.item_id, OraclevmServerpoolFolder));
    }

    this.children = menuItems;

    return menuItems;
  }

  async getChildrenAcl() {
    let menuItems = [];

    const pools = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'server_pool',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });
    for (const pool of pools) {
      let path = this.hwType + '/server-pool?ids=' + pool.item_id;
      menuItems.push(new MenuFolder(pool.label, path, this.hwType, 'server_pool', pool.item_id, OraclevmServerpoolFolder));
    }
    this.children = menuItems;
    return menuItems;
  }
}

export class OraclevmServerpoolFolder extends OraclevmSubsystemFolder {
  subsystem: string = 'server_pool';
  isParentId: boolean = true;
  async getChildren(): Promise<MenuItem[]> {
    let menuItems = [];

    menuItems.push(
      new MenuLink(
        'Totals',
        this.hwType + '/server-pool-totals' + '?item_id=' + this.itemId,
        this.subsystem + '-totals',
        this.itemId
      )
    );

    menuItems.push(
      new MenuFolder("Server", 'oraclevm/server?ids=' + this.itemId, this.hwType, 'server', this.itemId, OraclevmServerFolder)
    );
    menuItems.push(
      new MenuFolder("VM", 'oraclevm/vm?ids=' + this.itemId, this.hwType, 'vm', this.itemId, OraclevmVmFolder)
    );

    this.children = menuItems;

    return menuItems;
  }

  async getChildrenAcl() {
    let menuItems = [];

    menuItems.push(
      new MenuFolder("VM", 'oraclevm/vm?ids=' + this.itemId, this.hwType, 'vm', this.itemId, OraclevmVmFolder)
    );
    this.children = menuItems;
    return menuItems;
  }
}

export class OraclevmServerFolder extends OraclevmSubsystemFolder {
  subsystem: string = 'server';

  async getChildren() {
    let menuItems = [];

    const servers = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'server',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    })

    for (const server of servers) {
      menuItems.push(
        new MenuLink(
          server.label,
          this.hwType + '/server' + '?item_id=' + server.item_id,
          'server',
          server.item_id
        )
      );
    }

    this.children = menuItems;

    return menuItems;
  }
}

export class OraclevmVmFolder extends OraclevmSubsystemFolder {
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
    })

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

export class OraclevmManagertotalsPage extends OraclevmSingleItemPage {
  subsystem: string = 'manager';
  withItemId = true;

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Manager ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [];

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
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OraclevmMetrics.Metric('server', 'cpu_utilization_cores')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: servers.map(server => server.item_id),
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'CPU %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OraclevmMetrics.Metric('server', 'cpu_utilization_percent')
              .getAggrGraph(CHART_TYPE.line, false, 0)
          ],
          uuids: servers.map(server => server.item_id),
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
            new OraclevmMetrics.Metric('server', 'used_mem')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: servers.map(server => server.item_id),
          aggregated: true,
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
            new OraclevmMetrics.Metric('vm', 'cpu_utilization_cores')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: vms.map(vm => vm.item_id),
          aggregated: true,
          label: 'VM',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'VM %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OraclevmMetrics.Metric('vm', 'cpu_utilization_percent')
              .getAggrGraph(CHART_TYPE.line, false, 0)
          ],
          uuids: vms.map(vm => vm.item_id),
          aggregated: true,
          label: 'VM',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OraclevmServerpooltotalsPage extends OraclevmSingleItemPage {
  subsystem: string = 'server_pool';
  withItemId = true;

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Server pool ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [];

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
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OraclevmMetrics.Metric('server', 'cpu_utilization_cores')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: servers.map(server => server.item_id),
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'CPU %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OraclevmMetrics.Metric('server', 'cpu_utilization_percent')
              .getAggrGraph(CHART_TYPE.line, false, 0)
          ],
          uuids: servers.map(server => server.item_id),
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
            new OraclevmMetrics.Metric('server', 'used_mem')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: servers.map(server => server.item_id),
          aggregated: true,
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
            new OraclevmMetrics.Metric('vm', 'cpu_utilization_cores')
              .getAggrGraph(CHART_TYPE.area, true, 0)
          ],
          uuids: vms.map(vm => vm.item_id),
          aggregated: true,
          label: 'VM',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'VM %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OraclevmMetrics.Metric('vm', 'cpu_utilization_percent')
              .getAggrGraph(CHART_TYPE.line, false, 0)
          ],
          uuids: vms.map(vm => vm.item_id),
          aggregated: true,
          label: 'VM',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OraclevmServerPage extends OraclevmSingleItemPage {
  subsystem: string = 'server';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Server ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [];

    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OraclevmMetrics.Metric('server', 'cpu_cores')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.available),
            new OraclevmMetrics.Metric('server', 'cpu_utilization_cores')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used)
          ],
          uuids: [item.item_id],
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'CPU max',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OraclevmMetrics.Metric('server', 'cpu_cores')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.available),
            new OraclevmMetrics.Metric('server', 'cpu_utilization_cores_max')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used)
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
            new OraclevmMetrics.Metric('server', 'cpu_utilization_percent')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used)
          ],
          uuids: [item.item_id],
        } as FourGraphBox,
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new OraclevmMetrics.Metric('server', 'cpu_utilization_percent')
            .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used),
          other_metrics: [],
          frequency: '6h',
          command: 'predict_cpu',
          interval: 'year',
          max: 100
        }),
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new OraclevmMetrics.Metric('server', 'cpu_utilization_percent')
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
            new OraclevmMetrics.Metric('server', 'cpu_utilization_percent_max')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used)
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
            new OraclevmMetrics.Metric('server', 'total_mem')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.memory.available),
            new OraclevmMetrics.Metric('server', 'used_mem')
              .getGraph(CHART_TYPE.area, true, 1, Color.metric.memory.used),
            new OraclevmMetrics.Metric('server', 'free_mem')
              .getGraph(CHART_TYPE.area, true, 2, Color.metric.memory.free),
            new OraclevmMetrics.Metric('server', 'free_swap')
              .getGraph(CHART_TYPE.area, true, 3, Color.metric.memory.swap)
          ],
          uuids: [item.item_id],
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Memory %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OraclevmMetrics.Metric('server', 'mem_perc')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.memory.used)
          ],
          uuids: [item.item_id],
        } as FourGraphBox,
      ],
    });

    const interfaces = await this.objectItemsRepository.find({
      where: {
        subsystem: 'server_interface',
        parents: {
          parent: item.item_id
        }
      },
      relations: {
        parents: true
      }
    })

    // check if exists some disk_read/write data because conf returns data, perf not
    const metricsWrapperInterface = new MetricsWrapper(['network_received'], interfaces.map(item => item.item_id));
    const lastValuesInterface = await metricsWrapperInterface.getLastValuesFromTable();

    if (lastValuesInterface && Object.keys(lastValuesInterface).length >= 1) {
      tabs.push({
        title: 'LAN',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new OraclevmMetrics.Metric('server_interface', 'network_received')
                .getAggrGraph(CHART_TYPE.area, true, 1),
              new OraclevmMetrics.Metric('server_interface', 'network_transmitted')
                .getAggrGraph(CHART_TYPE.area, true, -1)
            ],
            uuids: interfaces.map(item => item.item_id),
            aggregated: true
          } as FourGraphBox,
        ],
      });
    }

    const disks = await this.objectItemsRepository.find({
      where: {
        subsystem: 'server_disk',
        parents: {
          parent: item.item_id
        }
      },
      relations: {
        parents: true
      }
    })

    // check if exists some disk_read/write data because conf returns data, perf not
    const metricsWrapperDisk = new MetricsWrapper(['disk_read'], disks.map(item => item.item_id));
    const lastValuesDisk = await metricsWrapperDisk.getLastValuesFromTable();

    if (lastValuesDisk && Object.keys(lastValuesDisk).length >= 1) {
      tabs.push({
        title: 'Disk',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new OraclevmMetrics.Metric('server_disk', 'disk_read')
                .getAggrGraph(CHART_TYPE.area, true, 1),
              new OraclevmMetrics.Metric('server_disk', 'disk_write')
                .getAggrGraph(CHART_TYPE.area, true, -1)
            ],
            uuids: disks.map(item => item.item_id),
            aggregated: true
          } as FourGraphBox,
        ],
      });
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OraclevmVmPage extends OraclevmSingleItemPage {
  subsystem: string = 'vm';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'VM ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [];

    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OraclevmMetrics.Metric('vm', 'cpu_cores')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.available),
            new OraclevmMetrics.Metric('vm', 'cpu_utilization_cores')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used)
          ],
          uuids: [item.item_id],
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'CPU max',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new OraclevmMetrics.Metric('vm', 'cpu_cores')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.available),
            new OraclevmMetrics.Metric('vm', 'cpu_utilization_cores_max')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used)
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
            new OraclevmMetrics.Metric('vm', 'cpu_utilization_percent')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used)
          ],
          uuids: [item.item_id],
        } as FourGraphBox,
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new OraclevmMetrics.Metric('vm', 'cpu_utilization_percent')
            .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used),
          other_metrics: [],
          frequency: '6h',
          command: 'predict_vm',
          interval: 'year',
          max: 100
        }),
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new OraclevmMetrics.Metric('vm', 'cpu_utilization_percent')
            .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used),
          other_metrics: [],
          frequency: '5m',
          command: 'predict_vm',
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
            new OraclevmMetrics.Metric('vm', 'cpu_utilization_percent_max')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used)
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
            new OraclevmMetrics.Metric('vm', 'used_mem')
              .getGraph(CHART_TYPE.line, false, 0, Color.metric.memory.used),
          ],
          uuids: [item.item_id],
        } as FourGraphBox,
      ],
    });

    const interfaces = await this.objectItemsRepository.find({
      where: {
        subsystem: 'vm_interface',
        parents: {
          parent: item.item_id
        }
      },
      relations: {
        parents: true
      }
    })

    // check if exists some disk_read/write data because conf returns data, perf not
    const metricsWrapperInterface = new MetricsWrapper(['network_received'], interfaces.map(item => item.item_id));
    const lastValuesInterface = await metricsWrapperInterface.getLastValuesFromTable();

    if (lastValuesInterface && Object.keys(lastValuesInterface).length >= 1) {
      tabs.push({
        title: 'LAN',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new OraclevmMetrics.Metric('vm_interface', 'network_received')
                .getAggrGraph(CHART_TYPE.area, true, 1),
              new OraclevmMetrics.Metric('vm_interface', 'network_transmitted')
                .getAggrGraph(CHART_TYPE.area, true, -1)
            ],
            uuids: interfaces.map(item => item.item_id),
            aggregated: true
          } as FourGraphBox,
        ],
      });
    }

    const disks = await this.objectItemsRepository.find({
      where: {
        subsystem: 'vm_disk',
        parents: {
          parent: item.item_id
        }
      },
      relations: {
        parents: true
      }
    })

    // check if exists some disk_read/write data because conf returns data, perf not
    const metricsWrapperDisk = new MetricsWrapper(['disk_read'], disks.map(item => item.item_id));
    const lastValuesDisk = await metricsWrapperDisk.getLastValuesFromTable();

    if (lastValuesDisk && Object.keys(lastValuesDisk).length >= 1) {
      tabs.push({
        title: 'Disk',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new OraclevmMetrics.Metric('vm_disk', 'disk_read')
                .getAggrGraph(CHART_TYPE.area, true, 1),
              new OraclevmMetrics.Metric('vm_disk', 'disk_write')
                .getAggrGraph(CHART_TYPE.area, true, -1)
            ],
            uuids: disks.map(item => item.item_id),
            aggregated: true
          } as FourGraphBox,
        ],
      });
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OraclevmMetrics {
  static Metric = class extends Metric {
    constructor(subsystem: string, metric: string) {
      super();
      this.metric = metric;

      const definition = MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, HwTypeKey.ORACLEVM, subsystem, metric);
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
