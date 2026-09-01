import { BOX_TYPE, CHART_TYPE, GRAPH_INTERVAL } from '@xormon/common/constants/pageResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@xormon/common/menuResponse.dto';
import { Box, ChartType, GraphBaseInterval, Metric, MultiGraphBox, Page, Tab } from '@xormon/common/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants'; import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { HealthStatus } from './HealthStatus';
import { getTableInfoFromJSON, Table } from './Table';
import { Top } from './Top';
import { MoreThanOrEqual } from 'typeorm';
import { AbstractFolder, AbstractPage } from './AbstractMenu';
import { Color } from '@const/color.constants';
import { MPDefault, TabFactory } from './TabFactory';
import { Summary } from './Summary';
import { getDatabaseAgent, LinuxServerPage } from './Linux';
import { CustomTable } from "../../../entity/customTable.entity";


const timeSpentHelp = {
  url: "https://xormon.com/MongoDB-instances-latency-monitoring.php",
  text: "How it works?",
};

// menu folders
export class MongodbFolder extends AbstractFolder {
  hwType: string = 'mongodb';
}

export class MongodbSubsystemFolder extends MongodbFolder {
  subsystem: string;
  itemId: string;

  constructor(itemId?: string) {
    super();
    if (itemId !== null) {
      this.itemId = itemId;
    }
  }
}

export class MongodbRootFolder extends MongodbFolder {
  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Total', this.hwType + '/total', 'total'));
    menuItems.push(new MenuLink('Health Status', this.hwType + '/health-status', 'health-status'));
    menuItems.push(new MenuLink('Cluster TOP', this.hwType + '/top', 'top'));

