import { CHART_TYPE, METRIC_AGGREGATE } from "@const/pageResponse.constants";
import { MenuFolder, MenuItem, MenuLink } from "@dto/menuResponse.dto";
import { Page, Tab } from '@dto/pageResponse.dto';
import { getDataSource } from "@xormon/config/dataSource";
import { ItemRelation } from "@entity/itemRelation.entity";
import { ObjectItem } from "@entity/objectItem.entity";
import { Color } from "@const/color.constants";
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants';
import { CapacityTable } from "./CapacityTable";
import * as Menu from './Menu';
import { StorDeviceFolder, StorRootFolder } from "./Stor";
import { CapacityTableBuilder } from "./CapacityTableBuilder";
import { AbstractPage } from "./AbstractMenu";
import { TabFactory } from "./TabFactory";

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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'site', [site.item_id]);

      tabFactory.addTab('Capacity', [
        { metric: 'capacity_used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.data.capacity.used, aggregate: METRIC_AGGREGATE.sum },
        { metric: 'capacity_free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.free, aggregate: METRIC_AGGREGATE.sum },
        { metric: 'capacity_total', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.data.capacity.total, aggregate: METRIC_AGGREGATE.sum },
      ]);

      tabFactory.addTab('Metadata Capacity', [
        { metric: 'metadata_capacity_used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.data.capacity.used, aggregate: METRIC_AGGREGATE.sum },
        { metric: 'metadata_capacity_free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.free, aggregate: METRIC_AGGREGATE.sum },
        { metric: 'metadata_capacity_total', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.data.capacity.total, aggregate: METRIC_AGGREGATE.sum },
      ]);

      tabFactory.addTab('CPU %', { metric: 'cpu_busy', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('Memory %', { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('LAN In', { metric: 'network_rx', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('LAN Out', { metric: 'network_tx', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('S3 Ingest', { metric: 's3_ingested', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('S3 Retrieve', { metric: 's3_retrieved', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('S3 Successful', { metric: 's3_ops_successful', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('S3 Failed', { metric: 's3_ops_failed', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('S3 Unauthorized', { metric: 's3_ops_unauthorized', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('Swift Ingest', { metric: 'swift_ingested', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('Swift Retrieve', { metric: 'swift_retrieved', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('Swift Successful', { metric: 'swift_ops_successful', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('Swift Failed', { metric: 'swift_ops_failed', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('Swift Unauthorized', { metric: 'swift_ops_unauthorized', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('ILM Queue All', { metric: 'ilm_queue_all', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('ILM Queue Client', { metric: 'ilm_queue_client', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('ILM Queue Background', { metric: 'ilm_queue_background', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('ILM Eval Rate', { metric: 'ilm_queue_eval_rate', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('ILM Scan Rate', { metric: 'ilm_scan_rate', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('LB In', { metric: 'lb_rx', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('LB Out', { metric: 'lb_tx', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('LB request rate', { metric: 'lb_request_rate', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('LB error rate', { metric: 'lb_error_rate', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      this.page = new Page(title, tabFactory.getTabs());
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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'node', nodeIds);

      tabFactory.addTab('CPU %', { metric: 'cpu_busy', type: CHART_TYPE.line, stacked: false }, { setAggregated: true });

      this.page = new Page(title, tabFactory.getTabs());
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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'node', nodeIds);

      tabFactory.addTab('Capacity', [
        { metric: 'capacity_used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.data.capacity.used, aggregate: METRIC_AGGREGATE.sum },
        { metric: 'capacity_free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.free, aggregate: METRIC_AGGREGATE.sum },
      ]);

      tabFactory.addTab('Used', { metric: 'capacity_used', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Metadata Capacity', [
        { metric: 'metadata_capacity_used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.data.capacity.used, aggregate: METRIC_AGGREGATE.sum },
        { metric: 'metadata_capacity_free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.free, aggregate: METRIC_AGGREGATE.sum },
      ]);

      tabFactory.addTab('Metadata Used', { metric: 'metadata_capacity_used', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Data Used', { metric: 'user_data_used', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      this.page = new Page(title, tabFactory.getTabs());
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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'node', nodeIds);

      tabFactory.addTab('Memory %', { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false }, { setAggregated: true });

      this.page = new Page(title, tabFactory.getTabs());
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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'node', nodeIds);

      tabFactory.addTab('Total', { metric: 'network_rate', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('In', { metric: 'network_rx', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Out', { metric: 'network_tx', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Error', { metric: 'error_rate', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Error Out', { metric: 'read_error', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Error In', { metric: 'write_error', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      this.page = new Page(title, tabFactory.getTabs());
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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'node', nodeIds);

      tabFactory.addTab('Total', { metric: 's3_total', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Ingest', { metric: 's3_ingested', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Retrieve', { metric: 's3_retrieved', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Successful', { metric: 's3_ops_successful', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Failed', { metric: 's3_ops_failed', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Unauthorized', { metric: 's3_ops_unauthorized', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      this.page = new Page(title, tabFactory.getTabs());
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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'node', nodeIds);

      tabFactory.addTab('Total', { metric: 'swift_total', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Ingest', { metric: 'swift_ingested', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Retrieve', { metric: 'swift_retrieved', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Successful', { metric: 'swift_ops_successful', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Failed', { metric: 'swift_ops_failed', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Unauthorized', { metric: 'swift_ops_unauthorized', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      this.page = new Page(title, tabFactory.getTabs());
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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'node', nodeIds);

      tabFactory.addTab('Queue All', { metric: 'ilm_queue_all', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Queue Client', { metric: 'ilm_queue_client', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Queue Background', { metric: 'ilm_queue_background', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Eval Rate', { metric: 'ilm_queue_eval_rate', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Scan Rate', { metric: 'ilm_scan_rate', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      this.page = new Page(title, tabFactory.getTabs());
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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'node', nodeIds);

      tabFactory.addTab('Total', { metric: 'lb_total', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('In', { metric: 'lb_rx', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Out', { metric: 'lb_tx', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Request Rate', { metric: 'lb_request_rate', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Error Rate', { metric: 'lb_error_rate', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      this.page = new Page(title, tabFactory.getTabs());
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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'node', [node.item_id]);

      tabFactory.addTab('Capacity', [
        { metric: 'capacity_used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.data.capacity.used },
        { metric: 'capacity_free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.free },
        { metric: 'capacity_total', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.data.capacity.total },
      ]);

      tabFactory.addTab('Metadata Capacity', [
        { metric: 'metadata_capacity_used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.data.capacity.used },
        { metric: 'metadata_capacity_free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.free },
        { metric: 'metadata_capacity_total', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.data.capacity.total },
      ]);

      tabFactory.addTab('CPU %', { metric: 'cpu_busy', type: CHART_TYPE.line, stacked: false });

      tabFactory.addTab('CPU Detail', [
        { metric: 'cpu_system', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.linux.metric.cpu.sys },
        { metric: 'cpu_user', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.linux.metric.cpu.usr },
        { metric: 'cpu_wait', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.linux.metric.cpu.wait },
        { metric: 'cpu_steal', type: CHART_TYPE.area, stacked: true, order: 3, color: Color.linux.metric.cpu.steal },
        { metric: 'cpu_softirq', type: CHART_TYPE.area, stacked: true, order: 4, color: Color.linux.metric.cpu.softirq },
        { metric: 'cpu_nice', type: CHART_TYPE.area, stacked: true, order: 5, color: Color.linux.metric.cpu.nice },
      ]);

      tabFactory.addTab('Memory %', { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('Memory', [
        { metric: 'memory_used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.memory.used },
        { metric: 'memory_free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.memory.free },
      ]);

      tabFactory.addTab('LAN In', { metric: 'network_rx', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('LAN Out', { metric: 'network_tx', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('LAN In err', { metric: 'read_error', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('LAN Out err', { metric: 'write_error', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('S3 Ingest', { metric: 's3_ingested', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('S3 Retrieve', { metric: 's3_retrieved', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('S3 Successful', { metric: 's3_ops_successful', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('S3 Failed', { metric: 's3_ops_failed', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('S3 Unauthorized', { metric: 's3_ops_unauthorized', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('Swift Ingest', { metric: 'swift_ingested', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('Swift Retrieve', { metric: 'swift_retrieved', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('Swift Successful', { metric: 'swift_ops_successful', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('Swift Failed', { metric: 'swift_ops_failed', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('Swift Unauthorized', { metric: 'swift_ops_unauthorized', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('ILM queue all', { metric: 'ilm_queue_all', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('ILM queue client', { metric: 'ilm_queue_client', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('ILM queue background', { metric: 'ilm_queue_background', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('ILM eval rate', { metric: 'ilm_queue_eval_rate', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('ILM scan rate', { metric: 'ilm_scan_rate', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('LB In', { metric: 'lb_rx', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('LB Out', { metric: 'lb_tx', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('LB request rate', { metric: 'lb_request_rate', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('LB error rate', { metric: 'lb_error_rate', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      this.page = new Page(title, tabFactory.getTabs());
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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'drive', driveIds);

      tabFactory.addTab('Total', { metric: 'io_rate', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Read', { metric: 'read_io', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Write', { metric: 'write_io', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      this.page = new Page(title, tabFactory.getTabs());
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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'drive', driveIds);

      tabFactory.addTab('Total', { metric: 'data_rate', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Read', { metric: 'read', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Write', { metric: 'write', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      this.page = new Page(title, tabFactory.getTabs());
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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'drive', driveIds);

      tabFactory.addTab('Read', { metric: 'resp_t_r', type: CHART_TYPE.line, stacked: false }, { setAggregated: true });

      tabFactory.addTab('Write', { metric: 'resp_t_w', type: CHART_TYPE.line, stacked: false }, { setAggregated: true });

      this.page = new Page(title, tabFactory.getTabs());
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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'port', portIds);

      tabFactory.addTab('Total', { metric: 'data_rate', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Read', { metric: 'read', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Write', { metric: 'write', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      this.page = new Page(title, tabFactory.getTabs());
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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'port', portIds);

      tabFactory.addTab('Total', { metric: 'error_rate', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Read', { metric: 'read_error', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Write', { metric: 'write_error', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      this.page = new Page(title, tabFactory.getTabs());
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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'port', portIds);

      tabFactory.addTab('Total', { metric: 'drop_rate', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Read', { metric: 'read_drop', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Write', { metric: 'write_drop', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      this.page = new Page(title, tabFactory.getTabs());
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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'drive', [drive.item_id]);

      tabFactory.addTab('IO Read', { metric: 'read_io', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('IO Write', { metric: 'write_io', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('Read', { metric: 'read', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('Write', { metric: 'write', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('Latency Read', { metric: 'resp_t_r', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('Latency Write', { metric: 'resp_t_w', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      this.page = new Page(title, tabFactory.getTabs());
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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'port', [port.item_id]);

      tabFactory.addTab('Read', { metric: 'read', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('Write', { metric: 'write', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('Read error', { metric: 'read_error', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('Write error', { metric: 'write_error', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('Read drop', { metric: 'read_drop', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      tabFactory.addTab('Write drop', { metric: 'write_drop', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

      this.page = new Page(title, tabFactory.getTabs());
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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'site', sites.map(item => item.item_id));

      tabFactory.addTab('CPU %', { metric: 'cpu_busy', type: CHART_TYPE.line, stacked: false }, { setAggregated: true });

      this.page = new Page(title, tabFactory.getTabs());
      return this.page;
    }
  }

  export class StoragegridCapacitygraphPage extends StoragegridSiteTotalPage {
    title: string = 'Capacity';

    async getPage() {
      let title = this.title;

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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'site', sites.map(item => item.item_id));

      tabFactory.addTab('Capacity', [
        { metric: 'capacity_used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.data.capacity.used, aggregate: METRIC_AGGREGATE.sum },
        { metric: 'capacity_free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.free, aggregate: METRIC_AGGREGATE.sum },
      ]);

      tabFactory.addTab('Used', { metric: 'capacity_used', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Metadata Capacity', [
        { metric: 'metadata_capacity_used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.data.capacity.used, aggregate: METRIC_AGGREGATE.sum },
        { metric: 'metadata_capacity_free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.free, aggregate: METRIC_AGGREGATE.sum },
      ]);

      tabFactory.addTab('Metadata Used', { metric: 'metadata_capacity_used', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Data Used', { metric: 'user_data_used', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      this.page = new Page(title, tabFactory.getTabs());
      return this.page;
    }
  }

  export class StoragegridMemoryPage extends StoragegridSiteTotalPage {
    title: string = 'Memory';

    async getPage() {
      let title = this.title;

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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'site', sites.map(item => item.item_id));

      tabFactory.addTab('Memory %', { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false }, { setAggregated: true });

      this.page = new Page(title, tabFactory.getTabs());
      return this.page;
    }

  }

  export class StoragegridNetworkPage extends StoragegridSiteTotalPage {
    title: string = 'Network';

    async getPage() {
      let title = this.title;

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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'site', sites.map(item => item.item_id));

      tabFactory.addTab('Total', { metric: 'network_rate', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('In', { metric: 'network_rx', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Out', { metric: 'network_tx', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      this.page = new Page(title, tabFactory.getTabs());
      return this.page;
    }

  }

  export class StoragegridS3Page extends StoragegridSiteTotalPage {
    title: string = 'S3';

    async getPage() {
      let title = this.title;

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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'site', sites.map(item => item.item_id));

      tabFactory.addTab('Total', { metric: 's3_total', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Ingest', { metric: 's3_ingested', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Retrieve', { metric: 's3_retrieved', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Successful', { metric: 's3_ops_successful', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Failed', { metric: 's3_ops_failed', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Unauthorized', { metric: 's3_ops_unauthorized', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      this.page = new Page(title, tabFactory.getTabs());
      return this.page;
    }

  }

  export class StoragegridSwiftPage extends StoragegridSiteTotalPage {
    title: string = 'Swift';

    async getPage() {
      let title = this.title;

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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'site', sites.map(item => item.item_id));

      tabFactory.addTab('Total', { metric: 'swift_total', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Ingest', { metric: 'swift_ingested', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Retrieve', { metric: 'swift_retrieved', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Successful', { metric: 'swift_ops_successful', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Failed', { metric: 'swift_ops_failed', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Unauthorized', { metric: 'swift_ops_unauthorized', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      this.page = new Page(title, tabFactory.getTabs());
      return this.page;
    }

  }

  export class StoragegridIlmPage extends StoragegridSiteTotalPage {
    title: string = 'ILM';

    async getPage() {
      let title = this.title;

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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'site', sites.map(item => item.item_id));

      tabFactory.addTab('Queue All', { metric: 'ilm_queue_all', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Queue Client', { metric: 'ilm_queue_client', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Queue Background', { metric: 'ilm_queue_background', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Eval Rate', { metric: 'ilm_queue_eval_rate', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Scan Rate', { metric: 'ilm_scan_rate', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      this.page = new Page(title, tabFactory.getTabs());
      return this.page;
    }

  }

  export class StoragegridLoadbalancerPage extends StoragegridSiteTotalPage {
    title: string = 'Load balancer';

    async getPage() {
      let title = this.title;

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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.STORAGEGRID, 'site', sites.map(item => item.item_id));

      tabFactory.addTab('Total', { metric: 'lb_total', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('In', { metric: 'lb_rx', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Out', { metric: 'lb_tx', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Request Rate', { metric: 'lb_request_rate', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      tabFactory.addTab('Error Rate', { metric: 'lb_error_rate', type: CHART_TYPE.area, stacked: true }, { setAggregated: true });

      this.page = new Page(title, tabFactory.getTabs());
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