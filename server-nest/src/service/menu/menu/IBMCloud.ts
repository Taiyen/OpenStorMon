import { MenuFolder, MenuItem, MenuLink, Newable } from '@xormon/common/menuResponse.dto';
import { FourGraphBox, HeatmapBox, Page, Tab, TableBox } from '@xormon/common/pageResponse.dto';
import { AbstractFolder, AbstractPage } from './AbstractMenu'
import { ConfigurationTable } from './ConfigurationTable';
import { Table } from './Table';
import { HealthStatus } from './HealthStatus';
import { URL } from './URL';
import { LinuxMetrics } from './Linux';
import { BOX_TYPE, CHART_TYPE, GRAPH_INTERVAL, METRIC_AGGREGATE } from '@xormon/common/constants/pageResponse.constants';
import { ILike, Like, Repository } from 'typeorm';
import { AgentMapping } from '@xormon/entity/agentMapping.entity';
import { getDataSource } from '@xormon/config/dataSource';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { Heatmap } from './Heatmap';
import { Top } from './Top';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { Summary } from './Summary';
import { ItemPropertiesWrapper } from '@xormon/service/configuration/ItemPropertiesWrapper';
import { LsDiskLineT, PowerMetrics } from './Power';
import { Color } from '@const/color.constants';
import { LogWrapper } from './LogWrapper';

export class IbmcloudFolder extends AbstractFolder {
  hwType: string = 'ibmcloud';
}

export class IbmcloudRootFolder extends IbmcloudFolder {

  async _get() {
    let menuItems: MenuFolder[] = [];

    //menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
    menuItems.push(new MenuLink('Totals', this.hwType + '/totals', 'totals'));
    menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
    menuItems.push(new MenuLink('TOP', this.hwType + '/top', 'top'));
    menuItems.push(new MenuLink('Health Status', this.hwType + '/health-status', 'health-status'));
    menuItems.push(new MenuLink('Multipath', this.hwType + '/multipath', 'multipath'));
    menuItems.push(new MenuLink('Filesystem', this.hwType + '/filesystem', 'filesystem'));

    //menuItems.push(new MenuLink('Compute TOP', this.hwType + '/compute-top', 'compute-top'));

    let accounts = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'account'
      },
      relations: {
        children: true
      }
    });

    for (let account of accounts) {
      if (account.children.length >= 1) {
        let path = this.hwType + '/account?ids=' + account.item_id;
        menuItems.push(new MenuFolder(account.label, path, this.hwType, 'account', account.item_id, IbmcloudAccountFolder));
      }
    }

    this.children = menuItems;

    return menuItems
  }

  async getChildren() {
    let menuItems = [];

    menuItems.push(...(await this._get()));
    return menuItems;
  }

  async getChildrenAcl() {
    return this._get();
  }
}


export class IbmcloudPage extends AbstractPage {
  hwType: string = 'ibmcloud';
  rootFolder: Newable<AbstractFolder> = IbmcloudRootFolder;
  agentMappingRepository: Repository<AgentMapping> = getDataSource().getRepository(AgentMapping);
}

export class IbmcloudSubsystemFolder extends IbmcloudFolder {
  subsystem: string;
  itemId: string;

  constructor(itemId?: string) {
    super();
    if (itemId !== null) {
      this.itemId = itemId;
    }
  }
}

export abstract class IbmcloudSingleItemPage extends IbmcloudPage {
  subsystem: string;
}

export class IbmcloudTotalsPage extends IbmcloudPage {
  async getPage() {
    let servers = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: "powervm",
        parents: {
          parent: this.itemId ? this.itemId : undefined
        }
      },
      relations: {
        agent: true
      }
    });

    servers = servers.filter((item) => item.agent);

    const ids = servers.map(i => i.agent.agent_id);

    let tabs: Tab[] = [];
    let title = "Totals"

    tabs.push({
      title: 'CPU Phys',
      help: {
        url: "https://xormon.com/IBM-Power-CPU-monitoring.php",
        text: "How it works?"
      },
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new LinuxMetrics.Metric('server', 'cpu_physical')
              .getAggrGraph(CHART_TYPE.area, true, 0, METRIC_AGGREGATE.items)
          ],
          uuids: ids,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'CPU Usage',
      help: {
        url: "https://xormon.com/IBM-Power-CPU-monitoring.php",
        text: "How it works?"
      },
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new LinuxMetrics.Metric('server', 'cpu_core')
              .getGraph(CHART_TYPE.area, true, 1, Color.metric.primary),
          ],
          uuids: ids,
          aggregated: true,
          skipNull: true,
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'CPU %',
      help: {
        url: "https://xormon.com/IBM-Power-CPU-monitoring.php",
        text: "How it works?"
      },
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