    let subsystem_server = 'cluster';
    let servers = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: subsystem_server,
    });

    servers.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    for (let item of servers) {
      let path = this.hwType + '/' + subsystem_server + '?ids=' + item.item_id;
      menuItems.push(new MenuFolder(item.label, path, this.hwType, subsystem_server, item.item_id, MongodbClusterFolder));
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class MongodbClusterFolder extends MongodbSubsystemFolder {
  subsystem: string = 'cluster';

  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Summary', this.hwType + '/summary?item_id=' + this.itemId, 'summary', this.itemId, true));

    //if (await getDatabaseAgent(this.itemId)) {
    //  menuItems.push(new MenuLink('OS Agent', this.hwType + '/os-agent?item_id=' + this.itemId, 'os-agent', this.itemId));
    //}
    menuItems.push(new MenuLink('DB TOP', this.hwType + '/top-db?item_id=' + this.itemId, 'top-db', this.itemId));
    menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration?item_id=' + this.itemId, 'configuration', this.itemId));
    menuItems.push(new MenuLink('Capacity', this.hwType + '/capacitycluster?item_id=' + this.itemId, 'capacitycluster', this.itemId));
    menuItems.push(new MenuLink('IO', this.hwType + '/io?item_id=' + this.itemId, 'io', this.itemId));
    menuItems.push(new MenuLink('Latency', this.hwType + '/latency?item_id=' + this.itemId, 'latency', this.itemId));
    menuItems.push(new MenuLink('Memory', this.hwType + '/memory?item_id=' + this.itemId, 'memory', this.itemId));
    menuItems.push(new MenuLink('Session', this.hwType + '/sessions?item_id=' + this.itemId, 'sessions', this.itemId));
    menuItems.push(new MenuLink('Network', this.hwType + '/network?item_id=' + this.itemId, 'network', this.itemId));
    menuItems.push(new MenuLink('Assert', this.hwType + '/asserts?item_id=' + this.itemId, 'asserts', this.itemId));
    menuItems.push(new MenuLink('Operation', this.hwType + '/operations?item_id=' + this.itemId, 'operations', this.itemId));
    menuItems.push(new MenuLink('Misc', this.hwType + '/misc?item_id=' + this.itemId, 'misc', this.itemId));

    let subsystems = [{
      subsystem: 'db',
      folder: MongodbDbsFolder
    }];

    for (let childSubsystem of subsystems) {
      let childSubsystemItems = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: childSubsystem.subsystem,
          //: MoreThanOrEqual(new Date(new Date().valueOf() - ((1000 * 60 * 60) / 2)))
        }
      });
      if (childSubsystemItems !== null) {
        let path = this.hwType + '/dbs' + (this.itemId !== null ? '?ids=' + this.itemId : '');
        menuItems.push(new MenuFolder("Instances", path, this.hwType, childSubsystem.subsystem, this.itemId, childSubsystem.folder));
      }
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class MongodbDbsFolder extends MongodbSubsystemFolder {
  subsystem: string = 'db';
  itemId: string;

  // pages: items
  async getChildren() {
    let menuItems = [];

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        //: MoreThanOrEqual(new Date(new Date().valueOf() - ((1000 * 60 * 60) / 2)))
      }
    });
    if (this.itemId) {
      let parentChildren = await this.itemRelationsRepository.find({ where: { parent: this.itemId.toString() } });
      let childrenIds = parentChildren.map((relation) => relation.child);
      //console.log("PARENTS for " + this.itemId + "(" + typeof(this.itemId ) + ") are " + parentChildren);\
      items.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
      for (let item of items) {
        if (childrenIds.includes(item.item_id)) {
          let path = this.hwType + '/' + this.subsystem + '?ids=' + item.item_id;
          menuItems.push(new MenuFolder(item.label, path, this.hwType, this.subsystem, item.item_id, MongodbDbFolder));
        }
      }
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class MongodbDbFolder extends MongodbSubsystemFolder {
  subsystem: string = 'db';

  async getChildren() {
    let menuItems = [];
    menuItems.push(new MenuLink('Collection TOP', this.hwType + '/top-collection?item_id=' + this.itemId, 'top-collection', this.itemId));
    menuItems.push(new MenuLink('Capacity', this.hwType + '/capacity?item_id=' + this.itemId, 'capacity', this.itemId));
    menuItems.push(new MenuLink('IO', this.hwType + '/iodb?item_id=' + this.itemId, 'iodb', this.itemId));
    menuItems.push(new MenuLink('Latency', this.hwType + '/latencydb?item_id=' + this.itemId, 'latencydb', this.itemId));
    menuItems.push(new MenuLink('Wait event', this.hwType + '/waitevent?item_id=' + this.itemId, 'waitevent', this.itemId));

    let subsystems = [{
      subsystem: 'collection',
      folder: MongodbCollectionsFolder
    }];

    for (let childSubsystem of subsystems) {
      let childSubsystemItems = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: childSubsystem.subsystem,
          //: MoreThanOrEqual(new Date(new Date().valueOf() - ((1000 * 60 * 60) / 2)))
        }
      });
      if (childSubsystemItems !== null) {
        let path = this.hwType + '/collections' + (this.itemId !== null ? '?ids=' + this.itemId : '');
        menuItems.push(new MenuFolder("Collections", path, this.hwType, childSubsystem.subsystem, this.itemId, childSubsystem.folder));
      }
    }

    this.children = menuItems;

    return menuItems;
  }
}

export class MongodbCollectionsFolder extends MongodbSubsystemFolder {
  subsystem: string = 'collection';
  itemId: string;

  // pages: items
  async getChildren() {
    let menuItems = [];

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        //updatedAt: MoreThanOrEqual(new Date(new Date().valueOf() - ((1000 * 60 * 60) / 2)))
      }
    });
    if (this.itemId) {
      let parentChildren = await this.itemRelationsRepository.find({ where: { parent: this.itemId.toString() } });
      let childrenIds = parentChildren.map((relation) => relation.child);
      //console.log("PARENTS for " + this.itemId + "(" + typeof(this.itemId ) + ") are " + parentChildren);\
      items.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
      for (let item of items) {
        if (childrenIds.includes(item.item_id)) {
          let path = this.hwType + '/' + this.subsystem + '?ids=' + item.item_id;
          menuItems.push(new MenuFolder(item.label, path, this.hwType, this.subsystem, item.item_id, MongodbCollectionFolder));
        }
      }
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class MongodbCollectionFolder extends MongodbSubsystemFolder {
  subsystem: string = 'db';

  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Capacity', this.hwType + '/capacitycoll?item_id=' + this.itemId, 'capacitycoll', this.itemId));
    menuItems.push(new MenuLink('IO', this.hwType + '/iocoll?item_id=' + this.itemId, 'iocoll', this.itemId));
    menuItems.push(new MenuLink('Latency', this.hwType + '/latencycoll?item_id=' + this.itemId, 'latencycoll', this.itemId));
    menuItems.push(new MenuLink('Wait event', this.hwType + '/waiteventcoll?item_id=' + this.itemId, 'waiteventcoll', this.itemId));

    this.children = menuItems;

    return menuItems;
  }
}

