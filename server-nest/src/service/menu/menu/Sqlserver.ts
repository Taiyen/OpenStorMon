import { BOX_TYPE, CHART_TYPE, GRAPH_INTERVAL } from '@xormon/common/constants/pageResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@xormon/common/menuResponse.dto';
import { ChartType, GraphBaseInterval, Metric, MultiGraphBox, Page, Tab } from '@xormon/common/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants'; import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { HealthStatus } from './HealthStatus';
import { Table } from './Table';
import { Top } from './Top';
import { MoreThanOrEqual } from 'typeorm';
import { AbstractFolder, AbstractPage } from './AbstractMenu';
import { Color } from '@const/color.constants';
import { MPDefault, TabFactory } from './TabFactory';
import { getDatabaseAgent, LinuxServerPage } from './Linux';
import { Summary } from './Summary';

// menu folders
export class SqlserverFolder extends AbstractFolder {
  hwType: string = 'sqlserver';
}

export class SqlserverSubsystemFolder extends SqlserverFolder {
  subsystem: string;
  itemId: string;

  constructor(itemId?: string) {
    super();
    if (itemId !== null) {
      this.itemId = itemId;
    }
  }
}

export class SqlserverRootFolder extends SqlserverFolder {
  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Total', this.hwType + '/total', 'total'));
    menuItems.push(new MenuLink('Health Status', this.hwType + '/health-status', 'health-status'));
    menuItems.push(new MenuLink('DB TOP', this.hwType + '/top', 'top'));

    let subsystem_server = 'sqlsfolder';
    let servers = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: subsystem_server,
    });
    servers.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    for (let item of servers) {
      let path = this.hwType + '/' + subsystem_server + '?ids=' + item.item_id;
      menuItems.push(new MenuFolder(item.label, path, this.hwType, subsystem_server, item.item_id, SqlserverSqlsfolderFolder));
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class SqlserverSqlsfolderFolder extends SqlserverSubsystemFolder {
  subsystem: string = 'sqlsfolder';
  parentID: string = this.itemId;

  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Summary', this.hwType + '/summary?item_id=' + this.itemId, 'summary', undefined, true));
    if (await getDatabaseAgent(this.itemId)) {
       menuItems.push(new MenuLink('OS Agent', this.hwType + '/os-agent?item_id=' + this.itemId, 'os-agent', this.itemId));
    }
    menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration?item_id=' + this.itemId, 'configuration'));
    menuItems.push(new MenuLink('Memory', this.hwType + '/memory?item_id=' + this.itemId, 'memory'));
    menuItems.push(new MenuLink('Buffers', this.hwType + '/buffers?item_id=' + this.itemId, 'buffers'));
    menuItems.push(new MenuLink('Sessions', this.hwType + '/sessions?item_id=' + this.itemId, 'sessions'));
    menuItems.push(new MenuLink('Latches', this.hwType + '/latches?item_id=' + this.itemId, 'latches'));
    menuItems.push(new MenuLink('Locks', this.hwType + '/locks?item_id=' + this.itemId, 'locks'));
    menuItems.push(new MenuLink('Wait events', this.hwType + '/wait-events?item_id=' + this.itemId, 'wait-events'));

    let subsystems = [{
      subsystem: "db",
      folder: SqlserverDbsFolder
    }];

    for (let childSubsystem of subsystems) {
      let childSubsystemItems = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: childSubsystem.subsystem,
          updatedAt: MoreThanOrEqual(new Date(new Date().valueOf() - ((1000 * 60 * 60) / 2)))
        }
      });
      if (childSubsystemItems !== null) {
        let path = this.hwType + '/dbs' + (this.itemId !== null ? '?ids=' + this.itemId : '');
        menuItems.push(new MenuFolder("Instances", path, this.hwType, childSubsystem.subsystem.toLowerCase(), this.itemId, childSubsystem.folder));
      }
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class SqlserverChildSubsystemFolder extends SqlserverSubsystemFolder {
  subsystem: string;
  itemId: string;

  // pages: items
  async getChildren() {
    let menuItems = [];

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        updatedAt: MoreThanOrEqual(new Date(new Date().valueOf() - ((1000 * 60 * 60) / 2)))
      }
    });
    if (this.itemId) {
      let parentChildren = await this.itemRelationsRepository.find({ where: { parent: this.itemId.toString() } });
      let childrenIds = parentChildren.map((relation) => relation.child);
      //console.log("PARENTS for " + this.itemId + "(" + typeof(this.itemId ) + ") are " + parentChildren);
      for (let item of items) {
        if (childrenIds.includes(item.item_id)) {
          let path = this.hwType + '/' + this.subsystem + '?item_id=' + item.item_id;
          menuItems.push(new MenuLink(item.label, path, this.subsystem, item.item_id));
        }
      }
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class SqlserverDbsFolder extends SqlserverSubsystemFolder {
  subsystem: string = 'db';
  itemId: string;

  // pages: items
  async getChildren() {
    let menuItems = [];

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        updatedAt: MoreThanOrEqual(new Date(new Date().valueOf() - ((1000 * 60 * 60) / 2)))
      }
    });
    if (this.itemId) {
      let parentChildren = await this.itemRelationsRepository.find({ where: { parent: this.itemId.toString() } });
      let childrenIds = parentChildren.map((relation) => relation.child);
      //console.log("PARENTS for " + this.itemId + "(" + typeof(this.itemId ) + ") are " + parentChildren);
      items.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
      for (let item of items) {
        if (childrenIds.includes(item.item_id)) {
          let path = this.hwType + '/' + this.subsystem + '?ids=' + item.item_id;
          menuItems.push(new MenuFolder(item.label, path, this.hwType, this.subsystem, item.item_id, SqlserverDbFolder));
        }
      }
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class SqlserverDbFolder extends SqlserverSubsystemFolder {
  subsystem: string = 'db';

  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Capacity', this.hwType + '/capacity?item_id=' + this.itemId, 'capacity'));
    menuItems.push(new MenuLink('IO', this.hwType + '/io?item_id=' + this.itemId, 'io'));
    menuItems.push(new MenuLink('Data', this.hwType + '/Data?item_id=' + this.itemId, 'data'));
    menuItems.push(new MenuLink('Latency', this.hwType + '/latency?item_id=' + this.itemId, 'latency'));
    menuItems.push(new MenuLink('SQL query', this.hwType + '/sql-query?item_id=' + this.itemId, 'sql-query'));
    menuItems.push(new MenuLink('Ratio', this.hwType + '/ratio?item_id=' + this.itemId, 'ratio'));

    this.children = menuItems;
    return menuItems;
  }
}

