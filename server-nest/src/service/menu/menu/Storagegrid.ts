import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE, UNIT_PREFIX } from "@xormon/common/constants/pageResponse.constants";
import { MenuFolder, MenuItem, MenuLink } from "@xormon/common/menuResponse.dto";
import { ChartType, FourGraphBox, Metric, MetricAggregate, Page, Tab } from '@xormon/common/pageResponse.dto';
import { getDataSource } from "@xormon/config/dataSource";
import { ItemRelation } from "@xormon/entity/itemRelation.entity";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { Color } from "@const/color.constants";
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { CapacityTable } from "./CapacityTable";
import * as Menu from './Menu';
import { StorDeviceFolder, StorRootFolder } from "./Stor";
import { CapacityTableBuilder } from "./CapacityTableBuilder";
import { AbstractPage } from "./AbstractMenu";

export class StoragegridFolder {
    hwType: string = HwTypeKey.STORAGEGRID;
    children?: Array<MenuItem>;
    itemId: string;

    objectItemsRepository = getDataSource().getRepository(ObjectItem);
    itemRelationsRepository = getDataSource().getRepository(ItemRelation);

    constructor(itemId?: string) {
        if (itemId !== null) {
          this.itemId = itemId.toString();
        }
    }
}

export class StoragegridSiteFolder extends StoragegridFolder {
    async getChildren() {
      let menuItems = [];

      menuItems.push(new MenuLink('CPU', this.hwType + '/cpu?item_id=' + this.itemId, 'cpu'))
      menuItems.push(new MenuLink('Capacity', this.hwType + '/capacity-graph?item_id=' + this.itemId, 'capacity-graph'))
      menuItems.push(new MenuLink('Memory', this.hwType + '/memory?item_id=' + this.itemId, 'memory'))
      menuItems.push(new MenuLink('Network', this.hwType + '/network?item_id=' + this.itemId, 'network'))
      menuItems.push(new MenuLink('S3', this.hwType + '/s3?item_id=' + this.itemId, 's3'))
      menuItems.push(new MenuLink('Swift', this.hwType + '/swift?item_id=' + this.itemId, 'swift'))
      menuItems.push(new MenuLink('ILM', this.hwType + '/ilm?item_id=' + this.itemId, 'ilm'))
      menuItems.push(new MenuLink('Load balancer', this.hwType + '/load-balancer?item_id=' + this.itemId, 'load-balancer'))


      let sites = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          parents: {
            parent: this.itemId
          },
          subsystem: 'site',
        },
        relations: {
          parents: true
        }
      });

      sites.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

      for (let site of sites) {
        let path = this.hwType + '/site-item?ids=' + site.item_id;
        menuItems.push(new MenuFolder(site.label, path, this.hwType, 'site-item', site.item_id));
      }
      this.children = menuItems;

      return menuItems;
    }

    async getPath() {

    }
  }

  export class StoragegridSiteitemFolder extends StoragegridFolder {
    async getChildren() {
      let menuItems = [];

      menuItems.push(new MenuLink('Totals', this.hwType + '/site?item_id=' + this.itemId, 'site'))
      //menuItems.push(new MenuLink('Capacity', this.hwType + '/site-capacity?item_id=' + this.itemId, 'site-capacity'))
      //menuItems.push(new MenuLink('Configuration', this.hwType + '/site-configuration?item_id=' + this.itemId, 'site-configuration'))

      const subsystems = ['Node', 'Drive', 'Port']

      for (let subsystem of subsystems) {
        let path = this.hwType + '/' + subsystem + '?ids=' + this.itemId;
        menuItems.push(new MenuFolder(subsystem, path, this.hwType, subsystem.toLowerCase(), this.itemId));
      }
      this.children = menuItems;

      return menuItems;
    }
  }

  export class StoragegridDriveFolder extends StoragegridFolder {
    async getChildren() {
      let menuItems = [];

      menuItems.push(new MenuLink('IO', this.hwType + '/drive-io?item_id=' + this.itemId, 'drive-io'))
      menuItems.push(new MenuLink('Data', this.hwType + '/drive-data?item_id=' + this.itemId, 'drive-data'))
      menuItems.push(new MenuLink('Latency', this.hwType + '/drive-latency?item_id=' + this.itemId, 'drive-latency'))

      let path = this.hwType + '/drive-items?ids=' + this.itemId;
      menuItems.push(new MenuFolder('Items', path, this.hwType, 'drive', this.itemId));

      this.children = menuItems;

      return menuItems;
    }
  }

  export class StoragegridNodeFolder extends StoragegridFolder {
    async getChildren() {
      let menuItems = [];

      menuItems.push(new MenuLink('CPU', this.hwType + '/node-cpu?item_id=' + this.itemId, 'node-cpu'))
      menuItems.push(new MenuLink('Capacity', this.hwType + '/node-capacity-graph?item_id=' + this.itemId, 'node-capacity-graph'))
      menuItems.push(new MenuLink('Memory', this.hwType + '/node-memory?item_id=' + this.itemId, 'node-memory'))
      menuItems.push(new MenuLink('Network', this.hwType + '/node-network?item_id=' + this.itemId, 'node-network'))
      menuItems.push(new MenuLink('S3', this.hwType + '/node-s3?item_id=' + this.itemId, 's3'))
      menuItems.push(new MenuLink('Swift', this.hwType + '/node-swift?item_id=' + this.itemId, 'node-swift'))
      menuItems.push(new MenuLink('ILM', this.hwType + '/node-ilm?item_id=' + this.itemId, 'node-ilm'))
      menuItems.push(new MenuLink('Load balancer', this.hwType + '/node-load-balancer?item_id=' + this.itemId, 'node-load-balancer'))



      let path = this.hwType + '/node-items?ids=' + this.itemId;
      menuItems.push(new MenuFolder('Items', path, this.hwType, 'node', this.itemId));

      this.children = menuItems;

      return menuItems;
    }
  }

  export class StoragegridPortFolder extends StoragegridFolder {
    async getChildren() {
      let menuItems = [];

      menuItems.push(new MenuLink('Data', this.hwType + '/port-data?item_id=' + this.itemId, 'port-data'))
      menuItems.push(new MenuLink('Error', this.hwType + '/port-error?item_id=' + this.itemId, 'port-error'))
      menuItems.push(new MenuLink('Drop', this.hwType + '/port-drop?item_id=' + this.itemId, 'port-drop'))



      let path = this.hwType + '/port-items?ids=' + this.itemId;
      menuItems.push(new MenuFolder('Items', path, this.hwType, 'port', this.itemId));

      this.children = menuItems;

      return menuItems;
    }
  }

  export class StoragegridSubsystemItemsFolder extends StoragegridFolder {
    subsystem:string;

    constructor(itemId: string, subsystem: string) {
        super(itemId);
        this.subsystem = subsystem;
    }

    async getChildren() {
        let menuItems = [];

        const items = await this.objectItemsRepository.find({
          relations: {
            parents: true
          },
          where: {
            parents: {
              parent: this.itemId.toString()
            },
            subsystem: this.subsystem
          }
        })

        for (let item of items) {
          menuItems.push(new MenuLink(item.label, this.hwType + '/' + this.subsystem + '?item_id=' + item.item_id, item.subsystem))
        }

        this.children = menuItems;

        return menuItems;
      }
  }

  export class StoragegridPortitemsFolder extends StoragegridSubsystemItemsFolder {
    constructor(itemId:string) {
        super(itemId, 'port')
    }
  }

  export class StoragegridDriveitemsFolder extends StoragegridSubsystemItemsFolder {
    constructor(itemId:string) {
        super(itemId, 'drive')
    }
  }

  export class StoragegridNodeitemsFolder extends StoragegridSubsystemItemsFolder {
    constructor(itemId:string) {
        super(itemId, 'node')
    }
  }


  export class StoragegridPage extends AbstractPage {
    hwType: string = HwTypeKey.STORAGEGRID;
    page: Page;

    objectItemsRepository = getDataSource().getRepository(ObjectItem);
    itemRelationsRepository = getDataSource().getRepository(ItemRelation);

    constructor(itemId?: string, request?: any, group_id?: string) {
      super(itemId || '', request, group_id);
    }

    async getPath() {
      let root = new StorRootFolder(this.hwType);
      let menuItems = await root.getChildren();

      for (const menuItem of menuItems) {
        if (menuItem.subsystem === 'device') {
          const deviceFolder = new StorDeviceFolder(this.hwType, 'device', menuItem.itemId);
          menuItem.children = await deviceFolder.getChildren();
        }
      }

      return menuItems;
    }
  }

  export class StoragegridSiteTotalPage extends StoragegridPage {
    itemId: string;

    constructor(itemId: string) {
      super();
      this.itemId = itemId;
    }

    async getPath() {
      let menuItems = await super.getPath();

      for (const menuItem of menuItems) {
        if (menuItem.subsystem === 'device' && menuItem.itemId === this.itemId) {
          for (const deviceItem of menuItem.children) {
            if (deviceItem.subsystem === 'site') {
              const site = new StoragegridSiteFolder(this.itemId);
              deviceItem.children = await site.getChildren();
            }
          }
        }
      }

      return menuItems;
    }
  }

  export abstract class StoragegridSingleItemPage extends StoragegridPage {
    subsystem: string;
    itemId: string;

    constructor(itemId: string) {
      super();
      this.itemId = itemId;
    }

    async getPath(subsystem?: string, items?: boolean) {
      let root = new StorRootFolder(this.hwType);
      let menuItems = await root.getChildren();

      const item = await this.objectItemsRepository.findOne({
        where: {
          item_id: this.itemId
        },
        relations: {
          parents: {
            _parent: true
          }
        }
      })

      const device = item.parents.find(parent => parent._parent.subsystem === 'device');
      const siteId = item.subsystem === 'site' ? this.itemId : item.parents.find(parent => parent._parent.subsystem === 'site')._parent.item_id;

      for (const menuItem of menuItems) {
        if (device) {
          if (menuItem.subsystem === 'device' && menuItem.itemId === device._parent.item_id) {
            const deviceFolder = new StorDeviceFolder(this.hwType, 'device', device._parent.item_id);
            menuItem.children = await deviceFolder.getChildren();
            for (const deviceItem of menuItem.children) {
              if (deviceItem.subsystem === 'site') {
                const siteFolder = new StoragegridSiteFolder(device._parent.item_id);
                deviceItem.children = await siteFolder.getChildren();
                for (const siteItem of deviceItem.children) {
                  if (siteItem.subsystem === 'site-item' && siteItem.itemId === siteId) {
                    const siteItemFolder = new StoragegridSiteitemFolder(siteId);
                    siteItem.children = await siteItemFolder.getChildren();
                    if (subsystem) {
                       for (const subsystemItem of siteItem.children) {
                          if (subsystemItem.subsystem === subsystem) {
                            const subsystemLabel = subsystem.charAt(0).toUpperCase() + subsystem.slice(1);
                            const subsystemFolder = new (<any>Menu)['Storagegrid' + subsystemLabel + 'Folder'](siteId);
                            subsystemItem.children = await subsystemFolder.getChildren();
                            if (items) {
                              for (const subsytemChild of subsystemItem.children) {
                                if (subsytemChild.title === 'Items') {
                                  const itemsFolder =  new (<any>Menu)['Storagegrid' + subsystemLabel + 'itemsFolder'](siteId);
                                  subsytemChild.children = await itemsFolder.getChildren();
                                  break;
                                }
                              }
                            }
                            break;
                          }
                       }
                    } else {
                      break;
                    }
                  }
                }
              }
            }
          }
        }
      }

      return menuItems;
    }
  }

  export abstract class StoragegridSiteItemPage extends StoragegridSingleItemPage {
    subsystem: string;

    constructor(itemId: string, subsystem: string) {
      super(itemId);
      this.subsystem = subsystem;
    }

    async getPath(subsystem?:string, items?:boolean) {
      //console.log(this.subsystem);
      return await super.getPath(this.subsystem ? this.subsystem : subsystem, items);
    }
  }


  export class StoragegridSitePage extends StoragegridSingleItemPage {

    constructor(itemId: string) {
      super(itemId);
    }

    async getPage() {

      const site = await this.objectItemsRepository.findOneBy({item_id: this.itemId});

      let title = site.label;

      let tabs: Tab[] = [];

      tabs.push({
        title: 'Capacity',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new StoragegridMetrics.Metric('site', 'capacity_used')
                .getGraph(CHART_TYPE.area, true, 0, Color.metric.data.capacity.used, METRIC_AGGREGATE.sum),
              new StoragegridMetrics.Metric('site', 'capacity_free')
                .getGraph(CHART_TYPE.area, true, 1, Color.metric.data.capacity.free, METRIC_AGGREGATE.sum),
              new StoragegridMetrics.Metric('site', 'capacity_total')
                .getGraph(CHART_TYPE.line, false, 2, Color.metric.data.capacity.total, METRIC_AGGREGATE.sum),
            ],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Metadata Capacity',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new StoragegridMetrics.Metric('site', 'metadata_capacity_used')
                .getGraph(CHART_TYPE.area, true, 0, Color.metric.data.capacity.used, METRIC_AGGREGATE.sum),
              new StoragegridMetrics.Metric('site', 'metadata_capacity_free')
                .getGraph(CHART_TYPE.area, true, 1, Color.metric.data.capacity.free, METRIC_AGGREGATE.sum),
              new StoragegridMetrics.Metric('site', 'metadata_capacity_total')
                .getGraph(CHART_TYPE.line, false, 2, Color.metric.data.capacity.total, METRIC_AGGREGATE.sum),
            ],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'CPU %',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'cpu_busy').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Memory %',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'memory_used_percent').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'LAN In',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'network_rx').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'LAN Out',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'network_tx').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'S3 Ingest',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 's3_ingested').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'S3 Retrieve',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 's3_retrieved').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'S3 Successful',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 's3_ops_successful').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'S3 Failed',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 's3_ops_failed').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'S3 Unauthorized',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 's3_ops_unauthorized').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Swift Ingest',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'swift_ingested').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Swift Retrieve',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'swift_retrieved').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Swift Successful',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'swift_ops_successful').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Swift Failed',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'swift_ops_failed').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Swift Unauthorized',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'swift_ops_unauthorized').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'ILM Queue All',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'ilm_queue_all').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'ILM Queue Client',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'ilm_queue_client').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'ILM Queue Background',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'ilm_queue_background').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'ILM Eval Rate',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'ilm_queue_eval_rate').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'ILM Scan Rate',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'ilm_scan_rate').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'LB In',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'lb_rx').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'LB Out',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'lb_tx').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'LB request rate',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'lb_request_rate').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'LB error rate',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'lb_error_rate').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [site.item_id],
          } as FourGraphBox,
        ],
      });

      this.page = new Page(title, tabs);
      return this.page;
    }
  }

  export class StoragegridNodecpuPage extends StoragegridSiteItemPage {

    constructor(itemId: string) {
      super(itemId, 'node');
    }

    async getPage() {

      const nodeIds = (await this.objectItemsRepository.find({
        where: {
          parents: {
            parent: this.itemId
          },
          subsystem: 'node',
        }, relations: {
          parents: true
        }
      })).map(node => node.item_id)

      let title = 'Node Cpu';

      let tabs: Tab[] = [];

      tabs.push({
        title: 'CPU %',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'cpu_busy').getGraph(CHART_TYPE.line, false)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      this.page = new Page(title, tabs);
      return this.page;
    }
  }

  export class StoragegridNodecapacitygraphPage extends StoragegridSiteItemPage {

    constructor(itemId: string) {
      super(itemId, 'node');
    }

    async getPage() {

      const nodeIds = (await this.objectItemsRepository.find({
        where: {
          parents: {
            parent: this.itemId
          },
          subsystem: 'node',
        }, relations: {
          parents: true
        }
      })).map(node => node.item_id)

      let title = 'Node Capacity';

      let tabs: Tab[] = [];

      tabs.push({
        title: 'Capacity',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new StoragegridMetrics.Metric('node', 'capacity_used')
                .getGraph(CHART_TYPE.area, true, 0, Color.metric.data.capacity.used, METRIC_AGGREGATE.sum),
              new StoragegridMetrics.Metric('node', 'capacity_free')
                .getGraph(CHART_TYPE.area, true, 1, Color.metric.data.capacity.free, METRIC_AGGREGATE.sum),
            ],
            uuids: nodeIds,
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Used',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'capacity_used').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Metadata Capacity',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new StoragegridMetrics.Metric('node', 'metadata_capacity_used')
                .getGraph(CHART_TYPE.area, true, 0, Color.metric.data.capacity.used, METRIC_AGGREGATE.sum),
              new StoragegridMetrics.Metric('node', 'metadata_capacity_free')
                .getGraph(CHART_TYPE.area, true, 1, Color.metric.data.capacity.free, METRIC_AGGREGATE.sum),
            ],
            uuids: nodeIds,
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Metadata Used',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'metadata_capacity_used').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Data Used',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'user_data_used').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      this.page = new Page(title, tabs);
      return this.page;
    }
  }

  export class StoragegridNodememoryPage extends StoragegridSiteItemPage {

    constructor(itemId: string) {
      super(itemId, 'node');
    }

    async getPage() {

      const nodeIds = (await this.objectItemsRepository.find({
        where: {
          parents: {
            parent: this.itemId
          },
          subsystem: 'node',
        }, relations: {
          parents: true
        }
      })).map(node => node.item_id)

      let title = 'Node Memory';

      let tabs: Tab[] = [];

      tabs.push({
        title: 'Memory %',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'memory_used_percent').getGraph(CHART_TYPE.line, false)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });


      this.page = new Page(title, tabs);
      return this.page;
    }
  }

  export class StoragegridNodenetworkPage extends StoragegridSiteItemPage {

    constructor(itemId: string) {
      super(itemId, 'node');
    }

    async getPage() {

      const nodeIds = (await this.objectItemsRepository.find({
        where: {
          parents: {
            parent: this.itemId
          },
          subsystem: 'node',
        }, relations: {
          parents: true
        }
      })).map(node => node.item_id)

      let title = 'Node Network';

      let tabs: Tab[] = [];

      tabs.push({
        title: 'Total',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'network_rate').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'In',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'network_rx').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Out',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'network_tx').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Error',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'error_rate').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Error Out',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'read_error').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Error In',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'write_error').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      this.page = new Page(title, tabs);
      return this.page;
    }
  }

  export class StoragegridNodes3Page extends StoragegridSiteItemPage {

    constructor(itemId: string) {
      super(itemId, 'node');
    }

    async getPage() {

      const nodeIds = (await this.objectItemsRepository.find({
        where: {
          parents: {
            parent: this.itemId
          },
          subsystem: 'node',
        }, relations: {
          parents: true
        }
      })).map(node => node.item_id)

      let title = 'Node S3';

      let tabs: Tab[] = [];

      tabs.push({
        title: 'Total',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 's3_total').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Ingest',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 's3_ingested').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Retrieve',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 's3_retrieved').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Successful',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 's3_ops_successful').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Failed',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 's3_ops_failed').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Unauthorized',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 's3_ops_unauthorized').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });


      this.page = new Page(title, tabs);
      return this.page;
    }
  }


  export class StoragegridNodeswiftPage extends StoragegridSiteItemPage {

    constructor(itemId: string) {
      super(itemId, 'node');
    }

    async getPage() {

      const nodeIds = (await this.objectItemsRepository.find({
        where: {
          parents: {
            parent: this.itemId
          },
          subsystem: 'node',
        }, relations: {
          parents: true
        }
      })).map(node => node.item_id)

      let title = 'Node Swift';

      let tabs: Tab[] = [];

      tabs.push({
        title: 'Total',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'swift_total').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Ingest',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'swift_ingested').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Retrieve',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'swift_retrieved').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Successful',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'swift_ops_successful').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Failed',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'swift_ops_failed').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Unauthorized',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'swift_ops_unauthorized').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });


      this.page = new Page(title, tabs);
      return this.page;
    }
  }

  export class StoragegridNodeilmPage extends StoragegridSiteItemPage {

    constructor(itemId: string) {
      super(itemId, 'node');
    }

    async getPage() {

      const nodeIds = (await this.objectItemsRepository.find({
        where: {
          parents: {
            parent: this.itemId
          },
          subsystem: 'node',
        }, relations: {
          parents: true
        }
      })).map(node => node.item_id)


      let title = 'Node Ilm';

      let tabs: Tab[] = [];

      tabs.push({
        title: 'Queue All',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'ilm_queue_all').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Queue Client',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'ilm_queue_client').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Queue Background',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'ilm_queue_background').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Eval Rate',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'ilm_queue_eval_rate').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Scan Rate',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'ilm_scan_rate').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });


      this.page = new Page(title, tabs);
      return this.page;
    }
  }

  export class StoragegridNodeloadbalancerPage extends StoragegridSiteItemPage {

    constructor(itemId: string) {
      super(itemId, 'node');
    }

    async getPage() {

      const nodeIds = (await this.objectItemsRepository.find({
        where: {
          parents: {
            parent: this.itemId
          },
          subsystem: 'node',
        }, relations: {
          parents: true
        }
      })).map(node => node.item_id)


      let title = 'Node Load balancer';

      let tabs: Tab[] = [];

      tabs.push({
        title: 'Total',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'lb_total').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'In',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'lb_rx').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Out',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'lb_tx').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Request Rate',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'lb_request_rate').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Error Rate',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'lb_error_rate').getGraph(CHART_TYPE.area, true)],
            uuids: nodeIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });


      this.page = new Page(title, tabs);
      return this.page;
    }
  }

  export class StoragegridNodePage extends StoragegridSiteItemPage {

    constructor(itemId: string) {
      super(itemId, 'node');
    }

    async getPage() {

      const node = await this.objectItemsRepository.findOneBy({item_id: this.itemId})

      let title = node.label;

      let tabs: Tab[] = [];

      tabs.push({
        title: 'Capacity',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new StoragegridMetrics.Metric('node', 'capacity_used')
                .getGraph(CHART_TYPE.area, true, 0, Color.metric.data.capacity.used),
              new StoragegridMetrics.Metric('node', 'capacity_free')
                .getGraph(CHART_TYPE.area, true, 1, Color.metric.data.capacity.free),
              new StoragegridMetrics.Metric('node', 'capacity_total')
                .getGraph(CHART_TYPE.line, false, 2, Color.metric.data.capacity.total),
            ],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Metadata Capacity',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new StoragegridMetrics.Metric('node', 'metadata_capacity_used')
                .getGraph(CHART_TYPE.area, true, 0, Color.metric.data.capacity.used),
              new StoragegridMetrics.Metric('node', 'metadata_capacity_free')
                .getGraph(CHART_TYPE.area, true, 1, Color.metric.data.capacity.free),
              new StoragegridMetrics.Metric('node', 'metadata_capacity_total')
                .getGraph(CHART_TYPE.line, false, 2, Color.metric.data.capacity.total),
            ],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'CPU %',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'cpu_busy').getGraph(CHART_TYPE.line, false)],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'CPU Detail',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new StoragegridMetrics.Metric('node', 'cpu_system')
                .getGraph(CHART_TYPE.area, true, 0, Color.linux.metric.cpu.sys),
              new StoragegridMetrics.Metric('node', 'cpu_user')
                .getGraph(CHART_TYPE.area, true, 1, Color.linux.metric.cpu.usr),
              new StoragegridMetrics.Metric('node', 'cpu_wait')
                .getGraph(CHART_TYPE.area, true, 2, Color.linux.metric.cpu.wait),
              new StoragegridMetrics.Metric('node', 'cpu_steal')
                .getGraph(CHART_TYPE.area, true, 3, Color.linux.metric.cpu.steal),
              new StoragegridMetrics.Metric('node', 'cpu_softirq')
                .getGraph(CHART_TYPE.area, true, 4, Color.linux.metric.cpu.softirq),
              new StoragegridMetrics.Metric('node', 'cpu_nice')
                .getGraph(CHART_TYPE.area, true, 5, Color.linux.metric.cpu.nice),
            ],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Memory %',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'memory_used_percent').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [node.item_id],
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
              new StoragegridMetrics.Metric('node', 'memory_used')
                .getGraph(CHART_TYPE.area, true, 0, Color.metric.memory.used),
              new StoragegridMetrics.Metric('node', 'memory_free')
                .getGraph(CHART_TYPE.area, true, 1, Color.metric.memory.free),
            ],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'LAN In',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'network_rx').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'LAN Out',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'network_tx').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'LAN In err',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'read_error').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'LAN Out err',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'write_error').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'S3 Ingest',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 's3_ingested').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'S3 Retrieve',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 's3_retrieved').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'S3 Successful',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 's3_ops_successful').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'S3 Failed',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 's3_ops_failed').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'S3 Unauthorized',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 's3_ops_unauthorized').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Swift Ingest',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'swift_ingested').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Swift Retrieve',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'swift_retrieved').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Swift Successful',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'swift_ops_successful').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Swift Failed',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'swift_ops_failed').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Swift Unauthorized',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'swift_ops_unauthorized').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'ILM queue all',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'ilm_queue_all').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'ILM queue client',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'ilm_queue_client').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'ILM queue background',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'ilm_queue_background').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'ILM eval rate',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'ilm_queue_eval_rate').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'ILM scan rate',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'ilm_scan_rate').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'LB In',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'lb_rx').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'LB Out',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'lb_tx').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'LB request rate',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'lb_request_rate').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'LB error rate',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('node', 'lb_error_rate').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [node.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });


      this.page = new Page(title, tabs);
      return this.page;
    }

    async getPath() {
      return await super.getPath('node', true)
    }
  }

  export class StoragegridDriveioPage extends StoragegridSiteItemPage {

    constructor(itemId: string) {
      super(itemId, 'drive');
    }

    async getPage() {

      const driveIds = (await this.objectItemsRepository.find({
        where: {
          parents: {
            parent: this.itemId
          },
          subsystem: 'drive',
        }, relations: {
          parents: true
        }
      })).map(drive => drive.item_id)

      let title = 'Drive Io';

      let tabs: Tab[] = [];

      tabs.push({
        title: 'Total',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('drive', 'io_rate').getGraph(CHART_TYPE.area, true)],
            uuids: driveIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Read',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('drive', 'read_io').getGraph(CHART_TYPE.area, true)],
            uuids: driveIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Write',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('drive', 'write_io').getGraph(CHART_TYPE.area, true)],
            uuids: driveIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      this.page = new Page(title, tabs);
      return this.page;
    }
  }

  export class StoragegridDrivedataPage extends StoragegridSiteItemPage {

    constructor(itemId: string) {
      super(itemId, 'drive');
    }

    async getPage() {

      const driveIds = (await this.objectItemsRepository.find({
        where: {
          parents: {
            parent: this.itemId
          },
          subsystem: 'drive',
        }, relations: {
          parents: true
        }
      })).map(drive => drive.item_id)

      let title = 'Drive Data';

      let tabs: Tab[] = [];

      tabs.push({
        title: 'Total',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('drive', 'data_rate').getGraph(CHART_TYPE.area, true)],
            uuids: driveIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Read',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('drive', 'read').getGraph(CHART_TYPE.area, true)],
            uuids: driveIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Write',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('drive', 'write').getGraph(CHART_TYPE.area, true)],
            uuids: driveIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      this.page = new Page(title, tabs);
      return this.page;
    }
  }

  export class StoragegridDrivelatencyPage extends StoragegridSiteItemPage {

    constructor(itemId: string) {
      super(itemId, 'drive');
    }

    async getPage() {

      const driveIds = (await this.objectItemsRepository.find({
        where: {
          parents: {
            parent: this.itemId
          },
          subsystem: 'drive',
        }, relations: {
          parents: true
        }
      })).map(drive => drive.item_id)

      let title = 'Drive Latency';

      let tabs: Tab[] = [];

      tabs.push({
        title: 'Read',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('drive', 'resp_t_r').getGraph(CHART_TYPE.line, false)],
            uuids: driveIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Write',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('drive', 'resp_t_w').getGraph(CHART_TYPE.line, false)],
            uuids: driveIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      this.page = new Page(title, tabs);
      return this.page;
    }
  }

  export class StoragegridPortdataPage extends StoragegridSiteItemPage {

    constructor(itemId: string) {
      super(itemId, 'port');
    }

    async getPage() {

      const portIds = (await this.objectItemsRepository.find({
        where: {
          parents: {
            parent: this.itemId
          },
          subsystem: 'port',
        }, relations: {
          parents: true
        }
      })).map(port => port.item_id)

      let title = 'Port Data';

      let tabs: Tab[] = [];

      tabs.push({
        title: 'Total',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('port', 'data_rate').getGraph(CHART_TYPE.area, true)],
            uuids: portIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Read',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('port', 'read').getGraph(CHART_TYPE.area, true)],
            uuids: portIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Write',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('port', 'write').getGraph(CHART_TYPE.area, true)],
            uuids: portIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      this.page = new Page(title, tabs);
      return this.page;
    }
  }

  export class StoragegridPorterrorPage extends StoragegridSiteItemPage {

    constructor(itemId: string) {
      super(itemId, 'port');
    }

    async getPage() {

      const portIds = (await this.objectItemsRepository.find({
        where: {
          parents: {
            parent: this.itemId
          },
          subsystem: 'port',
        }, relations: {
          parents: true
        }
      })).map(port => port.item_id)

      let title = 'Port Error';

      let tabs: Tab[] = [];

      tabs.push({
        title: 'Total',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('port', 'error_rate').getGraph(CHART_TYPE.area, true)],
            uuids: portIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Read',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('port', 'read_error').getGraph(CHART_TYPE.area, true)],
            uuids: portIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Write',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('port', 'write_error').getGraph(CHART_TYPE.area, true)],
            uuids: portIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      this.page = new Page(title, tabs);
      return this.page;
    }
  }

  export class StoragegridPortdropPage extends StoragegridSiteItemPage {

    constructor(itemId: string) {
      super(itemId, 'port');
    }

    async getPage() {

      const portIds = (await this.objectItemsRepository.find({
        where: {
          parents: {
            parent: this.itemId
          },
          subsystem: 'port',
        }, relations: {
          parents: true
        }
      })).map(port => port.item_id)

      let title = 'Port Drop';

      let tabs: Tab[] = [];

      tabs.push({
        title: 'Total',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('port', 'drop_rate').getGraph(CHART_TYPE.area, true)],
            uuids: portIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Read',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('port', 'read_drop').getGraph(CHART_TYPE.area, true)],
            uuids: portIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Write',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('port', 'write_drop').getGraph(CHART_TYPE.area, true)],
            uuids: portIds,
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      this.page = new Page(title, tabs);
      return this.page;
    }
  }

  export class StoragegridDrivePage extends StoragegridSiteItemPage {

    constructor(itemId: string) {
      super(itemId, 'drive');
    }

    async getPage() {

      const drive = await this.objectItemsRepository.findOneBy({item_id: this.itemId})

      let title = drive.label;

      let tabs: Tab[] = [];

      tabs.push({
        title: 'IO Read',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('drive', 'read_io').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [drive.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'IO Write',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('drive', 'write_io').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [drive.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Read',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('drive', 'read').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [drive.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Write',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('drive', 'write').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [drive.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Latency Read',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('drive', 'resp_t_r').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [drive.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Latency Write',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('drive', 'resp_t_w').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [drive.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });


      this.page = new Page(title, tabs);
      return this.page;
    }

    async getPath() {
      return await super.getPath('drive', true)
    }
  }


  export class StoragegridPortPage extends StoragegridSiteItemPage {

    constructor(itemId: string) {
      super(itemId, 'port');
    }

    async getPage() {

      const port = await this.objectItemsRepository.findOneBy({item_id: this.itemId})

      let title = port.label;

      let tabs: Tab[] = [];

      tabs.push({
        title: 'Read',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('port', 'read').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [port.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Write',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('port', 'write').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [port.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Read error',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('port', 'read_error').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [port.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Write error',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('port', 'write_error').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [port.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Read drop',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('port', 'read_drop').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [port.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Write drop',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('port', 'write_drop').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
            uuids: [port.item_id],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      this.page = new Page(title, tabs);
      return this.page;
    }

    async getPath() {
      return await super.getPath('port', true)
    }
  }


  export class StoragegridCpuPage extends StoragegridSiteTotalPage {
    title: string = 'CPU';

    constructor(itemId: string) {
      super(itemId);
    }

    async getPage() {
      let title = this.title;

      let tabs: Tab[] = [];

      const sites = await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: this.itemId.toString()
          },
          subsystem: 'site'
        }
      })

      tabs.push({
        title: 'CPU %',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'cpu_busy').getGraph(CHART_TYPE.line, false)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      this.page = new Page(title, tabs);
      return this.page;
    }
  }

  export class StoragegridCapacitygraphPage extends StoragegridSiteTotalPage {
    title: string = 'Capacity';

    async getPage() {
      let title = this.title;

      let tabs: Tab[] = [];

      const sites = await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: this.itemId.toString()
          },
          subsystem: 'site'
        }
      })

      tabs.push({
        title: 'Capacity',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new StoragegridMetrics.Metric('site', 'capacity_used')
                .getGraph(CHART_TYPE.area, true, 0, Color.metric.data.capacity.used, METRIC_AGGREGATE.sum),
              new StoragegridMetrics.Metric('site', 'capacity_free')
                .getGraph(CHART_TYPE.area, true, 1, Color.metric.data.capacity.free, METRIC_AGGREGATE.sum),
            ],
            uuids: sites.map(item => item.item_id),
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Used',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'capacity_used').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Metadata Capacity',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new StoragegridMetrics.Metric('site', 'metadata_capacity_used')
                .getGraph(CHART_TYPE.area, true, 0, Color.metric.data.capacity.used, METRIC_AGGREGATE.sum),
              new StoragegridMetrics.Metric('site', 'metadata_capacity_free')
                .getGraph(CHART_TYPE.area, true, 1, Color.metric.data.capacity.free, METRIC_AGGREGATE.sum),
            ],
            uuids: sites.map(item => item.item_id),
            aggregated: false,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Metadata Used',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'metadata_capacity_used').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Data Used',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'user_data_used').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      this.page = new Page(title, tabs);
      return this.page;
    }
  }

  export class StoragegridMemoryPage extends StoragegridSiteTotalPage {
    title: string = 'Memory';

    async getPage() {
      let title = this.title;

      let tabs: Tab[] = [];

      const sites = await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: this.itemId.toString()
          },
          subsystem: 'site'
        }
      })

      tabs.push({
        title: 'Memory %',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'memory_used_percent').getGraph(CHART_TYPE.line, false)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      this.page = new Page(title, tabs);
      return this.page;
    }

  }

  export class StoragegridNetworkPage extends StoragegridSiteTotalPage {
    title: string = 'Network';


    // constructor(itemId: string) {
    //   super();
    //   this.itemId = itemId;
    // }

    // constructor(itemId: string) {
    //   super();
    //   this.itemId = itemId;
    // }

    async getPage() {
      let title = this.title;

      let tabs: Tab[] = [];

      const sites = await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: this.itemId.toString()
          },
          subsystem: 'site'
        }
      })

      tabs.push({
        title: 'Total',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'network_rate').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'In',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'network_rx').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Out',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'network_tx').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      this.page = new Page(title, tabs);
      return this.page;
    }

  }

  export class StoragegridS3Page extends StoragegridSiteTotalPage {
    title: string = 'S3';

    async getPage() {
      let title = this.title;

      let tabs: Tab[] = [];

      const sites = await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: this.itemId.toString()
          },
          subsystem: 'site'
        }
      })

      tabs.push({
        title: 'Total',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 's3_total').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Ingest',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 's3_ingested').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Retrieve',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 's3_retrieved').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Successful',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 's3_ops_successful').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Failed',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 's3_ops_failed').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Unauthorized',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 's3_ops_unauthorized').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      this.page = new Page(title, tabs);
      return this.page;
    }

  }

  export class StoragegridSwiftPage extends StoragegridSiteTotalPage {
    title: string = 'Swift';

    async getPage() {
      let title = this.title;

      let tabs: Tab[] = [];

      const sites = await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: this.itemId.toString()
          },
          subsystem: 'site'
        }
      })

      tabs.push({
        title: 'Total',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'swift_total').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Ingest',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'swift_ingested').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Retrieve',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'swift_retrieved').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Successful',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'swift_ops_successful').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Failed',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'swift_ops_failed').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Unauthorized',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'swift_ops_unauthorized').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      this.page = new Page(title, tabs);
      return this.page;
    }

  }

  export class StoragegridIlmPage extends StoragegridSiteTotalPage {
    title: string = 'ILM';

    async getPage() {
      let title = this.title;

      let tabs: Tab[] = [];

      const sites = await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: this.itemId.toString()
          },
          subsystem: 'site'
        }
      })

      tabs.push({
        title: 'Queue All',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'ilm_queue_all').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Queue Client',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'ilm_queue_client').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Queue Background',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'ilm_queue_background').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Eval Rate',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'ilm_queue_eval_rate').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Scan Rate',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'ilm_scan_rate').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      this.page = new Page(title, tabs);
      return this.page;
    }

  }

  export class StoragegridLoadbalancerPage extends StoragegridSiteTotalPage {
    title: string = 'Load balancer';

    async getPage() {
      let title = this.title;

      let tabs: Tab[] = [];

      const sites = await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: this.itemId.toString()
          },
          subsystem: 'site'
        }
      })

      tabs.push({
        title: 'Total',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'lb_total').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'In',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'lb_rx').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Out',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'lb_tx').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Request Rate',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'lb_request_rate').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      tabs.push({
        title: 'Error Rate',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [new StoragegridMetrics.Metric('site', 'lb_error_rate').getGraph(CHART_TYPE.area, true)],
            uuids: sites.map(item => item.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });

      this.page = new Page(title, tabs);
      return this.page;
    }

  }

  export class StoragegridCapacityPage extends StoragegridPage {

    async getPage() {
      let tabs:Tab[] = [];

      const sites = await this.objectItemsRepository.find({
        where: {
          subsystem: 'site',
          hw_type: HwTypeKey.STORAGEGRID,
        }
      });

      tabs.push({
        title: 'Capacity',
        content: [
          await new CapacityTableBuilder(`storagegrid-site`, "site", this.request)
            .setItemLabel("Site")
            .addItems(sites.map(it => it.item_id))
            .addDefaultMetrics()
            .addUsed()
            .addTotal()
            .generateBox()
        ],
      });

      this.page = new Page("Capacity", tabs);
      return this.page;
    }
  }

  export class StoragegridMetrics {
    static Metric = class extends Metric {
      constructor(subsystem: string, metric: string) {
        super();
        this.metric = metric;
        const definition = MetricsWrapper.getMetric(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, subsystem, metric);
        if (definition) {
          Object.assign(this, definition);
        }
      }
      // getGraph(type: ChartType, stacked?: boolean, order?: number) {
      //   this.type = type;
      //   this.stacked = stacked ? stacked : false;
      //   this.order = order ? order : 0;
      //   return this;
      // }

      getGraph(type: ChartType, stacked?: boolean, order?: number, color?: string, aggregate?: MetricAggregate) {
        this.type = type;
        this.stacked = stacked ? stacked : false;
        this.order = order ? order : 0;
        this.color = color ? color : undefined;
        this.aggregate = aggregate ? aggregate : undefined;
        return this;
      }
    };
  }