export class MongodbPage extends AbstractPage {
  hwType: string = 'mongodb';
  rootFolder: Newable<AbstractFolder> = MongodbRootFolder;
}

export abstract class MongodbSingleItemPage extends MongodbPage {
  subsystem: string;
  parentSubsystem: string = 'cluster';
  parentId: string;
  withItemId: boolean = true;
}

export class MongodbSummaryPage extends MongodbSingleItemPage {
  subsystem = 'cluster';
  title: string = 'Summary';

  async getPage() {
    let title = 'Summary';
    let tabs: Tab[] = [];
    let uuids = await getInstances(this.itemId);
    if (uuids === undefined) {
      uuids[0] = this.itemId;
    }
    uuids.sort();

    const summary = await (new Summary(this.itemId, this.request)).gen();
    if (summary) {
      tabs.push(summary);
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class MongodbOsagentPage extends MongodbSingleItemPage {
  async getPage() {
    const agent = await getDatabaseAgent(this.itemId);
    const agentPage = new LinuxServerPage(agent?.item_id ?? null, this.request);
    return agentPage.getPage();
  }
}

export class MongodbConfigurationPage extends MongodbSingleItemPage {
  title: string = 'Configuration';

  async getPage() {
    let title = 'Configuration';

    let tabs: Tab[] = [];
    const itemsPropertiesRepository = getDataSource().getRepository(ItemProperty);

    let tableDefinitions = {
      device: [
        'hostname',
        'version',
        'memory',
        'cpuFrequencyMHz',
        'cpu_arch',
        'cores',
        'sockets',
        'phys_cores',
        'os',
        'uptime',
      ],
    };

    tabs.push({
      title: 'Configuration',
      content: await getJSONTableBox(itemsPropertiesRepository, this.itemId, 'cluster', {
        "device": tableDefinitions["device"]
      })
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class MongodbTotalPage extends MongodbSingleItemPage {
  subsystem = 'cluster';
  title: string = 'Total';

  async getPage() {
    let title = 'Total';
    let tabs: Tab[] = [];

    const clusters = await this.objectItemsRepository.find({ where: { hw_type: HwTypeKey.MONGODB, subsystem: this.subsystem } });

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.MONGODB, "cluster", clusters.map(i => i.item_id));
    tabFactory.addTab("Sessions", [
      { metric: 'connections_current', default: MPDefault.LINE },
      { metric: 'connections_active', default: MPDefault.LINE },
    ], undefined, undefined, true);
    tabFactory.addTab("IO", [
      { metric: 'io_read', default: MPDefault.LINE },
      { metric: 'io_write', default: MPDefault.LINE },
    ], undefined, undefined, true);
    tabFactory.addTab("Latency", [
      { metric: 'latency_read', default: MPDefault.LINE },
      { metric: 'latency_write', default: MPDefault.LINE },
    ], undefined, undefined, true);
    tabFactory.addTab("Network", [
      { metric: 'network_in', default: MPDefault.LINE },
      { metric: 'network_out', default: MPDefault.LINE },
    ], undefined, undefined, true);
    tabFactory.addTab("Asserts", [
      { metric: 'asserts_regular', default: MPDefault.LINE },
      { metric: 'asserts_warning', default: MPDefault.LINE },
      { metric: 'asserts_msg', default: MPDefault.LINE },
      { metric: 'asserts_user', default: MPDefault.LINE },
      { metric: 'asserts_rollovers', default: MPDefault.LINE },
    ], undefined, undefined, true);


    const instances = await this.objectItemsRepository.find({ where: { hw_type: HwTypeKey.MONGODB, subsystem: "db" } });

    const tabFactoryDbs = new TabFactory(ClassKey.DATABASE, HwTypeKey.MONGODB, "db", instances.map(i => i.item_id));
    tabFactoryDbs.addTab("Logical Used", [
      { metric: 'logical_capacity_used', default: MPDefault.AREA_STACKED },
    ], undefined, { label: "Alias", subsystem: "cluster" }, true);
    tabFactoryDbs.addTab("Wait events DB", [
      { metric: 'total_time', default: MPDefault.LINE },
    ], undefined, { label: "Alias", subsystem: "cluster" }, true, undefined, timeSpentHelp);

    const collections = await this.objectItemsRepository.find({ where: { hw_type: HwTypeKey.MONGODB, subsystem: "collection" } });

    const tabFactoryColls = new TabFactory(ClassKey.DATABASE, HwTypeKey.MONGODB, "collection", collections.map(i => i.item_id));
    tabFactoryColls.addTab("Wait events Collection", [
      { metric: 'total_time', default: MPDefault.LINE },
    ], undefined, { label: "Alias", subsystem: "db" }, true, undefined, timeSpentHelp);


    this.page = new Page(title, tabs.concat(...tabFactory.getTabs(), ...tabFactoryDbs.getTabs(), ...tabFactoryColls.getTabs()));
    return this.page;
  }
}

export class MongodbCapacityclusterPage extends MongodbSingleItemPage {
  subsystem = 'db';
  title: string = 'Capacity filesystem';

  async getPage() {
    let title = 'Capacity filesystem';
    let tabs: Tab[] = [];

    const items = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.MONGODB,
        subsystem: "db",
        parents: {
          _parent: {
            item_id: this.itemId,
          },
        },
      },
      relations: { parents: { _parent: true } }
    });

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.MONGODB, this.subsystem, [items[0].item_id]);
    tabFactory.addTab("Capacity", [
      { metric: 'capacity_total', color: Color.metric.total, default: MPDefault.LINE },
      { metric: 'capacity_free', color: Color.metric.free, default: MPDefault.AREA_STACKED },
      { metric: 'capacity_used', color: Color.metric.used, default: MPDefault.AREA_STACKED },
    ]);

    const tabFactoryDb = new TabFactory(ClassKey.DATABASE, HwTypeKey.MONGODB, "DB", items.map(i => i.item_id));
    tabFactory.addTab("Logical Used", [
      { metric: 'logical_capacity_used', default: MPDefault.AREA_STACKED },
    ], undefined, undefined, true);
    tabFactory.addTab("Logical Free", [
      { metric: 'logical_capacity_free', default: MPDefault.AREA_STACKED },
    ], undefined, undefined, true);


    this.page = new Page(title, tabs.concat(...tabFactory.getTabs(), ...tabFactoryDb.getTabs()));
    return this.page;
  }
}

export class MongodbMemoryPage extends MongodbSingleItemPage {
  subsystem = 'cluster';
  title: string = 'Memory';

  async getPage() {
    let title = 'Memory';
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.MONGODB, this.subsystem, [this.itemId]);
    tabFactory.addTab("Memory", [
      { metric: 'mem_resident', default: MPDefault.LINE },
      { metric: 'mem_virtual', default: MPDefault.LINE },
    ]);
    tabFactory.addTab("Cache", [
      { metric: 'cpu_cache_size_bytes', default: MPDefault.LINE },
      { metric: 'current_allocated_bytes', default: MPDefault.LINE },
      { metric: 'heap_size', default: MPDefault.LINE },
      { metric: 'peak_memory_usage', default: MPDefault.LINE },
      { metric: 'central_cache_free', default: MPDefault.LINE },
      { metric: 'cpu_free', default: MPDefault.LINE },
    ]);


    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class MongodbSessionsPage extends MongodbSingleItemPage {
  subsystem = 'cluster';
  title: string = 'Sessions';

  async getPage() {
    let title = 'Session';
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.MONGODB, this.subsystem, [this.itemId]);
    tabFactory.addTab("Connections", [
      { metric: 'connections_current', default: MPDefault.LINE },
      { metric: 'connections_active', default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class MongodbNetworkPage extends MongodbSingleItemPage {
  subsystem = 'cluster';
  title: string = 'Network';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.MONGODB, this.subsystem, [this.itemId]);
    tabFactory.addTab("Throughput", [
      { metric: 'network_in', default: MPDefault.LINE },
      { metric: 'network_out', default: MPDefault.LINE },
    ]);
    tabFactory.addTab("Throughput Phys", [
      { metric: 'phys_network_in', default: MPDefault.LINE },
      { metric: 'phys_network_out', default: MPDefault.LINE },
    ]);
    tabFactory.addTab("Egress", [
      { metric: 'egress_network_in', default: MPDefault.LINE },
      { metric: 'egress_network_out', default: MPDefault.LINE },
    ]);
    tabFactory.addTab("Egress Phys", [
      { metric: 'egress_phys_network_in', default: MPDefault.LINE },
      { metric: 'egress_phys_network_out', default: MPDefault.LINE },
    ]);
    tabFactory.addTab("Requests", [
      { metric: 'network_requests', default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class MongodbAssertsPage extends MongodbSingleItemPage {
  subsystem = 'cluster';
  title: string = 'Assert';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.MONGODB, this.subsystem, [this.itemId]);
    tabFactory.addTab("Asserts", [
      { metric: 'asserts_regular', default: MPDefault.LINE },
      { metric: 'asserts_warning', default: MPDefault.LINE },
      { metric: 'asserts_msg', default: MPDefault.LINE },
      { metric: 'asserts_user', default: MPDefault.LINE },
      { metric: 'asserts_rollovers', default: MPDefault.LINE },
    ]);


    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class MongodbIoPage extends MongodbSingleItemPage {
  subsystem = 'cluster';
  title: string = 'IO';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.MONGODB, this.subsystem, [this.itemId]);
    tabFactory.addTab("Total", [
      { metric: 'io_rate', default: MPDefault.LINE },
    ]);
    tabFactory.addTab("R/W", [
      { metric: 'io_read', default: MPDefault.LINE },
      { metric: 'io_write', default: MPDefault.LINE },
    ]);


    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class MongodbLatencyPage extends MongodbSingleItemPage {
  subsystem = 'cluster';
  title: string = 'Latency';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.MONGODB, this.subsystem, [this.itemId]);
    tabFactory.addTab("Latency", [
      { metric: 'latency_read', default: MPDefault.LINE },
      { metric: 'latency_write', default: MPDefault.LINE },
    ]);
    tabFactory.addTab("Command", [
      { metric: 'command_latency', default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class MongodbOperationsPage extends MongodbSingleItemPage {
  subsystem = 'cluster';
  title: string = 'Operation';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.MONGODB, this.subsystem, [this.itemId]);
    tabFactory.addTab("Operations", [
      { metric: 'opcounters_insert', default: MPDefault.LINE },
      { metric: 'opcounters_query', default: MPDefault.LINE },
      { metric: 'opcounters_update', default: MPDefault.LINE },
      { metric: 'opcounters_delete', default: MPDefault.LINE },
      { metric: 'opcounters_getmore', default: MPDefault.LINE },
      { metric: 'opcounters_command', default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class MongodbMiscPage extends MongodbSingleItemPage {
  subsystem = 'cluster';
  title: string = 'Misc';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.MONGODB, this.subsystem, [this.itemId]);
    tabFactory.addTab("Stage", [
      { metric: 'stage_search', default: MPDefault.LINE },
      { metric: 'stage_search_beta', default: MPDefault.LINE },
      { metric: 'stage_search_meta', default: MPDefault.LINE },
      { metric: 'stage_search_vector', default: MPDefault.LINE },
    ]);
    tabFactory.addTab("Operator", [
      { metric: 'operator_match_text', default: MPDefault.LINE },
      { metric: 'operator_match_regex', default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class MongodbCapacityPage extends MongodbSingleItemPage {
  subsystem = 'db';
  title: string = 'Capacity';
  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.MONGODB, this.subsystem, [this.itemId]);
    tabFactory.addTab("Logical", [
      { metric: 'logical_capacity_used', default: MPDefault.LINE },
      { metric: 'logical_capacity_data', default: MPDefault.LINE },
    ]);
    tabFactory.addTab("Index", [
      { metric: 'index_capacity_used', color: Color.metric.primary, default: MPDefault.LINE },
    ]);

    const collections = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.MONGODB,
        subsystem: "collection",
        parents: {
          _parent: {
            item_id: this.itemId,
          },
        },
      },
      relations: { parents: { _parent: true } }
    });
    const tabFactoryColl = new TabFactory(ClassKey.DATABASE, HwTypeKey.MONGODB, this.subsystem, collections.map(i => i.item_id));
    tabFactoryColl.addTab("Collection Data", [
      { metric: 'logical_capacity_data', default: MPDefault.LINE },
    ], undefined, undefined, true);
    tabFactoryColl.addTab("Collection Index", [
      { metric: 'index_capacity_used', color: Color.metric.primary, default: MPDefault.LINE },
    ], undefined, undefined, true);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs(), ...tabFactoryColl.getTabs()));
    return this.page;
  }
}

export class MongodbCapacitycollPage extends MongodbSingleItemPage {
  subsystem = 'collection';
  title: string = 'Capacity';
  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.MONGODB, this.subsystem, [this.itemId]);
    tabFactory.addTab("Logical", [
      { metric: 'logical_capacity_data', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'logical_capacity_total', default: MPDefault.LINE },
    ]);
    tabFactory.addTab("Index", [
      { metric: 'index_capacity_used', color: Color.metric.primary, default: MPDefault.LINE },
    ]);
    tabFactory.addTab("Storage", [
      { metric: 'storage_capacity_used', default: MPDefault.LINE },
      { metric: 'storage_capacity_free', default: MPDefault.LINE },
    ]);
    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class MongodbIodbPage extends MongodbSingleItemPage {
  subsystem = 'collection';
  title: string = 'IO';
  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const collections = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.MONGODB,
        subsystem: "collection",
        parents: {
          _parent: {
            item_id: this.itemId,
          },
        },
      },
      relations: { parents: { _parent: true } }
    });
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.MONGODB, this.subsystem, collections.map(i => i.item_id));
    tabFactory.addTab("Total", [
      { metric: 'io_rate', default: MPDefault.AREA_STACKED },
    ], undefined, undefined, true);
    tabFactory.addTab("Read", [
      { metric: 'io_read', default: MPDefault.AREA_STACKED },
    ], undefined, undefined, true);
    tabFactory.addTab("Write", [
      { metric: 'io_write', default: MPDefault.AREA_STACKED },
    ], undefined, undefined, true);
    tabFactory.addTab("Transaction", [
      { metric: 'transaction_total', default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class MongodbIocollPage extends MongodbSingleItemPage {
  subsystem = 'collection';
  title: string = 'IO';
  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.MONGODB, this.subsystem, [this.itemId]);
    tabFactory.addTab("Total", [
      { metric: 'io_rate', default: MPDefault.LINE },
    ]);
    tabFactory.addTab("R/W", [
      { metric: 'io_read', default: MPDefault.LINE },
      { metric: 'io_write', default: MPDefault.LINE },
    ]);
    tabFactory.addTab("Transaction", [
      { metric: 'transaction_total', default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class MongodbLatencydbPage extends MongodbSingleItemPage {
  subsystem = 'collection';
  title: string = 'Latency';
  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const collections = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.MONGODB,
        subsystem: "collection",
        parents: {
          _parent: {
            item_id: this.itemId,
          },
        },
      },
      relations: { parents: { _parent: true } }
    });
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.MONGODB, this.subsystem, collections.map(i => i.item_id));
    tabFactory.addTab("Read", [
      { metric: 'latency_read', default: MPDefault.LINE },
    ], undefined, undefined, true);
    tabFactory.addTab("Write", [
      { metric: 'latency_write', default: MPDefault.LINE },
    ], undefined, undefined, true);
    tabFactory.addTab("Transaction", [
      { metric: 'transaction_latency_total', default: MPDefault.LINE },
    ], undefined, undefined, true);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class MongodbLatencycollPage extends MongodbSingleItemPage {
  subsystem = 'collection';
  title: string = 'Latency';
  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.MONGODB, this.subsystem, [this.itemId]);
    tabFactory.addTab("Latency", [
      { metric: 'latency_read', default: MPDefault.LINE },
      { metric: 'latency_write', default: MPDefault.LINE },
    ]);
    tabFactory.addTab("Transaction", [
      { metric: 'transaction_latency_total', default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class MongodbWaiteventPage extends MongodbSingleItemPage {
  subsystem = 'collection';
  title: string = 'Wait event';
  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];


    const collections = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.MONGODB,
        subsystem: "collection",
        parents: {
          _parent: {
            item_id: this.itemId,
          },
        },
      },
      relations: { parents: { _parent: true } }
    });
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.MONGODB, this.subsystem, collections.map(i => i.item_id));
    tabFactory.addTab("Total", [
      { metric: 'total_time', default: MPDefault.LINE },
    ], undefined, undefined, true);
    tabFactory.addTab("Events time", [
      { metric: 'readLock_time', default: MPDefault.LINE },
      { metric: 'writeLock_time', default: MPDefault.LINE },
      { metric: 'queries_time', default: MPDefault.LINE },
      { metric: 'getmore_time', default: MPDefault.LINE },
      { metric: 'insert_time', default: MPDefault.LINE },
      { metric: 'update_time', default: MPDefault.LINE },
      { metric: 'remove_time', default: MPDefault.LINE },
      { metric: 'commands_time', default: MPDefault.LINE },
    ], undefined, undefined, true, undefined, timeSpentHelp);
    tabFactory.addTab("IO", [
      { metric: 'latency_read_time', default: MPDefault.LINE },
      { metric: 'latency_write_time', default: MPDefault.LINE },
    ], undefined, undefined, true, undefined, timeSpentHelp);
    tabFactory.addTab("Events count", [
      { metric: 'readLock_count', default: MPDefault.LINE },
      { metric: 'writeLock_count', default: MPDefault.LINE },
      { metric: 'queries_count', default: MPDefault.LINE },
      { metric: 'getmore_count', default: MPDefault.LINE },
      { metric: 'insert_count', default: MPDefault.LINE },
      { metric: 'update_count', default: MPDefault.LINE },
      { metric: 'remove_count', default: MPDefault.LINE },
      { metric: 'commands_count', default: MPDefault.LINE },
    ]);
    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}


export class MongodbWaiteventcollPage extends MongodbSingleItemPage {
  subsystem = 'collection';
  title: string = 'Wait event';
  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.MONGODB, this.subsystem, [this.itemId]);
    tabFactory.addTab("Total", [
      { metric: 'total_time', default: MPDefault.LINE },
    ], undefined, undefined, false, undefined, timeSpentHelp);
    tabFactory.addTab("Events time", [
      { metric: 'readLock_time', default: MPDefault.LINE },
      { metric: 'writeLock_time', default: MPDefault.LINE },
      { metric: 'queries_time', default: MPDefault.LINE },
      { metric: 'getmore_time', default: MPDefault.LINE },
      { metric: 'insert_time', default: MPDefault.LINE },
      { metric: 'update_time', default: MPDefault.LINE },
      { metric: 'remove_time', default: MPDefault.LINE },
      { metric: 'commands_time', default: MPDefault.LINE },
    ], undefined, undefined, false, undefined, timeSpentHelp);
    tabFactory.addTab("IO", [
      { metric: 'latency_read_time', default: MPDefault.LINE },
      { metric: 'latency_write_time', default: MPDefault.LINE },
    ], undefined, undefined, false, undefined, timeSpentHelp);
    tabFactory.addTab("Events count", [
      { metric: 'readLock_count', default: MPDefault.LINE },
      { metric: 'writeLock_count', default: MPDefault.LINE },
      { metric: 'queries_count', default: MPDefault.LINE },
      { metric: 'getmore_count', default: MPDefault.LINE },
      { metric: 'insert_count', default: MPDefault.LINE },
      { metric: 'update_count', default: MPDefault.LINE },
      { metric: 'remove_count', default: MPDefault.LINE },
      { metric: 'commands_count', default: MPDefault.LINE },
    ]);
    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class MongodbTopPage extends MongodbSingleItemPage {
  title: string = 'Cluster TOP';

  async getPage() {
    const top = new Top();
    top.setSubsystem('mongodb', 'cluster');
    top.setAcl(this.request);

    const tabs = await top.genTabs();
    this.page = new Page(this.title, tabs);
    return this.page;
  }
}
export class MongodbTopdbPage extends MongodbSingleItemPage {
  title: string = 'DB TOP';

  async getPage() {

    const dbs = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.MONGODB,
        subsystem: "db",
        parents: {
          _parent: {
            item_id: this.itemId,
          },
        },
      },
      relations: { parents: { _parent: true } }
    });

    const top = new Top();
    top.setSubsystem('mongodb', 'db');
    top.setParentSubsystem('cluster');
    top.setItemIds(dbs.map(i => i.item_id));
    top.setAcl(this.request);

    const tabs = await top.genTabs();
    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export class MongodbTopcollectionPage extends MongodbSingleItemPage {
  title: string = 'Collection TOP';

  async getPage() {
    const collections = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.MONGODB,
        subsystem: "collection",
        parents: {
          _parent: {
            item_id: this.itemId,
          },
        },
      },
      relations: { parents: { _parent: true } }
    });

    const top = new Top();
    top.setSubsystem('mongodb', 'collection');
    top.setParentSubsystem('db');
    top.setItemIds(collections.map(i => i.item_id));
    top.setAcl(this.request);

    const tabs = await top.genTabs();
    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export class MongodbHealthstatusPage extends MongodbPage {
  title: string = 'Health Status';

  async getPage() {
    let title = 'Health Status';
    let tabs: Tab[] = [];
    // hs per device
    let healthStatus = await new HealthStatus().setAcl(this.request).useDeviceAliasColumn(true).useLinkToItem(true).useClickableAlias(false).getHsTableBoxByParameters("cluster", "database", "Instance", "mongodb");
    tabs.push({
      title: 'Health Status',
      content: [healthStatus],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class MongodbMetrics {
  static Metric = class extends Metric {
    subsystem: string;
    async init() {
      const metric = MetricsWrapper.getMetric(ClassKey.DATABASE, HwTypeKey.MONGODB, this.subsystem, this.metric);
      if (metric) {
        this.unit = metric.unit;
        this.shortcut = metric.shortcut;
        this.label = metric.label;
        this.defaultPrefix = metric.defaultPrefix ? metric.defaultPrefix : undefined;
        this.defaultPrecision = metric.defaultPrecision ? metric.defaultPrecision : undefined;
      }
      return this;
    }
  };

  // DB Read
  static BasicDbMetric = class extends MongodbMetrics.Metric {
    metric: string;
    type: ChartType;
    subsystem: string;
    stacked: boolean;
    order: number;
    color?: string;

    constructor(metric: string, type: ChartType, subsystem: string, stacked: boolean, order: number, color?: string) {
      super();
      this.metric = metric;
      this.type = type;
      this.subsystem = subsystem;
      this.stacked = stacked;
      this.order = order;
      this.color = color;
    }
  };

  // Checkpoint
  static CheckpointMetric = class extends MongodbMetrics.Metric {
    subsystem: string = 'DB';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'buffers_checkpoint';
    order: number = 0;
  };
}

async function getInstances(item_id: string) {
  let itemRelationsRepository = getDataSource().getRepository(ItemRelation);

  let items = [];

  let itemRelations = await itemRelationsRepository.find({
    where: {
      parent: item_id,
      //updatedAt: MoreThanOrEqual(new Date(new Date().valueOf() - ((1000 * 60 * 60) / 2)))
    }
  });
  for (let relation of itemRelations) {
    items.push(relation.child);
  }

  return items;
}


async function getJSONTableBox(IPRepo, itemId, subsystem, tableDefinitions) {
  const confDefinitions = MetricsWrapper.getConfiguration(ClassKey.DATABASE, HwTypeKey.MONGODB, subsystem);

  let tableBoxes: Box[] = [];

  for (const tableName of Object.keys(tableDefinitions)) {
    let table = new Table();
    let jsonBody = await IPRepo.findOneBy({ item_id: itemId, property_name: tableName });
    if (!jsonBody || !('property_value' in jsonBody)) {
      tableBoxes.push(...[]);
      continue;
    }
    let body = getTableInfoFromJSON(JSON.parse(jsonBody.property_value), tableDefinitions[tableName], confDefinitions);
    table.fillTableAtOnce(body?.header, body?.rows);
    tableBoxes.push(table.generateBox());
  }

  return tableBoxes;
}