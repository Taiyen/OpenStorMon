import { MenuFolder, MenuLink, Newable } from "@xormon/common/menuResponse.dto";
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { AbstractFolder, AbstractPage } from "./AbstractMenu";
import { getDataSource } from '@xormon/config/dataSource';
import { ChartType, FourGraphBox, MultiGraphBox, Metric, Page, Tab, MetricAggregate, TextBox, MenuFormPageItem, SingleGraphBox, TopologyRequestBox, HtmlTextBox, LogRequestBox, GraphBaseInterval } from '@xormon/common/pageResponse.dto';
import { MPDefault, TabFactory } from "./TabFactory";
import { ClassKey } from "@xormon/common/constants/class.constants";
import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";
import { Color } from '@const/color.constants';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { URL } from './URL';
import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE, GRAPH_INTERVAL } from '@xormon/common/constants/pageResponse.constants';
import { Table } from './Table';
import { Heatmap } from './Heatmap';
import { In } from "typeorm";
import { Top } from "./Top";
import { CustomTop } from "./CustomTop";
import { GraphBuilder } from "./GraphBuilder";
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { ItemPropertiesWrapper } from '@xormon/service/configuration/ItemPropertiesWrapper';
import { AgentMapping } from '@xormon/entity/agentMapping.entity';
import { Summary } from './Summary';

export namespace Solaris {

  export class Folder extends AbstractFolder {
    hwType: string = 'solaris';
  }

  export class SPage extends AbstractPage {
    hwType: string = 'solaris';
    withItemId: boolean = true;
    rootFolder: Newable<AbstractFolder> = RootFolder;
  }

  export class RootFolder extends Folder {

    async getChildren() {
      let menuItems = [];

      menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
      menuItems.push(new MenuLink('Totals', this.hwType + '/ldom-totals', 'ldom-totals'));
      menuItems.push(new MenuLink('CDOM TOP', this.hwType + '/cdom-top', 'cdom-tops'));
      menuItems.push(new MenuLink('LDOM TOP', this.hwType + '/ldom-top', 'ldom-top'));
      menuItems.push(new MenuLink('Filesystem', this.hwType + '/filesystem', 'filesystem'));


      let cdoms = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'cdom'
        }, relations: {
          parents: true
        }
      });

      let ldoms = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'ldom'
        }, relations: {
          parents: true
        }
      });

      const os_agent_map: { [key: string]: boolean } = {};

      cdoms.forEach(cdom => {
        os_agent_map[cdom.item_id] = true;
        os_agent_map[cdom.item_id + "_osagent"] = true;
      });
      ldoms.forEach(ldom => {
        os_agent_map[ldom.item_id] = true;
        os_agent_map[ldom.item_id + "_osagent"] = true;
      });

      ldoms = ldoms.filter(ldom => !ldom.parents || ldom.parents.length === 0);

      for (let cdom of cdoms) {
        let path = this.hwType + '/cdom?ids=' + cdom.item_id;
        menuItems.push(new MenuFolder(cdom.label, path, this.hwType, 'cdom', cdom.item_id, CdomFolder));
      }

      // Standalone servers
      let osagents = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'osagent',
        }, relations: {
          parents: true
        }
      });

      osagents = osagents.filter(osagent => {
        return !(os_agent_map[osagent.item_id] || os_agent_map[osagent.item_id + "_osagent"]);
      });
      for (let osagent of osagents) {
        let path = this.hwType + '/standalone?ids=' + osagent.item_id;
        menuItems.push(new MenuFolder(osagent.label, path, this.hwType, 'osagent', osagent.item_id, StandaloneFolder));
      }

      return menuItems;
    }
  }
export class LdomFolder extends Folder {

  subsystem: string = 'ldom';

  async getChildren() {
    let menuItems = [];

    let ldoms = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'ldom',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    menuItems.push(new MenuLink('Totals', this.hwType + '/' + this.subsystem + '?item_id=' + this.itemId, this.subsystem, this.itemId));

    for (let ldom of ldoms) {
      let path = this.hwType + '/ldom?ids=' + ldom.item_id;
      menuItems.push(new MenuFolder(ldom.label, path, this.hwType, 'ldom', ldom.item_id, LdomSubFolder));
    }

    let zones = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'zone_cdom',
        parents: {
          parent: this.itemId
        }
      }
    });

    if (zones.length > 0) {
      menuItems.push(new MenuFolder('ZONE', this.hwType + '/zone-cdom?ids=' + this.itemId, this.hwType, 'zone_cdom', this.itemId, ZonecdomFolder));
    }

    return menuItems;
  }
}

export class LdomSubFolder extends Folder {
  subsystem: string = 'ldom';

  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Totals', this.hwType + '/' + this.subsystem + '?item_id=' + this.itemId, this.subsystem, this.itemId));

    let osagentId = this.itemId.endsWith('_osagent') ? this.itemId : this.itemId + '_osagent';
    let zones = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'zone',
        parents: {
          parent: osagentId
        }
      },
      relations: {
        parents: true
      }
    });

    if (zones.length > 0) {
      menuItems.push(new MenuFolder('ZONE', this.hwType + '/zone?ids=' + this.itemId, this.hwType, 'zone', this.itemId, ZoneldomFolder));
    }

    return menuItems;
  }
}

  export class StandaloneFolder extends Folder {

    subsystem: string = 'standalone';

    async getChildren() {
      let menuItems = [];

      let ldoms = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'osagent',
          parents: {
            parent: this.itemId
          }
        }, relations: {
          parents: true
        }
      });

      menuItems.push(new MenuLink('Totals', this.hwType + '/' + this.subsystem + '?item_id=' + this.itemId, this.subsystem, this.itemId));

      for (let ldom of ldoms) {
        let path = this.hwType + '/standalone?ids=' + ldom.item_id;
        menuItems.push(new MenuFolder(ldom.label, path, this.hwType, 'osagent', ldom.item_id, LdomFolder));
      }

      const possibleZoneParents: string[] = [];

      // always include the current itemId
      possibleZoneParents.push(this.itemId);

      // if current id endsWith '_osagent', also include version without suffix
      if (this.itemId.endsWith('_osagent')) {
        possibleZoneParents.push(this.itemId.replace(/_osagent$/, ''));
      } else {
        // otherwise include the suffix variant too
        possibleZoneParents.push(this.itemId + '_osagent');
      }

      // dedupe just in case
      const uniqueZoneParents = Array.from(new Set(possibleZoneParents));

      let zones = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'zone',
          parents: {
            parent: In(uniqueZoneParents)
          }
        },
        relations: {
          parents: true
        }
      });
      // ZONE folder
      if (zones.length > 0) {
        menuItems.push(new MenuFolder("ZONE", this.hwType + '/zone-ldom?ids=' + this.itemId, this.hwType, 'zone', this.itemId, ZoneldomFolder));
      }

      return menuItems;
    }
  }

  export class ZonecdomFolder extends Folder {
    async getChildren() {
      let menuItems = [];
      let zones = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'zone_cdom',
          parents: {
            parent: this.itemId
          }
        }, relations: {
          parents: true
        }
      });
      for (let zone of zones) {
        let path = this.hwType + '/zone?ids=' + zone.item_id;
        menuItems.push(new MenuLink(zone.label, this.hwType + '/' + 'zone' + '?item_id=' + zone.item_id, 'zone_cdom', zone.item_id));
      }

      return menuItems;
    }
  }

