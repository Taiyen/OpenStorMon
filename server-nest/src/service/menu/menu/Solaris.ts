import { MenuFolder, MenuLink, Newable } from "@dto/menuResponse.dto";
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { AbstractFolder, AbstractPage } from "./AbstractMenu";
import { getDataSource } from '@xormon/config/dataSource';
import { GraphTableProperty, Page, Tab } from '@dto/pageResponse.dto';
import { MPDefault, TabFactory } from "./TabFactory";
import { ClassKey } from "@const/class.constants";
import { HwTypeKey } from "@const/hwTypeKey.constants";
import { Color } from '@const/color.constants';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { URL } from './URL';
import { CHART_TYPE, METRIC_AGGREGATE } from '@const/pageResponse.constants';
import { Table } from './Table';
import { Heatmap } from './Heatmap';
import { In } from "typeorm";
import { Top } from "./Top";
import { CustomTop } from "./CustomTop";
import { GraphBuilder } from "./GraphBuilder";
import { ItemPropertiesWrapper } from '@xormon/service/configuration/ItemPropertiesWrapper';
import { AgentMapping } from '@entity/agentMapping.entity';
import { Summary } from './Summary';
import { LogWrapper } from './LogWrapper';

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
      // menuItems.push(new MenuLink('Performance View', this.hwType + '/ldom-performance', 'ldom-performance'));
      menuItems.push(new MenuLink('Filesystem', this.hwType + '/filesystem', 'filesystem'));

      if (await LogWrapper.checkOsAgentLogPage(this.hwType)) {
        menuItems.push(new MenuLink('Error Log', this.hwType + '/logs', 'logs'));
      }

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

      const os_agent_map: { [key: string]: boolean; } = {};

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

  export class LogsPage extends SPage {
    async getPage() {
      return LogWrapper.generateOsAgentLogPage(this.hwType);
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

      const osagentId = this.itemId.endsWith('_osagent') ? this.itemId : this.itemId + '_osagent';
      let osagentZones = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'zone',
          parents: {
            parent: osagentId
          }
        }
      });

      if (osagentZones.length > 0) {
        menuItems.push(new MenuFolder('ZONE', this.hwType + '/zone-ldom?ids=' + this.itemId, this.hwType, 'zone', this.itemId, ZoneldomFolder));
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

      const tabFactoryLdom = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, "ldom", [this.itemId]);
      tabFactoryLdom.addSubtab("CPU", "cpu", "CPU", { metric: "cpu_utilization", default: MPDefault.LINE });
      tabFactoryLdom.addSubtab("Memory", "memory", "Memory", { metric: "memory_allocated", default: MPDefault.LINE });

      const tabFactoryOsAgent = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, "osagent", [this.itemId + "_osagent"]);
      tabFactoryOsAgent.addSubtab("CPU", "cpu-os", "CPU OS", [
        { metric: "cpu_idle", default: MPDefault.AREA_STACKED, order: 3, color: Color.linux.metric.cpu.idle },
        { metric: "cpu_system", default: MPDefault.AREA_STACKED, order: 1, color: Color.linux.metric.cpu.sys },
        { metric: "cpu_user", default: MPDefault.AREA_STACKED, order: 2, color: Color.linux.metric.cpu.usr },
        { metric: "cpu_wait", default: MPDefault.AREA_STACKED, order: 0, color: Color.linux.metric.cpu.wait },
      ]);
      tabFactoryOsAgent.addSubtab("CPU", "cpu-queue", "CPU Queue", [
        { metric: "virtual_p", default: MPDefault.LINE, order: 0, color: Color.linux.metric.cpu.virtual },
        { metric: "load", default: MPDefault.LINE, order: 1, color: Color.linux.metric.cpu.load },
        { metric: "blocked_p", default: MPDefault.LINE, order: 2, color: Color.linux.metric.cpu.blocked },
      ]);
      tabFactoryOsAgent.addSubtab("CPU", "cpu-queue-perc", "CPU Queue %", { metric: "load_avrg_perc", default: MPDefault.LINE, order: 1, color: Color.linux.metric.cpu.load });
      tabFactoryOsAgent.addSubtab("Memory", "memory-os", "Memory OS", [
        { metric: "mem_free", default: MPDefault.AREA_STACKED, order: 2, color: Color.linux.metric.memory.free },
        { metric: "mem_in_use_client", default: MPDefault.AREA_STACKED, order: 1, color: Color.linux.metric.memory.client },
        { metric: "mem_used", default: MPDefault.AREA_STACKED, order: 0, color: Color.linux.metric.memory.used },
      ]);
      tabFactoryOsAgent.addSubtab("Memory", "memory-percent", "Memory %", { metric: "mem_percent", default: MPDefault.LINE });
      tabFactoryOsAgent.addSubtab("Memory", "paging-1", "Paging In/Out", [
        { metric: "pgs1", default: MPDefault.LINE },
        { metric: "pgs2", default: MPDefault.LINE },
      ]);
      tabFactoryOsAgent.addSubtab("Memory", "paging-2", "Paging %", { metric: "pgs4", default: MPDefault.LINE });

      const ldomTabs = tabFactoryLdom.getTabs();
      const osAgentTabs = tabFactoryOsAgent.getTabs();
      ldomTabs.find(t => t.title === "CPU")?.subTabs?.push(...(osAgentTabs.find(t => t.title === "CPU")?.subTabs ?? []));
      ldomTabs.find(t => t.title === "Memory")?.subTabs?.push(...(osAgentTabs.find(t => t.title === "Memory")?.subTabs ?? []));

      tabs.push(...ldomTabs);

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
        ], { setAggregated: true });
        tabFactorySan.addSubtab("SAN", 'san-io', 'IO', [
          { metric: "io_read", default: MPDefault.READ_LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
          { metric: "io_write", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items }
        ], { setAggregated: true });
        tabFactorySan.addSubtab("SAN", 'san-latency', 'Latency', [
          { metric: "resp_time", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items },
        ], { setAggregated: true });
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
        ], { setAggregated: true });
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
        ], { setAggregated: true });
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

      const allTabs = [...tabs, ...tabFactorySan.getTabs(), ...tabFactoryNet.getTabs(), ...tabFactoryVnet.getTabs(), ...tabFactoryPool.getTabs()];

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

        const tabFactoryFs = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, "fs", itemIds);
        const fsOptions = {
          setAggregated: true,
          label: 'Mounted on',
          minInterval: 60,
          properties: [
            {
              label: "Filesystem",
              values: filesystem_label
            }
          ]
        };

        if (fsTable) {
          tabFactoryFs.addContentSubtab("FS", "fs-table", "Table", [fsTable.generateBox()]);
        }

        tabFactoryFs.addSubtab("FS", "fs-total", "Total", { metric: "fs_total", type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, fsOptions);
        tabFactoryFs.addSubtab("FS", "fs-used", "Used", { metric: "fs_used", type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, fsOptions);
        tabFactoryFs.addSubtab("FS", "fs-available", "Available", { metric: "fs_available", type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, fsOptions);
        tabFactoryFs.addSubtab("FS", "fs-usage", "FS Usage %", { metric: "fs_usage", type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, fsOptions);

        allTabs.push(...tabFactoryFs.getTabs());
      }

      // Multipath header
      const itemPropertiesMultiSol = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'PATHSOL' } });
      if (itemPropertiesMultiSol) {
        let SolarisMultiTable = new Table()
          .addHeader({ value: 'Disk name', trim: false })
          .addHeader({ value: 'Disk Alias', trim: false })
          .addHeader({ value: 'Path properties', trim: false })
          .addHeader({ value: 'Path info', trim: false, newLines: true });
        let MultipathLines: { [item_id: string]: { disk_name: string; disk_alias: string; path_properties: string; path_info: string; path_status: string; }; } = JSON.parse(itemPropertiesMultiSol.property_value);
        for (const itemId in MultipathLines) {
          const line = MultipathLines[itemId];
          const split = line.path_info.trim().split(" ");
          if (split.length > 1) {
            const splitParts = split.map(sp => sp.split(","));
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

      const cdomLogsTab = LogWrapper.generateAgentLogTab(this.itemId + '_osagent', 'solaris');
      if (cdomLogsTab) {
        allTabs.push(cdomLogsTab);
      }

      return new Page(title, allTabs);

    }
  }

  export class LdomperformancePage extends SPage {
    title: string = 'Performance View';
    withItemId: boolean = false;

    protected async buildBoxIngredients(): Promise<{ itemIds: string[]; properties: GraphTableProperty[]; filterProperties: string[]; builder: GraphBuilder }> {
      const ldoms = await this.objectItemsRepository.findBy({
        hw_type: HwTypeKey.SOLARIS,
        subsystem: 'ldom',
      });
      const ldomIds = await ACLCheck.filterItemsWithRequest(this.request, ldoms.map(ldom => ldom.item_id));

      const cdomProperty = await GraphBuilder.addParentAsProperty('CDOM', ldomIds, 'cdom');
      const filterProperties = ['CDOM'];
      const properties = [cdomProperty];

      const builder = new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'ldom')
        .addMetric('cpu_utilization', CHART_TYPE.line, false, 0, Color.metric.cpu.used)
        .addMetric('memory_allocated', CHART_TYPE.line, false, 0, Color.metric.memory.used)
        .addItems(ldomIds)
        .setAggregated()
        .addProperty(cdomProperty)
        .setFilterProperties(filterProperties)
        .addUrl();

      return { itemIds: ldomIds, properties, filterProperties, builder };
    }

    async getPage() {
      const { builder } = await this.buildBoxIngredients();
      const box = await builder.generatePerformanceBox();
      const tabs: Tab[] = [{ title: this.title, content: [box] }];
      this.page = new Page(this.title, tabs);
      return this.page;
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
      tabFactoryLdom.addTab("CPU", { metric: "cpu_utilization", default: MPDefault.LINE_AGGR, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true });
      tabFactoryLdom.addTab("Memory", { metric: "memory_allocated", default: MPDefault.LINE_STACKED, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true });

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
      } catch (_) { }
      //const summary = await (new Summary(this.itemId, this.request)).gen();
      if (summary) {
        tabs.push(summary);
      }

      let osAgentItem = await this.objectItemsRepository.findOneBy({
        hw_type: this.hwType,
        subsystem: 'osagent',
        item_id: this.itemId + '_osagent',
      });

      const tabFactoryLdom = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, "ldom", [this.itemId]);
      tabFactoryLdom.addSubtab("CPU", "cpu", "CPU", { metric: "cpu_utilization", default: MPDefault.LINE });
      tabFactoryLdom.addSubtab("Memory", "memory", "Memory", { metric: "memory_allocated", default: MPDefault.LINE });

      const tabFactoryOsAgent = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, "osagent", [this.itemId + "_osagent"]);

      if (osAgentItem) {
        tabFactoryOsAgent.addSubtab("CPU", "cpu-os", "CPU OS", [
          { metric: "cpu_idle", default: MPDefault.AREA_STACKED, order: 0, color: Color.linux.metric.cpu.idle },
          { metric: "cpu_system", default: MPDefault.AREA_STACKED, order: 1, color: Color.linux.metric.cpu.sys },
          { metric: "cpu_user", default: MPDefault.AREA_STACKED, order: 2, color: Color.linux.metric.cpu.usr },
          { metric: "cpu_wait", default: MPDefault.AREA_STACKED, order: 3, color: Color.linux.metric.cpu.wait },
        ], { skipNull: true });
        tabFactoryOsAgent.addSubtab("CPU", "cpu-queue", "CPU Queue", [
          { metric: "virtual_p", default: MPDefault.LINE, order: 0, color: Color.linux.metric.cpu.virtual },
          { metric: "load", default: MPDefault.LINE, order: 1, color: Color.linux.metric.cpu.load },
          { metric: "blocked_p", default: MPDefault.LINE, order: 2, color: Color.linux.metric.cpu.blocked },
        ]);
        tabFactoryOsAgent.addSubtab("CPU", "cpu-queue-perc", "CPU Queue %", { metric: "load_avrg_perc", default: MPDefault.LINE, order: 1, color: Color.linux.metric.cpu.load });

        tabFactoryOsAgent.addSubtab("Memory", "memory-os", "Memory OS", [
          { metric: "mem_free", default: MPDefault.AREA_STACKED, order: 2, color: Color.linux.metric.memory.free },
          { metric: "mem_in_use_client", default: MPDefault.AREA_STACKED, order: 1, color: Color.linux.metric.memory.client },
          { metric: "mem_used", default: MPDefault.AREA_STACKED, order: 0, color: Color.linux.metric.memory.used },
        ]);
        tabFactoryOsAgent.addSubtab("Memory", "memory-percent", "Memory %", { metric: "mem_percent", default: MPDefault.LINE });
        tabFactoryOsAgent.addSubtab("Memory", "paging-1", "Paging In/Out", [
          { metric: "pgs1", default: MPDefault.LINE },
          { metric: "pgs2", default: MPDefault.LINE },
        ]);
        tabFactoryOsAgent.addSubtab("Memory", "paging-2", "Paging %", { metric: "pgs4", default: MPDefault.LINE });
      }

      const ldomTabs = tabFactoryLdom.getTabs();
      const osAgentTabs = tabFactoryOsAgent.getTabs();
      ldomTabs.find(t => t.title === "CPU")?.subTabs?.push(...(osAgentTabs.find(t => t.title === "CPU")?.subTabs ?? []));
      ldomTabs.find(t => t.title === "Memory")?.subTabs?.push(...(osAgentTabs.find(t => t.title === "Memory")?.subTabs ?? []));

      tabs.push(...ldomTabs);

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
        ], { setAggregated: true });
        tabFactorySan.addTab("SAN IO", [
          { metric: "io_read", default: MPDefault.READ_LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
          { metric: "io_write", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items }
        ], { setAggregated: true });
        tabFactorySan.addTab("SAN Latency", [
          { metric: "resp_time", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items },
        ], { setAggregated: true });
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
        ], { setAggregated: true });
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
        ], { setAggregated: true });
      }

      const allTabs = [...tabs, ...tabFactorySan.getTabs(), ...tabFactoryNet.getTabs(), ...tabFactoryVnet.getTabs()];

      const itemPropertiesFS = await this.itemPropertiesRepository.findOne({
        where: { item_id: this.itemId + '_osagent', property_name: "FS_SOL" }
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

        const tabFactoryFs = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, "fs", itemIds);
        const fsOptions = {
          setAggregated: true,
          label: 'Mounted on',
          minInterval: 60,
          properties: [
            {
              label: "Filesystem",
              values: filesystem_label
            }
          ]
        };

        if (fsTable) {
          tabFactoryFs.addContentSubtab("FS", "fs-table", "Table", [fsTable.generateBox()]);
        }

        tabFactoryFs.addSubtab("FS", "fs-total", "Total", { metric: "fs_total", type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, fsOptions);
        tabFactoryFs.addSubtab("FS", "fs-used", "Used", { metric: "fs_used", type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, fsOptions);
        tabFactoryFs.addSubtab("FS", "fs-available", "Available", { metric: "fs_available", type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, fsOptions);
        tabFactoryFs.addSubtab("FS", "fs-usage", "FS Usage %", { metric: "fs_usage", type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, fsOptions);

        allTabs.push(...tabFactoryFs.getTabs());
      }

      // Multipath header
      const itemPropertiesMultiSol = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'PATHSOL' } });
      if (itemPropertiesMultiSol) {
        let SolarisMultiTable = new Table()
          .addHeader({ value: 'Disk name', trim: false })
          .addHeader({ value: 'Disk Alias', trim: false })
          .addHeader({ value: 'Path properties', trim: false })
          .addHeader({ value: 'Path info', trim: false });
        let MultipathLines: { [item_id: string]: { disk_name: string; disk_alias: string; path_properties: string; path_info: string; }; } = JSON.parse(itemPropertiesMultiSol.property_value);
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

      const ldomLogsTab = osAgentItem ? LogWrapper.generateAgentLogTab(this.itemId + '_osagent', 'solaris') : null;
      if (ldomLogsTab) {
        allTabs.push(ldomLogsTab);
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

      const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, "osagent", [this.itemId]);
      tabFactory.addSubtab("CPU", "cpu-os", "CPU OS", [
        { metric: "cpu_idle", default: MPDefault.AREA_STACKED, order: 0, color: Color.linux.metric.cpu.idle },
        { metric: "cpu_system", default: MPDefault.AREA_STACKED, order: 1, color: Color.linux.metric.cpu.sys },
        { metric: "cpu_user", default: MPDefault.AREA_STACKED, order: 2, color: Color.linux.metric.cpu.usr },
        { metric: "cpu_wait", default: MPDefault.AREA_STACKED, order: 3, color: Color.linux.metric.cpu.wait },
      ], { skipNull: true });
      tabFactory.addSubtab("CPU", "cpu-queue", "CPU Queue", [
        { metric: "virtual_p", default: MPDefault.LINE, order: 0, color: Color.linux.metric.cpu.virtual },
        { metric: "load", default: MPDefault.LINE, order: 1, color: Color.linux.metric.cpu.load },
        { metric: "blocked_p", default: MPDefault.LINE, order: 2, color: Color.linux.metric.cpu.blocked },
      ]);
      tabFactory.addSubtab("CPU", "cpu-queue-perc", "CPU Queue %", { metric: "load_avrg_perc", default: MPDefault.LINE, order: 1, color: Color.linux.metric.cpu.load });

      tabFactory.addSubtab("Memory", "memory-os", "Memory OS", [
        { metric: "mem_free", default: MPDefault.AREA_STACKED, order: 2, color: Color.linux.metric.memory.free },
        { metric: "mem_in_use_client", default: MPDefault.AREA_STACKED, order: 1, color: Color.linux.metric.memory.client },
        { metric: "mem_used", default: MPDefault.AREA_STACKED, order: 0, color: Color.linux.metric.memory.used },
      ]);
      tabFactory.addSubtab("Memory", "memory-percent", "Memory %", { metric: "mem_percent", default: MPDefault.LINE });
      tabFactory.addSubtab("Memory", "paging-1", "Paging In/Out", [
        { metric: "pgs1", default: MPDefault.LINE },
        { metric: "pgs2", default: MPDefault.LINE },
      ]);
      tabFactory.addSubtab("Memory", "paging-2", "Paging %", { metric: "pgs4", default: MPDefault.LINE });

      standaloneTabs.push(...tabFactory.getTabs());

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
        ], { setAggregated: true });
        tabFactorySan.addTab("SAN IO", [
          { metric: "io_read", default: MPDefault.READ_LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
          { metric: "io_write", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items }
        ], { setAggregated: true });
        tabFactorySan.addTab("SAN Latency", [
          { metric: "resp_time", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items },
        ], { setAggregated: true });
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

        const tabFactoryFs = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, "fs", itemIds);
        const fsOptions = {
          setAggregated: true,
          label: 'Mounted on',
          minInterval: 60,
          properties: [
            {
              label: "Filesystem",
              values: filesystem_label
            }
          ]
        };

        if (fsTable) {
          tabFactoryFs.addContentSubtab("FS", "fs-table", "Table", [fsTable.generateBox()]);
        }

        tabFactoryFs.addSubtab("FS", "fs-total", "Total", { metric: "fs_total", type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, fsOptions);
        tabFactoryFs.addSubtab("FS", "fs-used", "Used", { metric: "fs_used", type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, fsOptions);
        tabFactoryFs.addSubtab("FS", "fs-available", "Available", { metric: "fs_available", type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, fsOptions);
        tabFactoryFs.addSubtab("FS", "fs-usage", "FS Usage %", { metric: "fs_usage", type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, fsOptions);

        allTabs.push(...tabFactoryFs.getTabs());
      }

      // Multipath header
      const itemPropertiesMultiSol = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'PATHSOL' } });
      if (itemPropertiesMultiSol) {
        let SolarisMultiTable = new Table()
          .addHeader({ value: 'Disk name', trim: false })
          .addHeader({ value: 'Disk Alias', trim: false })
          .addHeader({ value: 'Path properties', trim: false })
          .addHeader({ value: 'Path info', trim: false });
        let MultipathLines: { [item_id: string]: { disk_name: string; disk_alias: string; path_properties: string; path_info: string; }; } = JSON.parse(itemPropertiesMultiSol.property_value);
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

      const standaloneLogsTab = LogWrapper.generateAgentLogTab(this.itemId, 'solaris');
      if (standaloneLogsTab) {
        allTabs.push(standaloneLogsTab);
      }

      return new Page(title, allTabs);
    }
  }

  export class OsagentPage extends StandalonePage { }

  export class ZonePage extends SPage {
    subsystem: string = 'zone';

    // Zone under LDOM has parent "Solaris_<ldom>_osagent", but menu reaches it via CDOM -> LDOM "Solaris_<ldom>" -> ZONE,
    // so collect all ancestors (also without the _osagent suffix) for the path lookup
    async getPath() {
      const item = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });
      const parentIds: string[] = [this.itemId];
      let queue: string[] = [this.itemId];
      while (queue.length > 0) {
        const relations = await this.itemRelationsRepository.find({ where: { child: In(queue) } });
        queue = [];
        for (const relation of relations) {
          for (const id of [relation.parent, relation.parent.replace(/_osagent$/, '')]) {
            if (!parentIds.includes(id)) {
              parentIds.push(id);
              queue.push(id);
            }
          }
        }
      }
      if (this.group_id) {
        parentIds.push(this.group_id);
      }

      const folder = new this.rootFolder(this.hwType, null, this.itemId);
      folder.setItemId(this.itemId);
      folder.setRequest(this.request);
      return await folder.getPath(parentIds, this.group_id, item?.subsystem);
    }

    async getPage() {
      let item = await this.objectItemsRepository.findOneBy({
        hw_type: this.hwType,
        subsystem: this.subsystem,
        item_id: this.itemId,
      });
      let title = 'ZONE ' + (item !== null ? item.label : this.itemId);

      // Zone under CDOM/LDOM (mapping) -- also tells us whether this zone has its own direct agent
      const agentMappingRepo = getDataSource().getRepository(AgentMapping);
      const mapping = await agentMappingRepo.findOne({
        where: { item_id: this.itemId }
      });

      const agentId = mapping?.agent_id;

      let zoneOsAgentItem = null;
      if (agentId) {
        zoneOsAgentItem = await this.objectItemsRepository.findOneBy({
          hw_type: this.hwType,
          subsystem: 'osagent_zone',
          item_id: agentId,
        });
      }

      const solarisType = await this.itemPropertiesRepository.findOne({
        where: { item_id: this.itemId, property_name: 'SOLARIS_TYPE' }
      });
      const isSolaris10 = solarisType?.property_value === 'Solaris10';

      const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, "zone", [this.itemId]);
      if (!isSolaris10) {
        tabFactory.addSubtab("CPU", "cpu", "CPU", { metric: "cpu_used_in_cores", default: MPDefault.LINE });
      }
      tabFactory.addSubtab("CPU", "cpu-percent", "CPU percent", { metric: "cpu_used_in_perc", default: MPDefault.LINE });
      if (isSolaris10) {
        tabFactory.addSubtab("Memory", "memory", "Memory %", { metric: "memory_used_in_perc", default: MPDefault.LINE });
      } else {
        tabFactory.addSubtab("Memory", "memory", "Memory", { metric: "used_memory", default: MPDefault.AREA_AGGR });
      }
      if (!isSolaris10) {
        tabFactory.addTab("Net", { metric: "net_used_in_perc", default: MPDefault.LINE });
      }

      const groupedTabs = tabFactory.getTabs();
      const cpuTab = groupedTabs.find(t => t.title === "CPU");
      const memoryTab = groupedTabs.find(t => t.title === "Memory");

      if (zoneOsAgentItem) {
        cpuTab?.subTabs?.push({
          title: 'CPU OS',
          tabId: 'cpu-os',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent_zone')
              .addItems([agentId])
              .addMetric('cpu_idle', CHART_TYPE.area, true, 0, Color.linux.metric.cpu.idle)
              .addMetric('cpu_system', CHART_TYPE.area, true, 1, Color.linux.metric.cpu.sys)
              .addMetric('cpu_user', CHART_TYPE.area, true, 2, Color.linux.metric.cpu.usr)
              .addMetric('cpu_wait', CHART_TYPE.area, true, 3, Color.linux.metric.cpu.wait)
              .setSkipNull(true)
              .generateGraph()
          ]
        }, {
          title: 'CPU Queue',
          tabId: 'cpu-queue',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent_zone')
              .addItems([agentId])
              .addMetric('virtual_p', CHART_TYPE.line, false, 0, Color.linux.metric.cpu.virtual)
              .addMetric('load', CHART_TYPE.line, false, 1, Color.linux.metric.cpu.load)
              .addMetric('blocked_p', CHART_TYPE.line, false, 2, Color.linux.metric.cpu.blocked)
              .setSkipNull(true)
              .generateGraph()
          ]
        }, {
          title: 'CPU Queue %',
          tabId: 'cpu-queue-perc',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent_zone')
              .addItems([agentId])
              .addMetric('load_avrg_perc', CHART_TYPE.line, false, 1, Color.linux.metric.cpu.load)
              .setSkipNull(true)
              .generateGraph()
          ]
        });

        memoryTab?.subTabs?.push({
          title: 'Paging In/Out',
          tabId: 'paging-1',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent_zone')
              .addItems([agentId])
              .addMetric('pgs1', CHART_TYPE.line)
              .addMetric('pgs2', CHART_TYPE.line)
              .setSkipNull(true)
              .generateGraph()
          ]
        }, {
          title: 'Paging %',
          tabId: 'paging-2',
          content: [
            new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, 'osagent_zone')
              .addItems([agentId])
              .addMetric('pgs4', CHART_TYPE.line)
              .setSkipNull(true)
              .generateGraph()
          ]
        });
      }

      const allTabs = tabFactory.getTabs();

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

        const tabFactoryFs = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, "fs", itemIds);
        const fsOptions = {
          setAggregated: true,
          label: 'Mounted on',
          minInterval: 60,
          properties: [
            {
              label: "Filesystem",
              values: filesystem_label
            }
          ]
        };

        if (fsTable) {
          tabFactoryFs.addContentSubtab("FS", "fs-table", "Table", [fsTable.generateBox()]);
        }

        tabFactoryFs.addSubtab("FS", "fs-total", "Total", { metric: "fs_total", type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, fsOptions);
        tabFactoryFs.addSubtab("FS", "fs-used", "Used", { metric: "fs_used", type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, fsOptions);
        tabFactoryFs.addSubtab("FS", "fs-available", "Available", { metric: "fs_available", type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, fsOptions);
        tabFactoryFs.addSubtab("FS", "fs-usage", "FS Usage %", { metric: "fs_usage", type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, fsOptions);

        allTabs.push(...tabFactoryFs.getTabs());
      }

      const zoneLogsTab = LogWrapper.generateAgentLogTab(agentId, 'solaris');
      if (zoneLogsTab) {
        allTabs.push(zoneLogsTab);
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
        .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' });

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

      const tabFactoryFs = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.SOLARIS, "fs", fsItemIds);
      const fsOptions = {
        setAggregated: true,
        label: "Mounted on",
        minInterval: 60,
        properties: commonProperties
      };

      tabFactoryFs.addTab("Total", { metric: "fs_total", type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, fsOptions);
      tabFactoryFs.addTab("Used", { metric: "fs_used", type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, fsOptions);
      tabFactoryFs.addTab("Available", { metric: "fs_available", type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, fsOptions);
      tabFactoryFs.addTab("Usage %", { metric: "fs_usage", type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, fsOptions);

      tabs.push(...tabFactoryFs.getTabs());

      this.page = new Page(title, tabs);
      return this.page;
    }
  }

}