export class IbmcloudWorkspacetotalsPage extends IbmcloudTotalsPage {
  withItemId: boolean = true;
};

export class IbmcloudHeatmapPage extends IbmcloudPage {


  async getPage() {
    let tabs: Tab[] = [];

    let servers = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: "powervm",
      },
      relations: {
        agent: true
      }
    });

    servers = servers.filter((item) => item.agent);
    const heatmapBox = await new Heatmap('ibmcloud', 'powervm', true).computedHeatmapBox(ClassKey.CLOUD, this.request);
    tabs.push({
      title: 'Heatmap',
      content:
        Object.values(heatmapBox)
      ,
    });

    let vmTable = new Table()
      .addHeader({ value: 'VM' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' })
      .addHeader({ value: 'Memory', unit: UNIT.percent, number: true, styleClass: 'heatmap' });



    const cpuMetrics = (heatmapBox.heatmapBox as HeatmapBox).metrics.find(m => m.metric === 'cpu_util')?.items;
    const memMetrics = (heatmapBox.heatmapBox as HeatmapBox).metrics.find(m => m.metric === 'mem_util')?.items;

    if (cpuMetrics && memMetrics) {
      for (const vm of servers) {
        const cpu_utilization = cpuMetrics.find(i => i.url.includes(vm.item_id));
        const mem_utilization = memMetrics.find(i => i.url.includes(vm.item_id));

        vmTable.addRow([
          { order: 0, value: vm.label ? vm.label : null, url: vm ? URL.generate(this.hwType, vm.subsystem, vm.item_id) : undefined },
          { order: 2, value: cpu_utilization ? cpu_utilization.percent : null },
          { order: 3, value: mem_utilization ? mem_utilization.percent : null },
        ]);
      }
    }

    vmTable.sortByIndex(1);
    vmTable.setBoxExport("ibmcloud-vm-heatmap");
    tabs.push({
      title: 'VM table',
      content: [
        vmTable.generateBox(),
      ],
    });


    this.page = new Page("Heatmap", tabs);
    return this.page;
  }
}

export class IbmcloudTopPage extends IbmcloudPage {
  title: string = 'VM TOP';
  withItemId: boolean = true;
  async getPage() {

    let servers = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: "powervm",
      },
      relations: {
        agent: true
      }
    });

    servers = servers.filter((item) => item.agent);

    const top = new Top();
    top.setItemIds(servers.map(i => i.agent.agent_id));
    top.setSubsystem('linux', 'server');
    top.setAcl(this.request);

    const tabs = await top.genTabs();
    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export class IbmcloudMultipathPage extends IbmcloudPage {
  title: string = 'Multipath';
  async getPage() {
    let tabs: Tab[] = [];

    let lsdiskTable = new Table()
      .addHeader({ value: 'System' })
      .addHeader({ value: 'Disk name' })
      .addHeader({ value: 'Disk size[MB]' })
      .addHeader({ value: 'Disk ID', trim: false })
      .addHeader({ value: 'Path properties', trim: false, newLines: true })
      .addHeader({ value: 'Path info', trim: false, newLines: true })
      .addHeader({ value: 'Path status', trim: false, newLines: true })
      .addHeader({ value: 'Status' });

    const items = await this.objectItemsRepository.find({
      relations: {
        properties: true
      }, where: {
        item_id: Like('cloud_power_%'),
        hw_type: 'linux',
        subsystem: 'server',
        properties: {
          property_name: "LSDISK"
        }
      }
    })

    for (const item of items) {

      if (item.properties[0]) {
        let lsdiskLines: { [item_id: string]: LsDiskLineT } = JSON.parse(item.properties[0].property_value);

        let itemIdMultiLine: {
          [key: string]: LsDiskLineT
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
              itemIdMultiLine[line.label].statusColor = Color.ibmCloud.status.ok;
            }
            else if (line.status.includes('Critical')) {
              itemIdMultiLine[line.label].statusColor = Color.ibmCloud.status.critical;
            }
            else if (line.status.includes('Warning')) {
              itemIdMultiLine[line.label].statusColor = Color.ibmCloud.status.warning;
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
            { order: 0, value: item.label, url: URL.generate('ibmcloud', 'vm', item.item_id.replace("cloud_power_", "")) },
            { order: 1, value: key },
            { order: 2, value: +itemIdMultiLine[key].disk_size },
            { order: 3, value: null },
            { order: 4, value: itemIdMultiLine[key].path_prop },
            { order: 5, value: itemIdMultiLine[key].path_info },
            { order: 6, value: itemIdMultiLine[key].path_stat },
            { order: 7, value: itemIdMultiLine[key].status.trim(), bgColor: itemIdMultiLine[key].statusColor },
          ]);
        }
      }
    }

    lsdiskTable.sortByValues(7, ['Critical', 'Warning', 'OK'], true);
    tabs.push({
      title: 'AIX',
      help: {
        url: "https://xormon.com/multipath.php",
        text: "How it works?"
      },
      content: [
        lsdiskTable.generateBox(),
      ],
    });


    this.page = new Page(this.title, tabs);
    return this.page;

  }
}