export class SqlserverPage extends AbstractPage {
  hwType: string = 'sqlserver';
  rootFolder: Newable<AbstractFolder> = SqlserverRootFolder;
}

export abstract class SqlserverSingleItemPage extends SqlserverPage {
  subsystem: string;
  itemId: string;
  parentSubsystem: string = 'sqlsfolder';
  parentId: string;
  withItemId = true;
}
export class SqlserverTotalPage extends SqlserverSingleItemPage {
  subsystem = 'db';
  title: string = 'Total';

  async getPage() {
    let title = 'Total';
    let tabs: Tab[] = [];

    const clusters = await this.objectItemsRepository.find({ where: { hw_type: HwTypeKey.SQLSERVER, subsystem: "sqlsfolder" } });

    const clusterTabs = new TabFactory(ClassKey.DATABASE, HwTypeKey.SQLSERVER, "sqlsfolder", clusters.map(i => i.item_id));
    clusterTabs.addTab("Sessions", [
      { metric: 'UserConnections', default: MPDefault.LINE },
    ], undefined, undefined, true);
    clusterTabs.addTab("Deadlocks", [
      { metric: 'NumberofDeadlockssec', default: MPDefault.LINE },
    ], undefined, undefined, true);

    const instances = await this.objectItemsRepository.find({ where: { hw_type: HwTypeKey.SQLSERVER, subsystem: "db" } });

    const instanceTabs = new TabFactory(ClassKey.DATABASE, HwTypeKey.SQLSERVER, "db", instances.map(i => i.item_id));
    instanceTabs.addTab("IO", [
      { metric: 'io_total', default: MPDefault.LINE },
    ], undefined, { label: "Alias", subsystem: "sqlsfolder" }, true);
    instanceTabs.addTab("Data", [
      { metric: 'data_total', default: MPDefault.LINE },
    ], undefined, { label: "Alias", subsystem: "sqlsfolder" }, true);
    instanceTabs.addTab("Used", [
      { metric: 'used', default: MPDefault.LINE },
    ], undefined, { label: "Alias", subsystem: "sqlsfolder" }, true);
    instanceTabs.addTab("Transactions", [
      { metric: 'Transactionssec', default: MPDefault.LINE },
    ], undefined, { label: "Alias", subsystem: "sqlsfolder" }, true);
    instanceTabs.addTab("Ratio", [
      { metric: 'CacheHitRatio', default: MPDefault.LINE },
      { metric: 'Buffercachehitratio', default: MPDefault.LINE },
      { metric: 'LogCacheHitRatio', default: MPDefault.LINE },
    ], undefined, { label: "Alias", subsystem: "sqlsfolder" }, true);


    this.page = new Page(title, tabs.concat(...instanceTabs.getTabs(), ...clusterTabs.getTabs()));
    return this.page;
  }
}