export class ZoneldomFolder extends Folder {
  async getChildren() {
    let menuItems = [];
   const osagentId = this.itemId.endsWith('_osagent') ? this.itemId : this.itemId + '_osagent';

    let zones = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'zone',
        parents: {
          parent: osagentId
        }
      },
      relations: {
        parents: true
      }
    });

    for (let zone of zones) {
      let path = this.hwType + '/zone?item_id=' + zone.item_id;
      menuItems.push(new MenuLink(zone.label, path, 'zone', zone.item_id));
    }

    return menuItems;
  }
}
  export class CdomFolder extends LdomFolder {
    subsystem: string = 'cdom';
  }
  export class CdomPage extends SPage {
    subsystem: string = 'cdom';

    async getPage() {
      let item = await this.objectItemsRepository.findOneBy({
        hw_type: this.hwType,
        subsystem: this.subsystem,
        item_id: this.itemId,
      });
      let title = 'CDOM ' + (item !== null ? item.label : this.itemId);

      const tabs: Tab[] = [];

      const summary = await (new Summary(this.itemId, this.request)).gen();
      if (summary) {
        tabs.push(summary);
      }

      tabs.push({
        title: 'CPU',
        content: [],
        subTabs: [{
          title: 'CPU',
          tabId: 'cpu',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'ldom')
              .addItems([this.itemId])
              .addMetric('cpu_utilization', CHART_TYPE.line, false)
              .generateGraph()
          ]
        }, {
          title: 'CPU OS',
          tabId: 'cpu-os',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent')
              .addItems([this.itemId + "_osagent"])
              .addMetric('cpu_idle', CHART_TYPE.area, true, 3, Color.linux.metric.cpu.idle)
              .addMetric('cpu_system', CHART_TYPE.area, true, 1, Color.linux.metric.cpu.sys)
              .addMetric('cpu_user', CHART_TYPE.area, true, 2, Color.linux.metric.cpu.usr)
              .addMetric('cpu_wait', CHART_TYPE.area, true, 0, Color.linux.metric.cpu.wait)
              .generateGraph()
          ]
          }, {
            title: 'CPU Queue',
            tabId: 'cpu-queue',
            content: [
              new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent')
                .addItems([this.itemId + "_osagent"])
                .addMetric('virtual_p', CHART_TYPE.line, false, 0, Color.linux.metric.cpu.virtual)
                .addMetric('load', CHART_TYPE.line, false, 1, Color.linux.metric.cpu.load)
                .addMetric('blocked_p', CHART_TYPE.line, false, 2, Color.linux.metric.cpu.blocked)
                .generateGraph()
          ]
          }, {
            title: 'CPU Queue %',
            tabId: 'cpu-queue-perc',
            content: [
              new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent')
                .addItems([this.itemId + "_osagent"])
                .addMetric('load_avrg_perc', CHART_TYPE.line, false, 1, Color.linux.metric.cpu.load)
                .generateGraph()
          ]
          }]
      })

      tabs.push({
        title: 'Memory',
        content: [],
        subTabs: [{
          title: 'Memory',
          tabId: 'memory',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'ldom')
              .addItems([this.itemId])
              .addMetric('memory_allocated', CHART_TYPE.line, false)
              .generateGraph()
          ]
        }, {
          title: 'Memory OS',
          tabId: 'memory-os',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent')
              .addItems([this.itemId + "_osagent"])
              .addMetric('mem_free', CHART_TYPE.area, true, 2, Color.linux.metric.memory.free)
              .addMetric('mem_in_use_client', CHART_TYPE.area, true, 1, Color.linux.metric.memory.client)
              .addMetric('mem_used', CHART_TYPE.area, true, 0, Color.linux.metric.memory.used)
              .generateGraph()
          ]
          }, {
          title: 'Memory %',
          tabId: 'memory-percent',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent')
              .addItems([this.itemId + "_osagent"])
              .addMetric('mem_percent', CHART_TYPE.line)
              .generateGraph()
          ]
          }, {
          title: 'Paging In/Out',
          tabId: 'paging-1',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent')
              .addItems([this.itemId + "_osagent"])
              .addMetric('pgs1', CHART_TYPE.line)
              .addMetric('pgs2', CHART_TYPE.line)
              .generateGraph()
          ]
          }, {
          title: 'Paging %',
          tabId: 'paging-2',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent')
              .addItems([this.itemId + "_osagent"])
              .addMetric('pgs4', CHART_TYPE.line)
              .generateGraph()
          ]
        }]
      })

      //const tabFactoryLdom = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, "ldom", [this.itemId]);
      //tabFactoryLdom.addTab("CPU", { metric: "cpu_utilization", default: MPDefault.LINE });
      //tabFactoryLdom.addTab("Memory", { metric: "memory_allocated", default: MPDefault.LINE });


      // const tabFactoryOsAgent = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, "osagent", [this.itemId + "_osagent"]);
      // tabFactoryOsAgent.addTab("CPU OS", [
      //   { metric: "cpu_idle", color: Color.palette.green, default: MPDefault.AREA_STACKED },
      //   { metric: "cpu_system", color: Color.palette.blue, default: MPDefault.AREA_STACKED },
      //   { metric: "cpu_user", color: Color.palette.yellow, default: MPDefault.AREA_STACKED },
      //   { metric: "cpu_wait", color: Color.palette.red, default: MPDefault.AREA_STACKED }
      // ]);

      // tabFactoryOsAgent.addTab("CPU queue", [
      //   { metric: "virtual_p", color: Color.palette.black, default: MPDefault.LINE },
      //   { metric: "load", color: Color.palette.redDark, default: MPDefault.LINE },
      //   { metric: "blocked_p", color: Color.palette.blue, default: MPDefault.LINE }

      // ]);
      // tabFactoryOsAgent.addTab("Memory OS", [
      //   { metric: "mem_free", default: MPDefault.AREA_STACKED },
      //   { metric: "mem_in_use_client", default: MPDefault.AREA_STACKED },
      //   { metric: "mem_used", default: MPDefault.AREA_STACKED },
      // ]);
      // tabFactoryOsAgent.addTab("Paging 1", [
      //   { metric: "pgs1", default: MPDefault.LINE },
      //   { metric: "pgs2", default: MPDefault.LINE }
      // ]);
      // tabFactoryOsAgent.addTab("Paging 2", [
      //   { metric: "pgs4", default: MPDefault.LINE },
      // ]);

      let sans = await this.objectItemsRepository.find({
        where: {
          hw_type: "solaris",
          subsystem: 'sancdom',
          parents: {
            parent: this.itemId
          }
        },
        relations: {
          parents: true
        }
      });

      const tabFactorySan = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, "sancdom", sans.map(san => san.item_id));

      let osAgentSanItem = await this.objectItemsRepository.findOneBy({
        hw_type: this.hwType,
        subsystem: 'sancdom',
        item_id: this.itemId,
      });

      if (sans.length >= 1) {
        tabFactorySan.addSubtab("SAN", "san", "SAN", [
          { metric: "bytes_read", default: MPDefault.READ_LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
          { metric: "bytes_write", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items }
        ], undefined, undefined, true);
        tabFactorySan.addSubtab("SAN", 'san-io', 'IO', [
          { metric: "io_read", default: MPDefault.READ_LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
          { metric: "io_write", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items }
        ], undefined, undefined, true);
        tabFactorySan.addSubtab("SAN", 'san-latency', 'Latency', [
          { metric: "resp_time", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items },
        ], undefined, undefined, true);
      }

      let nets = await this.objectItemsRepository.find({
        where: {
          hw_type: "solaris",
          subsystem: 'netcdom',
          parents: {
            parent: this.itemId
          }
        },
        relations: {
          parents: true
        }
      });

      const tabFactoryNet = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, "netcdom", nets.map(net => net.item_id));

      if (nets.length >= 1) {
        tabFactoryNet.addTab("LAN", [
          { metric: "read_bytes", default: MPDefault.READ_LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
          { metric: "write_bytes", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items }
        ], undefined, undefined, true);
      }

      let vnets = await this.objectItemsRepository.find({
        where: {
          hw_type: "solaris",
          subsystem: 'vnetcdom',
          parents: {
            parent: this.itemId
          }
        },
        relations: {
          parents: true
        }
      });

      const tabFactoryVnet = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, "vnetcdom", vnets.map(vnet => vnet.item_id));

      if (vnets.length >= 1) {
        tabFactoryVnet.addTab("VLAN", [
          { metric: "read_bytes", default: MPDefault.READ_LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
          { metric: "write_bytes", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items }
        ], undefined, undefined, true);
      }

      let pools = await this.objectItemsRepository.find({
        where: {
          hw_type: "solaris",
          subsystem: 'pool_cdom',
          parents: {
            parent: this.itemId
          }
        },
        relations: {
          parents: true
        }
      });

      const tabFactoryPool = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, "pool_cdom", pools.map(pool => pool.item_id));
      tabFactoryPool.addTab("Pool", [
        { metric: "size", color: Color.metric.total, default: MPDefault.LINE },
        { metric: "used", color: Color.metric.used, default: MPDefault.LINE },
      ]);

      const allTabs = [...tabs, ...tabFactorySan.getSubtabs(), ...tabFactoryNet.getTabs(), ...tabFactoryVnet.getTabs(), ...tabFactoryPool.getTabs()];

      // FS TABLE
      const itemPropertiesFS = await this.itemPropertiesRepository.findOne({
        where: { item_id: this.itemId, property_name: 'FS_SOL' }
      });

      let fsTable: Table | null = null;

      if (itemPropertiesFS) {
        fsTable = new Table()
          .addHeader({ value: 'Filesystem' })
          .addHeader({ value: 'Total[GB]', number: true })
          .addHeader({ value: 'Used[GB]', number: true })
          .addHeader({ value: 'Available[GB]', number: true })
          .addHeader({ value: 'Usage[%]', number: true })
          .addHeader({ value: 'Mounted on' });

        const fsLines = JSON.parse(itemPropertiesFS.property_value);
        for (const itemId in fsLines) {
          const line = fsLines[itemId];
          fsTable.addRow([
            { order: 0, value: line.label },
            { order: 1, value: +line.total?.replace(/^(\d+\.\d).*$/, '$1') || "" },
            { order: 2, value: +line.used?.replace(/^(\d+\.\d).*$/, '$1') || "" },
            { order: 3, value: +line.available?.replace(/^(\d+\.\d).*$/, '$1') || "" },
            { order: 4, value: line.usage ? +line.usage : "" },
            { order: 5, value: line.mounted_on },
          ]);
        }

        fsTable.sortByIndex(4);
      }

      let fs_usage = await this.objectItemsRepository.find({
        where: {
          hw_type: "solaris",
          subsystem: 'fs',
          parents: {
            parent: this.itemId
          }
        },
        relations: {
          parents: true
        }
      });


      if (fs_usage.length >= 1) {

        const itemIds = fs_usage.map(fs_usage_p => fs_usage_p.item_id);
        const filesystem_label = await ItemPropertiesWrapper.getProperty(itemIds, 'filesystem');
        const fsSubtabs: Tab[] = [];

        if (fsTable) {
          fsSubtabs.push({
            title: "Table",
            tabId: "fs-table",
            content: [fsTable.generateBox()]
          });
        }

        fsSubtabs.push({
          title: "Total",
          tabId: "fs-total",
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new SolarisMetrics.Metric("fs", "fs_total")
                  .getAggrGraph(CHART_TYPE.area, true, 0)
              ],
              uuids: itemIds,
              interval: GRAPH_INTERVAL.day,
              aggregated: true,
              label: 'Mounted on',
              minInterval: 60,
              properties: [
                {
                  label: "Filesystem",
                  values: filesystem_label
                }
              ]
            } as unknown as FourGraphBox,
          ]
        });

        // USED
        fsSubtabs.push({
          title: "Used",
          tabId: "fs-used",
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new SolarisMetrics.Metric("fs", "fs_used")
                  .getAggrGraph(CHART_TYPE.area, true, 0)
              ],
              uuids: fs_usage.map(fs_usage_p => fs_usage_p.item_id),
              interval: GRAPH_INTERVAL.day,
              aggregated: true,
              label: 'Mounted on',
              minInterval: 60,
              properties: [
                {
                  label: "Filesystem",
                  values: filesystem_label
                }
              ]
            } as unknown as FourGraphBox,
          ]
        });

        // AVAILABLE
        fsSubtabs.push({
          title: "Available",
          tabId: "fs-available",
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new SolarisMetrics.Metric("fs", "fs_available")
                  .getAggrGraph(CHART_TYPE.area, true, 0)
              ],
              uuids: fs_usage.map(fs_usage_p => fs_usage_p.item_id),
              interval: GRAPH_INTERVAL.day,
              aggregated: true,
              label: 'Mounted on',
              minInterval: 60,
              properties: [
                {
                  label: "Filesystem",
                  values: filesystem_label
                }
              ]
            } as unknown as FourGraphBox,
          ]
        });

        // USAGE %
        fsSubtabs.push({
          title: "FS Usage %",
          tabId: "fs-usage",
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new SolarisMetrics.Metric("fs", "fs_usage")
                  .getAggrGraph(CHART_TYPE.line, false, 0)
              ],
              uuids: fs_usage.map(fs_usage_p => fs_usage_p.item_id),
              interval: GRAPH_INTERVAL.day,
              aggregated: true,
              label: 'Mounted on',
              minInterval: 60,
              properties: [
                {
                  label: "Filesystem",
                  values: filesystem_label
                }
              ]
            } as unknown as FourGraphBox,
          ]
        });

        allTabs.push({
          title: "FS",
          content: [],
          subTabs: fsSubtabs
        });
      }

      // Multipath header
      const itemPropertiesMultiSol = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'PATHSOL' } });
      if (itemPropertiesMultiSol) {
        let SolarisMultiTable = new Table()
          .addHeader({ value: 'Disk name', trim: false })
          .addHeader({ value: 'Disk Alias', trim: false })
          .addHeader({ value: 'Path properties', trim: false })
          .addHeader({ value: 'Path info', trim: false, newLines: true })
        let MultipathLines: { [item_id: string]: { disk_name: string; disk_alias: string; path_properties: string; path_info: string; path_status: string } } = JSON.parse(itemPropertiesMultiSol.property_value);
        for (const itemId in MultipathLines) {
          const line = MultipathLines[itemId];
          const split = line.path_info.trim().split(" ");
          if (split.length > 1) {
            const splitParts = split.map(sp => sp.split(","))
            let curren_path = "";
            for (let i = 0; i < splitParts[0].length; i++) {
              for (let j = 0; j < splitParts.length; j++) {
                curren_path += j === 0 ? splitParts[j][i] : ", " + splitParts[j][i];
              }
              curren_path += "\n";
            }
            line.path_info = curren_path.replaceAll(":", ": ").trim();

          }
          SolarisMultiTable.addRow([
            { order: 0, value: line.disk_name },
            { order: 1, value: line.disk_alias },
            { order: 2, value: line.path_properties },
            { order: 3, value: line.path_info },
          ]);
        }
        allTabs.push({
          title: 'Multipath',
          content: [
            SolarisMultiTable.generateBox()
          ]
        });
      }

      return new Page(title, allTabs);

    }
  }

  export class LdomtotalsPage extends SPage {
    async getPage() {
      let items = await this.objectItemsRepository.findBy({
        hw_type: this.hwType,
        subsystem: In(['ldom', 'cdom']),
      });
      let title = 'Totals';

      const tabFactoryLdom = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, "ldom", items.map(i => i.item_id));
      tabFactoryLdom.addTab("CPU", { metric: "cpu_utilization", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items }, undefined, undefined, true);
      tabFactoryLdom.addTab("Memory", { metric: "memory_allocated", default: MPDefault.LINE_STACKED, aggregate: METRIC_AGGREGATE.items }, undefined, undefined, true);

      return new Page(title, tabFactoryLdom.getTabs());

    }
  }

  export class LdomPage extends SPage {
    subsystem: string = 'ldom';

    async getPage() {
      let item = await this.objectItemsRepository.findOneBy({
        hw_type: this.hwType,
        subsystem: this.subsystem,
        item_id: this.itemId,
      });
      let title = 'LDOM ' + (item !== null ? item.label : this.itemId);

      const tabs: Tab[] = [];
      let summary = null;
      try {
        summary = await (new Summary(this.itemId + "_osagent", this.request)).gen();
      } catch (_) {}
      //const summary = await (new Summary(this.itemId, this.request)).gen();
      if (summary) {
        tabs.push(summary);
      }

      let osAgentItem = await this.objectItemsRepository.findOneBy({
        hw_type: this.hwType,
        subsystem: 'osagent',
        item_id: this.itemId + '_osagent',
      });

      const cpuSubTabs: Tab[] = [{
        title: 'CPU',
        tabId: 'cpu',
        content: [
          new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'ldom')
            .addItems([this.itemId])
            .addMetric('cpu_utilization', CHART_TYPE.line, false)
            .generateGraph()
        ]
      }];

      const memorySubTabs: Tab[] = [{
        title: 'Memory',
        tabId: 'memory',
        content: [
          new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'ldom')
            .addItems([this.itemId])
            .addMetric('memory_allocated', CHART_TYPE.line, false)
            .generateGraph()
        ]
      }];

      if (osAgentItem) {
        cpuSubTabs.push({
          title: 'CPU OS',
          tabId: 'cpu-os',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent')
              .addItems([this.itemId + "_osagent"])
              .addMetric('cpu_idle', CHART_TYPE.area, true, 0, Color.linux.metric.cpu.idle)
              .addMetric('cpu_system', CHART_TYPE.area, true, 1, Color.linux.metric.cpu.sys)
              .addMetric('cpu_user', CHART_TYPE.area, true, 2, Color.linux.metric.cpu.usr)
              .addMetric('cpu_wait', CHART_TYPE.area, true, 3, Color.linux.metric.cpu.wait)
              .generateGraph()
          ]
        }, {
          title: 'CPU Queue',
          tabId: 'cpu-queue',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent')
              .addItems([this.itemId + "_osagent"])
              .addMetric('virtual_p', CHART_TYPE.line, false, 0, Color.linux.metric.cpu.virtual)
              .addMetric('load', CHART_TYPE.line, false, 1, Color.linux.metric.cpu.load)
              .addMetric('blocked_p', CHART_TYPE.line, false, 2, Color.linux.metric.cpu.blocked)
              .generateGraph()
          ]
        }, {
          title: 'CPU Queue %',
          tabId: 'cpu-queue-perc',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent')
              .addItems([this.itemId + "_osagent"])
              .addMetric('load_avrg_perc', CHART_TYPE.line, false, 1, Color.linux.metric.cpu.load)
              .generateGraph()
          ]
        });

        memorySubTabs.push({
          title: 'Memory OS',
          tabId: 'memory-os',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent')
              .addItems([this.itemId + "_osagent"])
              .addMetric('mem_free', CHART_TYPE.area, true, 0, Color.linux.metric.memory.free)
              .addMetric('mem_in_use_client', CHART_TYPE.area, true, 1, Color.linux.metric.memory.client)
              .addMetric('mem_used', CHART_TYPE.area, true, 2, Color.linux.metric.memory.used)
              .generateGraph()
          ]
        }, {
          title: 'Memory %',
          tabId: 'memory-percent',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent')
              .addItems([this.itemId + "_osagent"])
              .addMetric('mem_percent', CHART_TYPE.line)
              .generateGraph()
          ]
        }, {
          title: 'Paging In/Out',
          tabId: 'paging-1',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent')
              .addItems([this.itemId + "_osagent"])
              .addMetric('pgs1', CHART_TYPE.line)
              .addMetric('pgs2', CHART_TYPE.line)
              .generateGraph()
          ]
        }, {
          title: 'Paging %',
          tabId: 'paging-2',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent')
              .addItems([this.itemId + "_osagent"])
              .addMetric('pgs4', CHART_TYPE.line)
              .generateGraph()
          ]
        });
      }

      tabs.push({ title: 'CPU', content: [], subTabs: cpuSubTabs });
      tabs.push({ title: 'Memory', content: [], subTabs: memorySubTabs });

      let sans = await this.objectItemsRepository.find({
        where: {
          hw_type: "solaris",
          subsystem: 'sanldom',
          parents: {
            parent: this.itemId + '_osagent'
          }
        },
        relations: {
          parents: true
        }
      });

      const tabFactorySan = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, "sanldom", sans.map(san => san.item_id));

      let osAgentSanItem = await this.objectItemsRepository.findOneBy({
        hw_type: this.hwType,
        subsystem: 'sanldom',
        item_id: this.itemId
      });

      if (sans.length >= 1) {
        tabFactorySan.addTab("SAN", [
          { metric: "bytes_read", default: MPDefault.READ_LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
          { metric: "bytes_write", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items }
        ], undefined, undefined, true);
        tabFactorySan.addTab("SAN IO", [
          { metric: "io_read", default: MPDefault.READ_LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
          { metric: "io_write", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items }
        ], undefined, undefined, true);
        tabFactorySan.addTab("SAN Latency", [
          { metric: "resp_time", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items },
        ], undefined, undefined, true);
      }

      let nets = await this.objectItemsRepository.find({
        where: {
          hw_type: "solaris",
          subsystem: 'netldom',
          parents: {
            parent: this.itemId
          }
        },
        relations: {
          parents: true
        }
      });

      const tabFactoryNet = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, "netldom", nets.map(net => net.item_id));

      if (nets.length >= 1) {
        tabFactoryNet.addTab("LAN", [
          { metric: "read_bytes", default: MPDefault.READ_LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
          { metric: "write_bytes", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items }
        ], undefined, undefined, true);
      }

      let vnets = await this.objectItemsRepository.find({
        where: {
          hw_type: "solaris",
          subsystem: 'vnetldom',
          parents: {
            parent: this.itemId
          }
        },
        relations: {
          parents: true
        }
      });

      const tabFactoryVnet = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, "vnetldom", vnets.map(vnet => vnet.item_id));

      if (vnets.length >= 1) {
        tabFactoryNet.addTab("VLAN", [
          { metric: "read_bytes", default: MPDefault.READ_LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
          { metric: "write_bytes", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items }
        ], undefined, undefined, true);
      }

      const allTabs = [...tabs, ...tabFactorySan.getTabs(), ...tabFactoryNet.getTabs(), ...tabFactoryVnet.getTabs()];

      const itemPropertiesFS = await this.itemPropertiesRepository.findOne({
        where: { item_id: this.itemId + '_osagent' , property_name: "FS_SOL" }
      });

      let fsTable: Table | null = null;

      if (itemPropertiesFS) {
        fsTable = new Table()
          .addHeader({ value: "Filesystem" })
          .addHeader({ value: "Total[GB]", number: true })
          .addHeader({ value: "Used[GB]", number: true })
          .addHeader({ value: "Available[GB]", number: true })
          .addHeader({ value: "Usage[%]", number: true })
          .addHeader({ value: "Mounted on" });

        const fsLines = JSON.parse(itemPropertiesFS.property_value);

        for (const fsId in fsLines) {
          const line = fsLines[fsId];
          fsTable.addRow([
            { order: 0, value: line.label },
            { order: 1, value: +line.total?.replace(/^(\d+\.\d).*$/, "$1") || "" },
            { order: 2, value: +line.used?.replace(/^(\d+\.\d).*$/, "$1") || "" },
            { order: 3, value: +line.available?.replace(/^(\d+\.\d).*$/, "$1") || "" },
            { order: 4, value: line.usage ? +line.usage : "" },
            { order: 5, value: line.mounted_on },
          ]);
        }

        fsTable.sortByIndex(4);
      }

      let fs_usage = await this.objectItemsRepository.find({
        where: {
          hw_type: "solaris",
          subsystem: 'fs',
          parents: {
            parent: this.itemId + '_osagent'
          }
        },
        relations: {
          parents: true
        }
      });


      if (fs_usage.length >= 1) {

        const itemIds = fs_usage.map(fs_usage_p => fs_usage_p.item_id);
        const filesystem_label = await ItemPropertiesWrapper.getProperty(itemIds, 'filesystem');
        const fsSubtabs: Tab[] = [];

        if (fsTable) {
          fsSubtabs.push({
            title: "Table",
            tabId: "fs-table",
            content: [fsTable.generateBox()]
          });
        }

        fsSubtabs.push({
          title: "Total",
          tabId: "fs-total",
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new SolarisMetrics.Metric("fs", "fs_total")
                  .getAggrGraph(CHART_TYPE.area, true, 0)
              ],
              uuids: itemIds,
              interval: GRAPH_INTERVAL.day,
              aggregated: true,
              label: 'Mounted on',
              minInterval: 60,
              properties: [
                {
                  label: "Filesystem",
                  values: filesystem_label
                }
              ]
            } as unknown as FourGraphBox,
          ]
        });

        fsSubtabs.push({
          title: "Used",
          tabId: "fs-used",
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new SolarisMetrics.Metric("fs", "fs_used")
                  .getAggrGraph(CHART_TYPE.area, true, 0)
              ],
              uuids: itemIds,
              interval: GRAPH_INTERVAL.day,
              aggregated: true,
              label: 'Mounted on',
              minInterval: 60,
              properties: [
                {
                  label: "Filesystem",
                  values: filesystem_label
                }
              ]
            } as unknown as FourGraphBox
          ]
        });

        fsSubtabs.push({
          title: "Available",
          tabId: "fs-available",
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new SolarisMetrics.Metric("fs", "fs_available")
                  .getAggrGraph(CHART_TYPE.area, true, 0)
              ],
              uuids: itemIds,
              interval: GRAPH_INTERVAL.day,
              aggregated: true,
              label: 'Mounted on',
              minInterval: 60,
              properties: [
                {
                  label: "Filesystem",
                  values: filesystem_label
                }
              ]
            } as unknown as FourGraphBox
          ]
        });

        fsSubtabs.push({
          title: "FS Usage %",
          tabId: "fs-usage",
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new SolarisMetrics.Metric("fs", "fs_usage")
                  .getAggrGraph(CHART_TYPE.line, false, 0)
              ],
              uuids: itemIds,
              interval: GRAPH_INTERVAL.day,
              aggregated: true,
              label: 'Mounted on',
              minInterval: 60,
              properties: [
                {
                  label: "Filesystem",
                  values: filesystem_label
                }
              ]
            } as unknown as FourGraphBox
          ]
        });

        allTabs.push({
          title: "FS",
          content: [],
          subTabs: fsSubtabs
        });
      }

      // Multipath header
      const itemPropertiesMultiSol = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'PATHSOL' } });
      if (itemPropertiesMultiSol) {
        let SolarisMultiTable = new Table()
          .addHeader({ value: 'Disk name', trim: false })
          .addHeader({ value: 'Disk Alias', trim: false })
          .addHeader({ value: 'Path properties', trim: false })
          .addHeader({ value: 'Path info', trim: false })
        let MultipathLines: { [item_id: string]: { disk_name: string; disk_alias: string; path_properties: string; path_info: string } } = JSON.parse(itemPropertiesMultiSol.property_value);
        for (const itemId in MultipathLines) {
          const line = MultipathLines[itemId];
          SolarisMultiTable.addRow([
            { order: 0, value: line.disk_name },
            { order: 1, value: line.disk_alias },
            { order: 2, value: line.path_properties },
            { order: 3, value: line.path_info },
          ]);
        }
        allTabs.push({
          title: 'Multipath',
          content: [
            SolarisMultiTable.generateBox()
          ]
        });
      }

      return new Page(title, allTabs);

    }
  }

  export class StandalonePage extends SPage {
    subsystem: string = 'osagent';

    async getPage() {
      let item = await this.objectItemsRepository.findOneBy({
        hw_type: this.hwType,
        subsystem: this.subsystem,
        item_id: this.itemId,
      });
      let title = 'STANDALONE ' + (item !== null ? item.label : this.itemId);

      const standaloneTabs: Tab[] = [];
      const standaloneSum = await (new Summary(this.itemId, this.request)).gen();
      if (standaloneSum) {
        standaloneTabs.push(standaloneSum);
      }

      standaloneTabs.push({
        title: 'CPU',
        content: [],
        subTabs: [{
          title: 'CPU OS',
          tabId: 'cpu-os',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent')
              .addItems([this.itemId])
              .addMetric('cpu_idle', CHART_TYPE.area, true, 0, Color.linux.metric.cpu.idle)
              .addMetric('cpu_system', CHART_TYPE.area, true, 1, Color.linux.metric.cpu.sys)
              .addMetric('cpu_user', CHART_TYPE.area, true, 2, Color.linux.metric.cpu.usr)
              .addMetric('cpu_wait', CHART_TYPE.area, true, 3, Color.linux.metric.cpu.wait)
              .generateGraph()
          ]
        }, {
          title: 'CPU Queue',
          tabId: 'cpu-queue',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent')
              .addItems([this.itemId])
              .addMetric('virtual_p', CHART_TYPE.line, false, 0, Color.linux.metric.cpu.virtual)
              .addMetric('load', CHART_TYPE.line, false, 1, Color.linux.metric.cpu.load)
              .addMetric('blocked_p', CHART_TYPE.line, false, 2, Color.linux.metric.cpu.blocked)
              .generateGraph()
          ]
        }, {
          title: 'CPU Queue %',
          tabId: 'cpu-queue-perc',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent')
              .addItems([this.itemId])
              .addMetric('load_avrg_perc', CHART_TYPE.line, false, 1, Color.linux.metric.cpu.load)
              .generateGraph()
          ]
        }]
      });

      standaloneTabs.push({
        title: 'Memory',
        content: [],
        subTabs: [{
          title: 'Memory OS',
          tabId: 'memory-os',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent')
              .addItems([this.itemId])
              .addMetric('mem_free', CHART_TYPE.area, true, 0, Color.linux.metric.memory.free)
              .addMetric('mem_in_use_client', CHART_TYPE.area, true, 1, Color.linux.metric.memory.client)
              .addMetric('mem_used', CHART_TYPE.area, true, 2, Color.linux.metric.memory.used)
              .generateGraph()
          ]
        }, {
          title: 'Memory %',
          tabId: 'memory-percent',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent')
              .addItems([this.itemId])
              .addMetric('mem_percent', CHART_TYPE.line)
              .generateGraph()
          ]
        }, {
          title: 'Paging In/Out',
          tabId: 'paging-1',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent')
              .addItems([this.itemId])
              .addMetric('pgs1', CHART_TYPE.line)
              .addMetric('pgs2', CHART_TYPE.line)
              .generateGraph()
          ]
        }, {
          title: 'Paging %',
          tabId: 'paging-2',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent')
              .addItems([this.itemId])
              .addMetric('pgs4', CHART_TYPE.line)
              .generateGraph()
          ]
        }]
      });

      let sans = await this.objectItemsRepository.find({
        where: {
          hw_type: "solaris",
          subsystem: 'sanldom',
          parents: {
            parent: this.itemId
          }
        },
        relations: {
          parents: true
        }
      });

      const tabFactorySan = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, "sanldom", sans.map(san => san.item_id));

      let osAgentSanItem = await this.objectItemsRepository.findOneBy({
        hw_type: this.hwType,
        subsystem: 'sanldom',
        item_id: this.itemId + 'sanldom',
      });

      if (sans.length >= 1) {
        tabFactorySan.addTab("SAN", [
          { metric: "bytes_read", default: MPDefault.READ_LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
          { metric: "bytes_write", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items }
        ], undefined, undefined, true);
        tabFactorySan.addTab("SAN IO", [
          { metric: "io_read", default: MPDefault.READ_LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
          { metric: "io_write", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items }
        ], undefined, undefined, true);
        tabFactorySan.addTab("SAN Latency", [
          { metric: "resp_time", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items },
        ], undefined, undefined, true);
      }

      let pools = await this.objectItemsRepository.find({
        where: {
          hw_type: "solaris",
          subsystem: 'pool',
          parents: {
            parent: this.itemId
          }
        },
        relations: {
          parents: true
        }
      });

      const tabFactoryPool = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, "pool", pools.map(pool => pool.item_id));
      if (pools.length >= 1) {
        tabFactoryPool.addTab("Pool", [
          { metric: "size", color: Color.metric.total, default: MPDefault.LINE },
          { metric: "used", color: Color.metric.used, default: MPDefault.LINE },
        ]);
      }

      const allTabs = [...standaloneTabs, ...tabFactorySan.getTabs(), ...tabFactoryPool.getTabs()];

      const itemPropertiesFS = await this.itemPropertiesRepository.findOne({
        where: { item_id: this.itemId, property_name: "FS_SOL" }
      });

      let fsTable: Table | null = null;

      if (itemPropertiesFS) {
        fsTable = new Table()
          .addHeader({ value: "Filesystem" })
          .addHeader({ value: "Total[GB]", number: true })
          .addHeader({ value: "Used[GB]", number: true })
          .addHeader({ value: "Available[GB]", number: true })
          .addHeader({ value: "Usage[%]", number: true })
          .addHeader({ value: "Mounted on" });

        const fsLines = JSON.parse(itemPropertiesFS.property_value);

        for (const fsId in fsLines) {
          const line = fsLines[fsId];
          fsTable.addRow([
            { order: 0, value: line.label },
            { order: 1, value: +line.total?.replace(/^(\d+\.\d).*$/, "$1") || "" },
            { order: 2, value: +line.used?.replace(/^(\d+\.\d).*$/, "$1") || "" },
            { order: 3, value: +line.available?.replace(/^(\d+\.\d).*$/, "$1") || "" },
            { order: 4, value: line.usage ? +line.usage : "" },
            { order: 5, value: line.mounted_on },
          ]);
        }

        fsTable.sortByIndex(4);
      }

      let fs_usage = await this.objectItemsRepository.find({
        where: {
          hw_type: "solaris",
          subsystem: 'fs',
          parents: {
            parent: this.itemId
          }
        },
        relations: {
          parents: true
        }
      });


      if (fs_usage.length >= 1) {

        const itemIds = fs_usage.map(fs_usage_p => fs_usage_p.item_id);
        const filesystem_label = await ItemPropertiesWrapper.getProperty(itemIds, 'filesystem');
        const fsSubtabs: Tab[] = [];

        if (fsTable) {
          fsSubtabs.push({
            title: "Table",
            tabId: "fs-table",
            content: [fsTable.generateBox()]
          });
        }

        fsSubtabs.push({
          title: "Total",
          tabId: "fs-total",
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new SolarisMetrics.Metric("fs", "fs_total")
                  .getAggrGraph(CHART_TYPE.area, true, 0)
              ],
              uuids: itemIds,
              interval: GRAPH_INTERVAL.day,
              aggregated: true,
              label: 'Mounted on',
              minInterval: 60,
              properties: [
                {
                  label: "Filesystem",
                  values: filesystem_label
                }
              ]
            } as unknown as FourGraphBox,
          ]
        });

        fsSubtabs.push({
          title: "Used",
          tabId: "fs-used",
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new SolarisMetrics.Metric("fs", "fs_used")
                  .getAggrGraph(CHART_TYPE.area, true, 0)
              ],
              uuids: itemIds,
              interval: GRAPH_INTERVAL.day,
              aggregated: true,
              label: 'Mounted on',
              minInterval: 60,
              properties: [
                {
                  label: "Filesystem",
                  values: filesystem_label
                }
              ]
            } as unknown as FourGraphBox
          ]
        });

        fsSubtabs.push({
          title: "Available",
          tabId: "fs-available",
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new SolarisMetrics.Metric("fs", "fs_available")
                  .getAggrGraph(CHART_TYPE.area, true, 0)
              ],
              uuids: itemIds,
              interval: GRAPH_INTERVAL.day,
              aggregated: true,
              label: 'Mounted on',
              minInterval: 60,
              properties: [
                {
                  label: "Filesystem",
                  values: filesystem_label
                }
              ]
            } as unknown as FourGraphBox
          ]
        });

        fsSubtabs.push({
          title: "FS Usage %",
          tabId: "fs-usage",
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new SolarisMetrics.Metric("fs", "fs_usage")
                  .getAggrGraph(CHART_TYPE.line, false, 0)
              ],
              uuids: itemIds,
              interval: GRAPH_INTERVAL.day,
              aggregated: true,
              label: 'Mounted on',
              minInterval: 60,
              properties: [
                {
                  label: "Filesystem",
                  values: filesystem_label
                }
              ]
            } as unknown as FourGraphBox
          ]
        });

        allTabs.push({
          title: "FS",
          content: [],
          subTabs: fsSubtabs
        });
      }

      // Multipath header
      const itemPropertiesMultiSol = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'PATHSOL' } });
      if (itemPropertiesMultiSol) {
        let SolarisMultiTable = new Table()
          .addHeader({ value: 'Disk name', trim: false })
          .addHeader({ value: 'Disk Alias', trim: false })
          .addHeader({ value: 'Path properties', trim: false })
          .addHeader({ value: 'Path info', trim: false })
        let MultipathLines: { [item_id: string]: { disk_name: string; disk_alias: string; path_properties: string; path_info: string } } = JSON.parse(itemPropertiesMultiSol.property_value);
        for (const itemId in MultipathLines) {
          const line = MultipathLines[itemId];
          SolarisMultiTable.addRow([
            { order: 0, value: line.disk_name },
            { order: 1, value: line.disk_alias },
            { order: 2, value: line.path_properties },
            { order: 3, value: line.path_info },
          ]);
        }
        allTabs.push({
          title: 'Multipath',
          content: [
            SolarisMultiTable.generateBox()
          ]
        });
      }

      return new Page(title, allTabs);
    }
  }


  export class ZonePage extends SPage {
    subsystem: string = 'zone';

    async getPage() {
      let item = await this.objectItemsRepository.findOneBy({
        hw_type: this.hwType,
        subsystem: this.subsystem,
        item_id: this.itemId,
      });
      let title = 'ZONE ' + (item !== null ? item.label : this.itemId);

      const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, "zone", [this.itemId]);
      tabFactory.addTab("CPU", { metric: "cpu_used_in_cores", default: MPDefault.LINE });
      tabFactory.addTab("CPU percent", { metric: "cpu_used_in_perc", default: MPDefault.LINE });
      tabFactory.addTab("Memory", [
        { metric: "used_memory", default: MPDefault.AREA_AGGR },
      ]);
      tabFactory.addTab("Net", { metric: "net_used_in_perc", default: MPDefault.LINE });

      const allTabs = tabFactory.getTabs();

      // Zone under CDOM/LDOM (mapping)
      const agentMappingRepo = getDataSource().getRepository(AgentMapping);
      const mapping = await agentMappingRepo.findOne({
        where: { item_id: this.itemId }
      });

      const agentId = mapping?.agent_id;

      const fsProperty = await this.itemPropertiesRepository.findOne({
        where: { item_id: agentId, property_name: "FS_SOL" }
      });

      let fsTable: Table | null = null;

      if (fsProperty) {
        fsTable = new Table()
          .addHeader({ value: "Filesystem" })
          .addHeader({ value: "Total[GB]", number: true })
          .addHeader({ value: "Used[GB]", number: true })
          .addHeader({ value: "Available[GB]", number: true })
          .addHeader({ value: "Usage[%]", number: true })
          .addHeader({ value: "Mounted on" });

        const rows = JSON.parse(fsProperty.property_value);

        for (const fsId in rows) {
          const line = rows[fsId];
          fsTable.addRow([
            { order: 0, value: line.label },
            { order: 1, value: +line.total?.replace(/^(\d+\.\d).*$/, "$1") || "" },
            { order: 2, value: +line.used?.replace(/^(\d+\.\d).*$/, "$1") || "" },
            { order: 3, value: +line.available?.replace(/^(\d+\.\d).*$/, "$1") || "" },
            { order: 4, value: line.usage ? +line.usage : "" },
            { order: 5, value: line.mounted_on },
          ]);
        }

        fsTable.sortByIndex(4);
      }

      let fs_usage = await this.objectItemsRepository.find({
        where: {
          hw_type: "solaris",
          subsystem: "fs",
          parents: {
            parent: agentId
          }
        },
        relations: {
          parents: true
        }
      });


      if (fs_usage.length >= 1) {

        const itemIds = fs_usage.map(fs_usage_p => fs_usage_p.item_id);
        const filesystem_label = await ItemPropertiesWrapper.getProperty(itemIds, 'filesystem');
        const fsSubtabs: Tab[] = [];

        if (fsTable) {
          fsSubtabs.push({
            title: "Table",
            tabId: "fs-table",
            content: [fsTable.generateBox()]
          });
        }

        fsSubtabs.push({
          title: "Total",
          tabId: "fs-total",
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new SolarisMetrics.Metric("fs", "fs_total")
                  .getAggrGraph(CHART_TYPE.area, true, 0)
              ],
              uuids: itemIds,
              interval: GRAPH_INTERVAL.day,
              aggregated: true,
              label: 'Mounted on',
              minInterval: 60,
              properties: [
                {
                  label: "Filesystem",
                  values: filesystem_label
                }
              ]
            } as unknown as FourGraphBox,
          ]
        });

        fsSubtabs.push({
          title: "Used",
          tabId: "fs-used",
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new SolarisMetrics.Metric("fs", "fs_used")
                  .getAggrGraph(CHART_TYPE.area, true, 0)
              ],
              uuids: itemIds,
              interval: GRAPH_INTERVAL.day,
              aggregated: true,
              label: 'Mounted on',
              minInterval: 60,
              properties: [
                {
                  label: "Filesystem",
                  values: filesystem_label
                }
              ]
            } as unknown as FourGraphBox
          ]
        });

        fsSubtabs.push({
          title: "Available",
          tabId: "fs-available",
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new SolarisMetrics.Metric("fs", "fs_available")
                  .getAggrGraph(CHART_TYPE.area, true, 0)
              ],
              uuids: itemIds,
              interval: GRAPH_INTERVAL.day,
              aggregated: true,
              label: 'Mounted on',
              minInterval: 60,
              properties: [
                {
                  label: "Filesystem",
                  values: filesystem_label
                }
              ]
            } as unknown as FourGraphBox
          ]
        });

        fsSubtabs.push({
          title: "FS Usage %",
          tabId: "fs-usage",
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new SolarisMetrics.Metric("fs", "fs_usage")
                  .getAggrGraph(CHART_TYPE.line, false, 0)
              ],
              uuids: itemIds,
              interval: GRAPH_INTERVAL.day,
              aggregated: true,
              label: 'Mounted on',
              minInterval: 60,
              properties: [
                {
                  label: "Filesystem",
                  values: filesystem_label
                }
              ]
            } as unknown as FourGraphBox
          ]
        });

        allTabs.push({
          title: "FS",
          content: [],
          subTabs: fsSubtabs
        });
      }

      return new Page(title, allTabs);
    }
  }

  export class CdomtopPage extends SPage {
    title: string = 'CDOM TOP';
    subsystem: string = 'cdom';
    withItemId: boolean = true;
    async getPage() {
      const top = new Top();
      top.setSubsystem('solaris', this.subsystem);
      top.setAcl(this.request);

      const tabs = await top.genTabs();

      const customTop = CustomTop.generateRequestBox(
        this.hwType,
        this.subsystem,
        undefined,
        ['cdom'],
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

  export class LdomtopPage extends SPage {
    title: string = 'LDOM TOP';
    subsystem: string = 'ldom';
    withItemId: boolean = true;
    async getPage() {
      const top = new Top();
      top.setSubsystem('solaris', this.subsystem);
      top.setParentSubsystem('cdom');
      top.setAcl(this.request);

      const tabs = await top.genTabs();

      const customTop = CustomTop.generateRequestBox(
        this.hwType,
        this.subsystem,
        undefined,
        ['ldom'],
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

  export class HeatmapPage extends SPage {
    title: string = 'Heatmap';

    async getPage() {
      let title = 'Heatmap';

      let tabs: Tab[] = [];

      // vm
      tabs.push({
        title: 'VM',
        content:
          Object.values(await new Heatmap('solaris', 'ldom', true)
            .virtHeatmapBox(this.request))
        ,
      });

      // vm table
      let vmTable = new Table()
        .addHeader({ value: 'LDOM' })
        .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' })

      let vms = await this.objectItemsRepository.find({
        where: {
          hw_type: 'solaris',
          subsystem: 'ldom'
        },
        relations: {
          heatmaps: true,
          parents: {
            _parent: true
          }
        }
      });

      vms = vms.filter(vm => vm.parents && vm.parents.length > 0);

      // ACL filter
      vms = await ACLCheck.filterObjectItemsWithRequest(this.request, vms);

      for (const vm of vms) {
        const cpu = vm.heatmaps.find(heatmap => heatmap.metric === 'cpu_utilization');
        vmTable.addRow([
          { order: 0, value: vm ? vm.label : 'undefined', url: URL.generate('solaris', 'ldom', vm.item_id) },
          { order: 1, value: cpu ? cpu.value : null },
        ]);
      }

      vmTable.sortByIndex(1);
      vmTable.setBoxExport("solaris_hratmap_vm_export");

      tabs.push({
        title: 'VM table',
        content: [vmTable.generateBox()],
      });

      // server
      tabs.push({
        title: 'Server',
        content:
          Object.values(await new Heatmap('solaris', 'cdom', true)
            .virtHeatmapBox(this.request))
        ,
      });

      // server table
      let serverTable = new Table()
        .addHeader({ value: 'CDOM' })
        .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' });

      let servers = await this.objectItemsRepository.find({
        where: {
          hw_type: 'solaris',
          subsystem: 'cdom'
        },
        relations: {
          heatmaps: true,
          parents: {
            _parent: true
          }
        }
      });

      //servers = servers.filter(server => !server.parents || server.parents.length === 0);

      // ACL filter
      servers = await ACLCheck.filterObjectItemsWithRequest(this.request, servers);

      for (const server of servers) {
        const cpu = server.heatmaps.find(heatmap => heatmap.metric === 'cpu_utilization');
        serverTable.addRow([
          { order: 0, value: server ? server.label : 'undefined', url: URL.generate('solaris', 'cdom', server.item_id) },
          { order: 1, value: cpu ? cpu.value : null },
        ]);
      }

      serverTable.sortByIndex(1);
      serverTable.setBoxExport("solaris_hratmap_server_export");

      tabs.push({
        title: 'Server table',
        content: [serverTable.generateBox()],
      });

      return new Page(title, tabs);

    }
  }

  export class FilesystemPage extends SPage {
    title: string = 'Filesystem';

    async getPage() {
      let title = 'Filesystem';
      let tabs: Tab[] = [];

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
        property_name: 'FS_SOL'
      });

      const parents = await this.objectItemsRepository.find({
        where: {
          hw_type: 'solaris',
          subsystem: In(['ldom', 'cdom', 'osagent', 'osagent_zone'])
        }
      });

      for (const itemProperty of itemProperties) {
        let fsLines: any = JSON.parse(itemProperty.property_value);

        for (const fsId in fsLines) {
          const line = fsLines[fsId];
          const solItemId = itemProperty.item_id;
          const parentObj = parents.find(p => p.item_id === solItemId);

          fsTable.addRow([
            { order: 0, value: parentObj?.label ?? solItemId },
            { order: 1, value: line.label },
            { order: 2, value: parseFloat(line.total) || "" },
            { order: 3, value: parseFloat(line.used) || "" },
            { order: 4, value: parseFloat(line.available) || "" },
            { order: 5, value: +line.usage || "" },
            { order: 6, value: line.mounted_on },
          ]);
        }
      }

      fsTable.sortByIndex(5);

      tabs.push({
        title: 'FS',
        content: [fsTable.generateBox()],
      });

      const fs_usage = await this.objectItemsRepository.find({
        where: {
          hw_type: 'solaris',
          subsystem: 'fs'
        },
        relations: {
          parents: true
        }
      });


      if (fs_usage.length === 0) {
        this.page = new Page(title, tabs);
        return this.page;
      }

      const fsItemIds = fs_usage.map(f => f.item_id);

      const filesystem_label = await ItemPropertiesWrapper.getProperty(
        fsItemIds,
        "filesystem"
      );

      // parent system label
      const parentLabels = Object.fromEntries(
        fs_usage.map(fs => {
          const parentId = fs.parents?.[0]?.parent;
          const parentObj = parents.find(p => p.item_id === parentId);

          // osagent items with _osagent suffix belong to an ldom or cdom — link there instead
          let targetObj = parentObj;
          if (parentObj?.subsystem === 'osagent' && parentObj.item_id.endsWith('_osagent')) {
            const baseId = parentObj.item_id.replace(/_osagent$/, '');
            targetObj = parents.find(p => p.item_id === baseId && (p.subsystem === 'ldom' || p.subsystem === 'cdom'))
              ?? parentObj;
          }

          return [
            fs.item_id,
            {
              value: parentObj?.label ?? parentId ?? "Unknown",
              url: targetObj
                ? URL.generate("solaris", targetObj.subsystem, targetObj.item_id)
                : undefined
            }
          ];
        })
      );

      const commonProperties = [
        {
          label: "Filesystem",
          values: filesystem_label,
          search: true
        },
        {
          label: "System",
          values: parentLabels,
          showInGraph: true
        }
      ];

      tabs.push({
        title: "Total",
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new SolarisMetrics.Metric("fs", "fs_total")
                .getAggrGraph(CHART_TYPE.area, true, 0)
            ],
            uuids: fsItemIds,
            aggregated: true,
            interval: GRAPH_INTERVAL.day,
            minInterval: 60,
            label: "Mounted on",
            properties: commonProperties
          } as unknown as FourGraphBox
        ]
      });

      tabs.push({
        title: "Used",
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new SolarisMetrics.Metric("fs", "fs_used")
                .getAggrGraph(CHART_TYPE.area, true, 0)
            ],
            uuids: fsItemIds,
            aggregated: true,
            interval: GRAPH_INTERVAL.day,
            minInterval: 60,
            label: "Mounted on",
            properties: commonProperties
          } as unknown as FourGraphBox
        ]
      });

      tabs.push({
        title: "Available",
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new SolarisMetrics.Metric("fs", "fs_available")
                .getAggrGraph(CHART_TYPE.area, true, 0)
            ],
            uuids: fsItemIds,
            aggregated: true,
            interval: GRAPH_INTERVAL.day,
            minInterval: 60,
            label: "Mounted on",
            properties: commonProperties
          } as unknown as FourGraphBox
        ]
      });

      tabs.push({
        title: "Usage %",
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new SolarisMetrics.Metric("fs", "fs_usage")
                .getAggrGraph(CHART_TYPE.area, true, 0)
            ],
            uuids: fsItemIds,
            aggregated: true,
            interval: GRAPH_INTERVAL.day,
            minInterval: 60,
            label: "Mounted on",
            properties: commonProperties
          } as unknown as FourGraphBox
        ]
      });

      this.page = new Page(title, tabs);
      return this.page;
    }
  }


 export class SolarisMetrics {
  static Metric = class extends Metric {
    constructor(subsystem: string, metric: string) {
      super();
      this.metric = metric;

      const definition = MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, subsystem, metric);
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

}