export class IbmcloudFilesystemPage extends IbmcloudPage {
  title: string = 'Filesystem';

  async getPage() {
    let title = 'Filesystem';
    let tabs: Tab[] = [];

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

    // FS header
    let fsTable = new Table()
      .addHeader({ value: 'System' })
      .addHeader({ value: 'Filesystem' })
      .addHeader({ value: 'Total[GB]', number: true })
      .addHeader({ value: 'Used[GB]', number: true })
      .addHeader({ value: 'Available[GB]', number: true })
      .addHeader({ value: 'Usage[%]', number: true })
      .addHeader({ value: 'Mounted on' });

    const itemProperties = await this.itemPropertiesRepository.findBy({
      property_name: 'FS',
      item_id: ILike("cloud_power_%")
    })

    const items = await this.objectItemsRepository.find({
      where: {
        hw_type: 'ibmcloud',
        subsystem: 'powervm',
      }
    });

    for (const itemProperty of itemProperties) {
      let fsLines: { [item_id: string]: { total: string; used: string; label: string; available: string; usage: string; mounted_on: string } } = JSON.parse(itemProperty.property_value);
      for (const itemId in fsLines) {
        const line = fsLines[itemId];
        const skytapItemId = itemProperty.item_id.replace(/^cloud_power_/, '');
        const lpar = items.find(i => i.item_id === skytapItemId);
        const lparLabel = lpar ? lpar.label : itemProperty.item_id;
        fsTable.addRow([
          { order: 0, value: lparLabel, url: URL.generate('ibmcloud', 'powervm', itemProperty.item_id.replace("cloud_power_", "")) },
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
      title: 'FS',
      help: {
        url: "https://xormon.com/filesystem-monitoring.php",
        text: "How it works?"
      },
      content: [
        fsTable.generateBox(),
      ],
    });

    const items_fs = await this.objectItemsRepository.find({
      where: {
        hw_type: 'linux',
        subsystem: 'server',
      }
    });

    if (fs_usage.length >= 1) {

      const itemIds = fs_usage.map(fs_usage_p => fs_usage_p.item_id);
      const skytapItemIds = itemIds.filter(id => id.startsWith("cloud_power_"));
      //const mountedOn = await ItemPropertiesWrapper.getProperty(skytapItemIds, 'mounted_on');
      const filesystem_label = await ItemPropertiesWrapper.getProperty(itemIds, 'filesystem');


      const lparLabels = skytapItemIds.map(itemId => {
        const fsItem = fs_usage.find(fs => fs.item_id === itemId);
        const parentId = fsItem?.parents?.[0]?.parent ?? null;
        const parentItem = items_fs.find(i => i.item_id === parentId);
        return {
          label: parentItem ? parentItem.label : (parentId ?? "Unknown"),
          itemId: parentItem ? parentItem.item_id : (parentId ?? "Unknown")
        };
      });

      tabs.push({
        title: 'Total',
        help: {
          url: "https://xormon.com/filesystem-monitoring.php",
          text: "How it works?"
        },
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              await new PowerMetrics.FsTotal().init()
            ],
            uuids: skytapItemIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Mounted on',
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
                      skytapItemIds[index],
                      {
                        value: item.label,
                        url: item.itemId !== "Unknown" ? URL.generate('ibmcloud', "powervm", item.itemId.replace("cloud_power_", "")) : undefined
                      }
                    ];
                  })
                )
              }
            ]
          } as unknown as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Used',
        help: {
          url: "https://xormon.com/filesystem-monitoring.php",
          text: "How it works?"
        },
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              await new PowerMetrics.FsUsed().init()
            ],
            uuids: skytapItemIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Mounted on',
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
                      skytapItemIds[index],
                      {
                        value: item.label,
                        url: item.itemId !== "Unknown" ? URL.generate('ibmcloud', "powervm", item.itemId.replace("cloud_power_", "")) : undefined
                      }
                    ];
                  })
                )
              }
            ]
          } as unknown as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Available',
        help: {
          url: "https://xormon.com/filesystem-monitoring.php",
          text: "How it works?"
        },
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              await new PowerMetrics.FsAvailable().init()
            ],
            uuids: skytapItemIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Mounted on',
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
                      skytapItemIds[index],
                      {
                        value: item.label,
                        url: item.itemId !== "Unknown" ? URL.generate('ibmcloud', "powervm", item.itemId.replace("cloud_power_", "")) : undefined
                      }
                    ];
                  })
                )
              }
            ]
          } as unknown as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Usage %',
        help: {
          url: "https://xormon.com/filesystem-monitoring.php",
          text: "How it works?"
        },
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              await new PowerMetrics.FsUsage().init()
            ],
            uuids: skytapItemIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Mounted on',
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
                      skytapItemIds[index],
                      {
                        value: item.label,
                        url: item.itemId !== "Unknown" ? URL.generate('ibmcloud', "powervm", item.itemId.replace("cloud_power_", "")) : undefined
                      }
                    ];
                  })
                )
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