export class SqlserverSummaryPage extends SqlserverSingleItemPage {
  subsystem = 'db';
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

export class SqlserverConfigurationPage extends SqlserverSingleItemPage {
  title: string = 'Configuration';

  async getPage() {
    let title = 'Configuration';

    const itemsPropertiesRepository = getDataSource().getRepository(ItemProperty);

    let tabs: Tab[] = [];
    let tableType = 'main';
    let id = this.itemId;
    // Server
    //    let serverTable = new Table()
    //      .addHeader({ value: "shared buffers", property: "shared_buffers" })
    //      .addHeader({ value: "work mem", property: "work_mem" })
    //      .addHeader({ value: "max connections", property: "max_connections" })
    //      .addHeader({ value: "temp buffers", property: "temp_buffers" })
    //      .addHeader({ value: "maintenance mem", property: "maintenance_work_mem" })
    //      .addHeader({ value: "autovacuum mem", property: "autovacuum_work_mem" })
    //      .addHeader({ value: "wal buffers", property: "wal_buffers" })
    //      .addHeader({ value: "effective cache size", property: "effective_cache_size" })
    //      .addHeader({ value: "random page cost", property: "random_page_cost" })
    //      .addHeader({ value: "min wal size", property: "min_wal_size" })
    //      .addHeader({ value: "max wal size", property: "max_wal_size" })
    //      .addHeader({ value: "wal sync method", property: "wal_sync_method" })
    //      .addHeader({ value: "wal buffers", property: "wal_buffers" });

    // let tableRes = await createQueryBuilder()
    // .select('*')
    // .from('item_properties', 'ItemProperties')
    // .where('item_id = :item_id', { item_id: id })
    // .andWhere('property_name = :property_name', { property_name: tableType })
    // .getRawOne();

    //  let tableRes = await itemsPropertiesRepository.findOne({item_id:id, property_name: tableType});
    //
    //  for (const item of JSON.parse(tableRes.property_value)) {
    //    let row = [];
    //    for (const [key, value] of Object.entries(item)) {
    //      row.push({
    //        order: dict.findIndex(d => d === key),
    //        value: value
    //      })
    //    }
    //    row.sort((a,b) => a['order'] - b['order']);
    //    console.log(row);
    //    serverTable.addRow(row);
    //  }

    //console.log(tableRes);
    /*
    for (const item of JSON.parse(tableRes.property_value)) {
      serverTable.addRow([
        {
          order: 0,
          value: item['Size']
        },
        {
          order: 1,
          value: item['Type']
        },
        {
          order: 2,
          value: item['name']
        },
        {
          order: 3,
          value: item['Pages']
        },
        {
          order: 4,
          value: item['Rows']
        },
        {
          order: 5,
          value: item['Namespace']
        },
      ]);
    }
*/

    //this.parentId = parent['parent'];

    //const servers = await this.objectItemsRepository.find({ hw_type: 'sqlserver', subsystem: 'DB' });
    //for (const server of servers) {
    //  await serverTable.addPropertiesItem(server.item_id);
    //}
    const dict = {
      'host_platform': 'Platform',
      'host_release': 'Release',
      'host_distribution': 'Distribution',
      'physical_memory': 'Physical memory\n[GiB]',
      'virtual_memory': 'Virtual memory\n[GiB]',
      'max_workers_count': 'Max workers',
      'softnuma_configuration': 'Softnuma configuration',
      'socket_count': 'Sockets',
      'cpu_count': 'CPUs',
      'numa_node_count': 'Numa node count',
      'cores_per_socket': 'Cores per socket',
      'hyperthread_ratio': 'Hyperthread ratio',
      'max degree of parallelism': 'Max degree of parallelism',
      'remote access': 'Remote access',
      'remote data archive': 'Remote data archive',
    };

    let serverTable = await gen_table('main', id, dict);
    tabs.push({
      title: 'Configuration',
      content: [serverTable.generateBox()],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class SqlserverMemoryPage extends SqlserverSingleItemPage {
  subsystem = 'sqlsfolder';
  title: string = '';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.SQLSERVER, "sqlsfolder", [this.itemId]);
    tabFactory.addTab('Memory', [
      { metric: 'FreeMemory', color: Color.sqlServer.metric.memory.free, default: MPDefault.LINE },
      { metric: 'TotalServerMemory', color: Color.sqlServer.metric.memory.total, default: MPDefault.LINE },
      { metric: 'TargetServerMemory', color: Color.sqlServer.metric.memory.target, default: MPDefault.LINE },
      { metric: 'ReservedServerMemory', color: Color.sqlServer.metric.memory.reserved, default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class SqlserverBuffersPage extends SqlserverSingleItemPage {
  subsystem = 'sqlsfolder';
  title: string = '';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.SQLSERVER, "sqlsfolder", [this.itemId]);
    tabFactory.addTab('Buffer', [
      { metric: 'Backgroundwriterpagessec', color: Color.sqlServer.metric.buffer.background, default: MPDefault.LINE },
      { metric: 'Checkpointpagessec', color: Color.sqlServer.metric.buffer.checkpoint, default: MPDefault.LINE },
      { metric: 'Lazywritessec', color: Color.sqlServer.metric.buffer.lazy, default: MPDefault.LINE },
    ]);
    tabFactory.addTab('Readahead', [
      { metric: 'Readaheadpagessec', color: Color.sqlServer.metric.readahead.pages, default: MPDefault.LINE },
      { metric: 'Readaheadtimesec', color: Color.sqlServer.metric.readahead.times, default: MPDefault.LINE },
    ]);
    tabFactory.addTab('Page RW', [
      { metric: 'Pagereadssec', color: Color.sqlServer.metric.pageRW.reads, default: MPDefault.LINE },
      { metric: 'Pagewritessec', color: Color.sqlServer.metric.pageRW.writes, default: MPDefault.LINE },
    ]);
    tabFactory.addTab('Page', [
      { metric: 'Pagelifeexpectancy', color: Color.sqlServer.metric.page.life, default: MPDefault.LINE },
      { metric: 'Databasepages', color: Color.sqlServer.metric.page.database, default: MPDefault.LINE },
      { metric: 'Extensionallocatedpages', color: Color.sqlServer.metric.page.allocated, default: MPDefault.LINE },
      { metric: 'Extensionfreepages', color: Color.sqlServer.metric.page.free, default: MPDefault.LINE },
      { metric: 'Targetpages', color: Color.sqlServer.metric.page.target, default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class SqlserverSessionsPage extends SqlserverSingleItemPage {
  subsystem = 'sqlsfolder';
  title: string = 'Sessions';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.SQLSERVER, "sqlsfolder", [this.itemId]);
    tabFactory.addTab('Sessions', [
      { metric: 'UserConnections', color: Color.sqlServer.metric.sessions.user, default: MPDefault.LINE },
      { metric: 'ConnectionResetsec', color: Color.sqlServer.metric.sessions.reset, default: MPDefault.LINE },
      { metric: 'Loginssec', color: Color.sqlServer.metric.sessions.logins, default: MPDefault.LINE },
      { metric: 'Logoutssec', color: Color.sqlServer.metric.sessions.logouts, default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class SqlserverLatchesPage extends SqlserverSingleItemPage {
  subsystem = 'sqlsfolder';
  title: string = '';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.SQLSERVER, "sqlsfolder", [this.itemId]);
    tabFactory.addTab('IO', [
      { metric: 'PAGEIOLATCH_DT', color: Color.sqlServer.metric.latch.io.dt, default: MPDefault.LINE },
      { metric: 'PAGEIOLATCH_EX', color: Color.sqlServer.metric.latch.io.ex, default: MPDefault.LINE },
      { metric: 'PAGEIOLATCH_KP', color: Color.sqlServer.metric.latch.io.kp, default: MPDefault.LINE },
      { metric: 'PAGEIOLATCH_NL', color: Color.sqlServer.metric.latch.io.nl, default: MPDefault.LINE },
      { metric: 'PAGEIOLATCH_SH', color: Color.sqlServer.metric.latch.io.sh, default: MPDefault.LINE },
      { metric: 'PAGEIOLATCH_UP', color: Color.sqlServer.metric.latch.io.up, default: MPDefault.LINE },
    ]);
    tabFactory.addTab('Buffer', [
      { metric: 'PAGELATCH_DT', color: Color.sqlServer.metric.latch.buffer.dt, default: MPDefault.LINE },
      { metric: 'PAGELATCH_EX', color: Color.sqlServer.metric.latch.buffer.ex, default: MPDefault.LINE },
      { metric: 'PAGELATCH_KP', color: Color.sqlServer.metric.latch.buffer.kp, default: MPDefault.LINE },
      { metric: 'PAGELATCH_NL', color: Color.sqlServer.metric.latch.buffer.nl, default: MPDefault.LINE },
      { metric: 'PAGELATCH_SH', color: Color.sqlServer.metric.latch.buffer.sh, default: MPDefault.LINE },
      { metric: 'PAGELATCH_UP', color: Color.sqlServer.metric.latch.buffer.up, default: MPDefault.LINE },
    ]);
    tabFactory.addTab('Non-Buffer', [
      { metric: 'LATCH_DT', color: Color.sqlServer.metric.latch.nonBuffer.dt, default: MPDefault.LINE },
      { metric: 'LATCH_EX', color: Color.sqlServer.metric.latch.nonBuffer.ex, default: MPDefault.LINE },
      { metric: 'LATCH_KP', color: Color.sqlServer.metric.latch.nonBuffer.kp, default: MPDefault.LINE },
      { metric: 'LATCH_NL', color: Color.sqlServer.metric.latch.nonBuffer.nl, default: MPDefault.LINE },
      { metric: 'LATCH_SH', color: Color.sqlServer.metric.latch.nonBuffer.sh, default: MPDefault.LINE },
      { metric: 'LATCH_UP', color: Color.sqlServer.metric.latch.nonBuffer.up, default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class SqlserverWaiteventsPage extends SqlserverSingleItemPage {
  subsystem = 'sqlsfolder';
  title: string = 'Wait events';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.SQLSERVER, "sqlsfolder", [this.itemId]);
    tabFactory.addTab('Events', [
      { metric: 'RS_SM_QUERY_CMPL', color: Color.sqlServer.metric.waitEvents.events.queryCompletion, default: MPDefault.LINE },
      { metric: 'SOS_SCHEDULER_YIELD', color: Color.sqlServer.metric.waitEvents.events.schedulerYield, default: MPDefault.LINE },
      { metric: 'ASYNC_NETWORK_IO', color: Color.sqlServer.metric.waitEvents.events.asyncNetworkIo, default: MPDefault.LINE },
      { metric: 'MSQL_XP', color: Color.sqlServer.metric.waitEvents.events.msqlXp, default: MPDefault.LINE },
      { metric: 'EXECSYNC', color: Color.sqlServer.metric.waitEvents.events.execsync, default: MPDefault.LINE },
      { metric: 'WRITE_COMPLETION', color: Color.sqlServer.metric.waitEvents.events.writeCompletion, default: MPDefault.LINE },
      { metric: 'IO_COMPLETION', color: Color.sqlServer.metric.waitEvents.events.ioCompletion, default: MPDefault.LINE },
      { metric: 'CXPACKET', color: Color.sqlServer.metric.waitEvents.events.cxpacket, default: MPDefault.LINE },
      { metric: 'WRITELOG', color: Color.sqlServer.metric.waitEvents.events.writelog, default: MPDefault.LINE },
      { metric: 'THREADPOOL', color: Color.sqlServer.metric.waitEvents.events.threadpool, default: MPDefault.LINE },
    ]);
    tabFactory.addTab('Lock events', [
      { metric: 'LCK_M_BU', color: Color.sqlServer.metric.waitEvents.locks.bu, default: MPDefault.LINE },
      { metric: 'LCK_M_IS', color: Color.sqlServer.metric.waitEvents.locks.is, default: MPDefault.LINE },
      { metric: 'LCK_M_IU', color: Color.sqlServer.metric.waitEvents.locks.iu, default: MPDefault.LINE },
      { metric: 'LCK_M_IX', color: Color.sqlServer.metric.waitEvents.locks.ix, default: MPDefault.LINE },
      { metric: 'LCK_M_RIn_NL', color: Color.sqlServer.metric.waitEvents.locks.rInNl, default: MPDefault.LINE },
      { metric: 'LCK_M_RIn_S', color: Color.sqlServer.metric.waitEvents.locks.rInS, default: MPDefault.LINE },
      { metric: 'LCK_M_RIn_U', color: Color.sqlServer.metric.waitEvents.locks.rInU, default: MPDefault.LINE },
      { metric: 'LCK_M_RIn_X', color: Color.sqlServer.metric.waitEvents.locks.rInX, default: MPDefault.LINE },
      { metric: 'LCK_M_RS_S', color: Color.sqlServer.metric.waitEvents.locks.rsS, default: MPDefault.LINE },
      { metric: 'LCK_M_RS_U', color: Color.sqlServer.metric.waitEvents.locks.rsU, default: MPDefault.LINE },
      { metric: 'LCK_M_RX_S', color: Color.sqlServer.metric.waitEvents.locks.rxS, default: MPDefault.LINE },
      { metric: 'LCK_M_RX_U', color: Color.sqlServer.metric.waitEvents.locks.rxU, default: MPDefault.LINE },
      { metric: 'LCK_M_RX_X', color: Color.sqlServer.metric.waitEvents.locks.rxX, default: MPDefault.LINE },
      { metric: 'LCK_M_S', color: Color.sqlServer.metric.waitEvents.locks.s, default: MPDefault.LINE },
      { metric: 'LCK_M_SCH_M', color: Color.sqlServer.metric.waitEvents.locks.schM, default: MPDefault.LINE },
      { metric: 'LCK_M_SCH_S', color: Color.sqlServer.metric.waitEvents.locks.schS, default: MPDefault.LINE },
      { metric: 'LCK_M_SIU', color: Color.sqlServer.metric.waitEvents.locks.siu, default: MPDefault.LINE },
      { metric: 'LCK_M_SIX', color: Color.sqlServer.metric.waitEvents.locks.six, default: MPDefault.LINE },
      { metric: 'LCK_M_U', color: Color.sqlServer.metric.waitEvents.locks.u, default: MPDefault.LINE },
      { metric: 'LCK_M_UIX', color: Color.sqlServer.metric.waitEvents.locks.uix, default: MPDefault.LINE },
      { metric: 'LCK_M_X', color: Color.sqlServer.metric.waitEvents.locks.x, default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class SqlserverCapacityPage extends SqlserverSingleItemPage {
  subsystem = 'db';
  title: string = 'Capacity';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.SQLSERVER, "db", [this.itemId]);

    tabFactory.addTab('Size', [
      { metric: 'unused', color: Color.sqlServer.metric.capacity.unused, default: MPDefault.AREA_STACKED },
      { metric: 'used', color: Color.sqlServer.metric.capacity.used, default: MPDefault.AREA_STACKED },
      { metric: 'available', color: Color.sqlServer.metric.capacity.available, default: MPDefault.AREA_STACKED },
      { metric: 'log_space', color: Color.sqlServer.metric.capacity.logSpace, default: MPDefault.AREA_STACKED },
    ]);

    let datafilesTable = {
      'SchemaName': 'Schema',
      'TableName': 'Table',
      'Type': 'Type',
      'TotalSpace': 'Total space\n[MiB]',
      'UsedSpace': 'Used space\n[MiB]',
      'UsedPercent': 'Used\n[%]',
      'rows': 'Rows'
    };

    let serverTable = await gen_table('datafiles2', this.itemId, datafilesTable);
    tabs.push({
      title: 'Relations',
      content: [serverTable.generateBox()],
    });
    let fileTable = {
      'File Group Name': 'Group name',
      'DB File Name': 'Name',
      'File Size': 'Size\n[GiB]',
      'File Path': 'Path'
    };

    serverTable = await gen_table('flgrps', this.itemId, fileTable);
    tabs.push({
      title: 'Filegroups',
      content: [serverTable.generateBox()],
    });

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class SqlserverIoPage extends SqlserverSingleItemPage {
  subsystem = 'db';
  title: string = 'IO';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.SQLSERVER, "db", [this.itemId]);
    tabFactory.addTab('Total', [
      { metric: 'io_total', color: Color.metric.primary, default: MPDefault.LINE },
    ]);
    tabFactory.addTab('Read/Write', [
      { metric: 'io_rd', color: Color.metric.iops.read, default: MPDefault.LINE },
      { metric: 'io_wr', color: Color.metric.iops.write, default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class SqlserverDataPage extends SqlserverSingleItemPage {
  subsystem = 'db';
  title: string = 'Data';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.SQLSERVER, "db", [this.itemId]);
    tabFactory.addTab('Total', [
      { metric: 'data_total', color: Color.metric.primary, default: MPDefault.LINE },
    ]);
    tabFactory.addTab('Read/Write', [
      { metric: 'data_rd', color: Color.metric.data.throughput.read, default: MPDefault.LINE },
      { metric: 'data_wr', color: Color.metric.data.throughput.write, default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class SqlserverTopPage extends SqlserverPage {
  title: string = 'DB TOP';

  async getPage() {
    const top = new Top();
    top.setSubsystem('sqlserver', 'db');
    top.setParentSubsystem('sqlsfolder');
    top.setAcl(this.request);

    const tabs = await top.genTabs();
    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export class SqlserverHealthstatusPage extends SqlserverPage {
  title: string = 'Health Status';

  async getPage() {
    let title = 'Health Status';
    let tabs: Tab[] = [];
    // hs per device
    let healthStatus = await new HealthStatus().setAcl(this.request).useDeviceAliasColumn(true).useLinkToItem(true).useClickableAlias(false).getHsTableBoxByParameters("db", "database", "Instance", "sqlserver");
    tabs.push({
      title: 'Health Status',
      content: [healthStatus],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class SqlserverLatencyPage extends SqlserverSingleItemPage {
  subsystem = 'db';
  title: string = 'Latency';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.SQLSERVER, "db", [this.itemId]);
    tabFactory.addTab('Total', [
      { metric: 'latency_total', color: Color.metric.primary, default: MPDefault.LINE },
    ]);
    tabFactory.addTab('Read/Write', [
      { metric: 'latency_rd', color: Color.metric.data.latency.read, default: MPDefault.LINE },
      { metric: 'latency_wr', color: Color.metric.data.latency.write, default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class SqlserverSqlqueryPage extends SqlserverSingleItemPage {
  subsystem = 'db';
  title: string = 'SQL query';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.SQLSERVER, "db", [this.itemId]);
    tabFactory.addTab('Transactions', [
      { metric: 'Transactions', color: Color.sqlServer.metric.query.transactions.total, default: MPDefault.LINE },
      { metric: 'Transactionssec', color: Color.sqlServer.metric.query.transactions.perSec, default: MPDefault.LINE },
      { metric: 'Trackedtransactionssec', color: Color.sqlServer.metric.query.transactions.trackedPerSec, default: MPDefault.LINE },
      { metric: 'WriteTransactionssec', color: Color.sqlServer.metric.query.transactions.writePerSec, default: MPDefault.LINE },
      { metric: 'ActiveTransactions', color: Color.sqlServer.metric.query.transactions.active, default: MPDefault.LINE },
    ]);
    tabFactory.addTab('Cursors', [
      { metric: 'Activecursors', color: Color.sqlServer.metric.query.cursors.active, default: MPDefault.LINE },
      { metric: 'CursorRequestssec', color: Color.sqlServer.metric.query.cursors.requestsPerSec, default: MPDefault.LINE },
      { metric: 'CachedCursorsCounts', color: Color.sqlServer.metric.query.cursors.cachedCounts, default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class SqlserverLocksPage extends SqlserverSingleItemPage {
  subsystem = 'sqlsfolder';
  title: string = 'Locks';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.SQLSERVER, this.subsystem, [this.itemId]);
    tabFactory.addTab('Locks', [
      { metric: 'LocksRequestssec', color: Color.sqlServer.metric.locks.requestsPerSec, default: MPDefault.LINE },
      { metric: 'LocksWaitssec', color: Color.sqlServer.metric.locks.waitsPerSec, default: MPDefault.LINE },
      { metric: 'LockTimeoutssec', color: Color.sqlServer.metric.locks.timeoutsPerSec, default: MPDefault.LINE },
    ]);

    tabFactory.addTab('Deadlocks', [
      { metric: 'NumberofDeadlockssec', color: Color.metric.primary, default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class SqlserverRatioPage extends SqlserverSingleItemPage {
  subsystem = 'db';
  title: string = 'Ratio';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.SQLSERVER, "db", [this.itemId]);
    tabFactory.addTab('Cache hit', [
      { metric: 'CacheHitRatio', color: Color.metric.primary, default: MPDefault.LINE },
    ]);

    tabFactory.addTab('Buffer cache hit', [
      { metric: 'Buffercachehitratio', color: Color.metric.primary, default: MPDefault.LINE },
    ]);

    tabFactory.addTab('Log cache hit', [
      { metric: 'LogCacheHitRatio', color: Color.metric.primary, default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class SqlserverMetrics {
  static Metric = class extends Metric {
    subsystem: string;
    async init() {
      const metric = MetricsWrapper.getMetric(ClassKey.DATABASE, HwTypeKey.SQLSERVER, this.subsystem, this.metric);
      if (metric) {
        Object.assign(this, metric);
      }
      return this;
    }
  };

  // DB Read
  static BasicDbMetric = class extends SqlserverMetrics.Metric {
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
  static CheckpointMetric = class extends SqlserverMetrics.Metric {
    subsystem: string = 'db';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'buffers_checkpoint';
    order: number = 0;
  };
}

async function gen_table(tableType: string, id: string, dict) {
  const itemsPropertiesRepository = getDataSource().getRepository(ItemProperty);

  // Server
  let serverTable = new Table();
  for (const item in dict) {
    let value = dict[item];
    let properties = {};
    if (value.includes("iB]")) {
      if (value.includes("[MiB]")) {
        value = value.replace('\n[MiB]', '');
        properties = {
          prefix: "Mi",
          unit: "bytes",
          shortcut: "MiB",
          number: true,
        }
      } else {
        value = value.replace('\n[GiB]', '');
        properties = {
          prefix: "Gi",
          unit: "bytes",
          shortcut: "GiB",
          number: true,
        }
      }
    }
    serverTable.addHeader({ property: value, value: value, ...properties });
  }

  let rawProperties = Object.keys(dict);
  let tableRes = await itemsPropertiesRepository.findOneBy({ item_id: id, property_name: tableType });
  if (tableRes) {
    let wholeStuff = JSON.parse(tableRes.property_value);
    for (const dbRow of wholeStuff) {
      let row = [];
      for (const rawHeader of rawProperties) {
        let value = dbRow[rawHeader] ? dbRow[rawHeader] : "";
        row.push({
          value: value,
        });
      }
      serverTable.addRow(row);
    }

    return serverTable;
  } else {
    let row = [];
    row.push({
      order: 1,
      value: "value",
    });
    return serverTable.addRow(row);
  }
  //console.log(serverTable);
}

async function getInstances(item_id: string) {
  let itemRelationsRepository = getDataSource().getRepository(ItemRelation);

  let items = [];

  let itemRelations = await itemRelationsRepository.find({
    where: {
      parent: item_id,
      updatedAt: MoreThanOrEqual(new Date(new Date().valueOf() - ((1000 * 60 * 60) / 2)))
    }
  });
  for (let relation of itemRelations) {
    items.push(relation.child);
  }

  return items;
}

export class SqlserverOsagentPage extends SqlserverSingleItemPage {
  async getPage() {
    const agent = await getDatabaseAgent(this.itemId);
    const agentPage = new LinuxServerPage(agent?.item_id ?? null, this.request);
    return agentPage.getPage();
  }
}

async function overviewBody(interval: 'day' | 'week' | 'month' | 'year', uuids: string[], subsystem: string) {
  return {
    type: BOX_TYPE.MultiGraphBox,
    graphs: [
      {
        metrics: [
          await new SqlserverMetrics.BasicDbMetric('io_total', CHART_TYPE.line, subsystem, false, 0).init()
        ],
        uuids: uuids,
        interval: interval,
        aggregated: true,
      },
      {
        type: BOX_TYPE.MultiGraphBox,
        metrics: [
          await new SqlserverMetrics.BasicDbMetric('data_total', CHART_TYPE.line, subsystem, false, 0).init()
        ],
        uuids: uuids,
        interval: interval,
        aggregated: true,
      },
      {
        type: BOX_TYPE.MultiGraphBox,
        metrics: [
          await new SqlserverMetrics.BasicDbMetric('used', CHART_TYPE.line, subsystem, false, 0).init(),
        ],
        uuids: uuids,
        interval: interval,
        aggregated: true,
      },
      {
        type: BOX_TYPE.MultiGraphBox,
        metrics: [
          await new SqlserverMetrics.BasicDbMetric('Transactionssec', CHART_TYPE.line, subsystem, false, 0).init(),
        ],
        uuids: uuids,
        interval: interval,
        aggregated: true,
      },
      {
        type: BOX_TYPE.MultiGraphBox,
        metrics: [await new SqlserverMetrics.BasicDbMetric('NumberofDeadlockssec', CHART_TYPE.line, subsystem, false, 0).init()],
        uuids: uuids,
        interval: interval,
        aggregated: true,
      }
    ],
  } as MultiGraphBox<GraphBaseInterval>;
}