export class IbmcloudConfigurationPage extends IbmcloudPage {
  title: string = 'Configuration';

  async getPage() {
    let title = 'Configuration';
    let tabs: Tab[] = [];

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class IbmcloudAccountFolder extends IbmcloudSubsystemFolder {

  subsystem: string = "account";

  async getChildren() {
    let menuItems = [];
    const items = await this.objectItemsRepository.find({
      where: {
        subsystem: "vpc",
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    })

    let path = this.hwType + '/workspaces?ids=' + this.itemId;
    menuItems.push(new MenuFolder("Workspaces", path, 'ibmcloud', 'workspace', this.itemId, IbmcloudWorkspacesFolder));

    if (items.length) {
      path = this.hwType + '/vpcs?ids=' + this.itemId;
      menuItems.push(new MenuFolder("VPCs", path, 'ibmcloud', 'vpc', this.itemId, IbmcloudVpcsFolder));
    }

    this.children = menuItems;

    return menuItems;
  }

}

export class IbmcloudWorkspacesFolder extends IbmcloudFolder {
  subsystem: string = "workspace";

  async getChildren() {
    let menuItems = [];

    const children = await this.fetchItemChildren("workspace")

    const items = [];
    for (const child of children) {
      items.push(child._child);
    }

    for (let item of items) {
      let path = this.hwType + '/workspace?ids=' + item.item_id;
      menuItems.push(new MenuFolder(item.label, path, 'Ibmcloud', 'workspace', item.item_id, IbmcloudWorkspaceFolder));
    }

    this.children = menuItems;

    return menuItems;
  }
}

export class IbmcloudVpcsFolder extends IbmcloudFolder {
  subsystem: string = "vpc";

  async getChildren() {
    let menuItems = [];

    const children = await this.fetchItemChildren("vpc")

    const items = [];
    for (const child of children) {
      items.push(child._child);
    }
    let path = this.hwType + '/vpcs-configuration?item_id=' + this.itemId;
    menuItems.push(new MenuLink("Configuration", path, 'vpc', this.itemId));
    for (let item of items) {
      let path = this.hwType + '/vpc?ids=' + item.item_id;
      menuItems.push(new MenuFolder(item.label, path, 'ibmcloud', 'vpc', item.item_id, IbmcloudVpcFolder));
    }

    this.children = menuItems;

    return menuItems;
  }
}

export class IbmcloudVpcFolder extends IbmcloudSubsystemFolder {
  async getChildren() {
    let menuItems = [];

    let item = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });

    let path = this.hwType + '/vpc-configuration?item_id=' + item.item_id;
    menuItems.push(new MenuLink("Configuration", path, 'vpc', item.item_id));
    path = this.hwType + '/vpc?item_id=' + item.item_id;
    menuItems.push(new MenuLink(item.label, path, 'vpc', item.item_id));

    return menuItems;
  }
}

export class IbmcloudWorkspaceFolder extends IbmcloudSubsystemFolder {
  async getChildren() {
    let menuItems = [];

    const children = await this.fetchItemChildren("powervm");

    const items = [];
    for (const child of children) {
      items.push(child._child);
    }
    menuItems.push(new MenuLink("Totals", this.hwType + '/workspace-totals?item_id=' + this.itemId, 'workspace-totals', this.itemId));
    let path = this.hwType + '/workspace-configuration?item_id=' + this.itemId;
    menuItems.push(new MenuLink("Configuration", path, 'workspace', this.itemId));
    path = this.hwType + '/workspace-health-status?item_id=' + this.itemId;
    menuItems.push(new MenuLink("Health Status", path, 'workspace', this.itemId));

    if (children.length) {
      let path = this.hwType + '/power-vm?ids=' + this.itemId;
      menuItems.push(new MenuFolder("Power VMs", path, 'ibmcloud', 'powervmfolder', this.itemId, IbmcloudPowervmFolder));
    }

    return menuItems;
  }
}

export class IbmcloudPowervmFolder extends IbmcloudSubsystemFolder {
  async getChildren() {
    let menuItems = [];

    const children = await this.fetchItemChildren("powervm");

    const items = [];
    for (const child of children) {
      items.push(child._child);
    }

    for (const item of items) {
      let path = this.hwType + '/powervm?item_id=' + item.item_id;
      menuItems.push(new MenuLink(item.label, path, 'ibmcloud', 'powervm', item.item_id));
    }

    return menuItems;
  }
}

export class IbmcloudVpcsconfigurationPage extends IbmcloudSingleItemPage {
  subsystem: string = 'vpc';
  withItemId: boolean = true;

  async getPage() {
    const children = await this.fetchChildrenBySubsystem("vpc");
    const images = await this.fetchChildrenBySubsystem("vpcimage");
    const title = 'Configuration';
    const tabs: Tab[] = [];

    const vmTable = new ConfigurationTable(children.map(i => i.item_id),
      [
        "status",
        "vcpus",
        "vcpu_arch",
        "vcpu_manufacturer",
        "memory",
        "bandwith",
        "network_bandwith",
        "volume_bandwith",
        "profile_name",
        "startable",
        "confidential",
        "secure_boot",
      ]
    )

    vmTable.setItemLabel("VPC");
    tabs.push({
      title: "VPCs",
      content: [await vmTable.generate()]
    })

    const imageTable = new ConfigurationTable(images.map(i => i.item_id),
      [
        "os_name",
        "os_arch",
        "os_display_name",
        "os_family",
        "os_vendor",
        "os_version",
        "status",
        "minimum_provisioned_size",
      ]
    )

    imageTable.setItemLabel("VPC Image");
    tabs.push({
      title: "VPC Images",
      content: [await imageTable.generate()]
    })

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class IbmcloudVpcconfigurationPage extends IbmcloudSingleItemPage {
  subsystem: string = 'vpc';
  withItemId: boolean = true;

  async getPage() {
    const item = await this.objectItemsRepository.findOne({
      where: {
        item_id: this.itemId,
      },
      relations: {
        properties: true
      }
    });

    const image_id = item.properties ? item.properties.find((p) => p.property_name === "image_id").property_value : null;

    const title = 'Configuration';
    const tabs: Tab[] = [];

    const vmTable = new ConfigurationTable([this.itemId],
      [
        "status",
        "vcpus",
        "vcpu_arch",
        "vcpu_manufacturer",
        "memory",
        "bandwith",
        "network_bandwith",
        "volume_bandwith",
        "profile_name",
        "startable",
        "confidential",
        "secure_boot",
      ]
    )

    vmTable.setItemLabel("VPC");
    tabs.push({
      title: "VPC",
      content: [await vmTable.generate()]
    })

    if (image_id) {
      const imageTable = new ConfigurationTable([image_id],
        [
          "os_name",
          "os_arch",
          "os_display_name",
          "os_family",
          "os_vendor",
          "os_version",
          "status",
          "minimum_provisioned_size",
        ]
      )

      imageTable.setItemLabel("VPC Image");
      tabs.push({
        title: "VPC Image",
        content: [await imageTable.generate()]
      })

    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class IbmcloudVpcPage extends IbmcloudSingleItemPage {
  subsystem: string = 'vpc';
  withItemId: boolean = true;

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'VPC ' + (item !== null ? item.label : this.itemId);


    this.page = new Page(title, []);
    return this.page;
  }
}

export class IbmcloudPowervmPage extends IbmcloudSingleItemPage {
  subsystem: string = 'powervm';
  withItemId: boolean = true;

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Power VM ' + (item !== null ? item.label : this.itemId);


    const summary = await (new Summary(this.itemId, this.request)).gen();

    this.page = new Page(title, [summary]);
    return this.page;
  }
}

export class IbmcloudWorkspaceconfigurationPage extends IbmcloudSingleItemPage {
  subsystem: string = 'powervm';
  withItemId: boolean = true;

  async getPage() {

    const title = 'Configuration';
    const tabs: Tab[] = [];

    const vms = await this.fetchChildrenBySubsystem("powervm", true);
    const images = await this.fetchChildrenBySubsystem("powerimage");

    const workspaceTable = new ConfigurationTable([this.itemId],
      [
        "status",
        "type",
        "region",
        "region_type",
        "created_at"
      ]
    )

    const vmTable = new ConfigurationTable(vms.map(c => c.item_id),
      [
        "status",
        "virtual_cores_assigned",
        "virtual_cores_max",
        "virtual_cores_min",
        "proccessors",
        "max_proc",
        "min_proc",
        "proc_type",
        "memory",
        "min_mem",
        "max_mem",
        "os",
        "os_type",
        "storage_pool",
        "storage_pool_affinity",
        "storage_type",
        "sys_type",
        "disk_size",
      ],
      ["workspace"]
    )

    const imageTable = new ConfigurationTable(images.map(c => c.item_id),
      [
        "state",
        "os",
        "architecture",
        "container_format",
        "disk_format",
        "hypervisor_type",
        "image_type",
        "created_at"
      ]
    )

    const networkTable = new Table()
      .addHeader({ value: "VM" })
      .addHeader({ value: "Network Name" })
      .addHeader({ value: "External IP" })
      .addHeader({ value: "IP Address" })
      .addHeader({ value: "Mac Address" })
      .addHeader({ value: "Type" })
    for (const item of vms) {
      const networks = item.properties?.length ? item.properties.find(p => p.property_name === "networks") : null;
      if (networks && networks.property_value) {

        const parsedNetworks: PowerVMNetwork[] = JSON.parse(networks.property_value);

        for (const network of parsedNetworks) {
          networkTable.addRow([
            { order: 0, value: item.label, url: URL.generate('ibmcloud', "powervm", item.item_id) },
            { order: 1, value: network.networkName },
            { order: 2, value: network.externalIP },
            { order: 3, value: network.ipAddress },
            { order: 4, value: network.macAddress },
            { order: 5, value: network.type },
          ])
        }
      }
    }


    vmTable.setItemLabel("Power VM");
    imageTable.setItemLabel("Power Image");
    tabs.push({
      title: "Power Workspace",
      content: [await workspaceTable.generate()]
    })
    tabs.push({
      title: "Power VM",
      content: [await vmTable.generate()]
    })

    tabs.push({
      title: "Power VM Networks",
      content: [networkTable.generateBox()]
    })
    tabs.push({
      title: "Power Workspace Images",
      content: [await imageTable.generate()]
    })

    this.page = new Page(title, tabs);
    return this.page;
  }
}

type PowerVMNetwork = {
  "externalIP": string,
  "ipAddress": string,
  "macAddress": string,
  "networkID": string,
  "networkName": string,
  "type": string,
  "version": number
};

export class IbmcloudHealthstatusPage extends IbmcloudPage {
  title: string = 'Health Status';
  healthStatusSubsystem: string = "";

  async getPage() {
    let title = 'Health Status';
    let tabs: Tab[] = [];
    let health_status: TableBox = null;
    if (this.itemId) {
      health_status = await new HealthStatus().setAcl(this.request).getStatusByParametersParent("powervm", "cloud", "Power VM", "ibmcloud", this.itemId);
    } else {
      health_status = await new HealthStatus().setAcl(this.request).getStatusByParameters("powervm", "cloud", "Power VM", "ibmcloud", "workspace");
    }

    tabs.push({
      title: 'Health Status',
      content: [
        health_status
      ],
    });

    const logTable = await LogWrapper.aixTable(this.request, this.hwType);
    if (logTable) {
      tabs.push({
        title: 'ErrLog',
        help: {
          url: "https://xormon.com/error-log-monitoring.php",
          text: "How it works?"
        },
        content: [logTable],
      });
    }


    this.page = new Page(title, tabs);
    return this.page;
  }

}
export class IbmcloudWorkspacehealthstatusPage extends IbmcloudHealthstatusPage {
  healthStatusSubsystem: string = "powervm";
};
