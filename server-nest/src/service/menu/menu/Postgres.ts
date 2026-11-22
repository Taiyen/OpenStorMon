import { BOX_TYPE, CHART_TYPE, GRAPH_INTERVAL } from '@const/pageResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@dto/menuResponse.dto';
import { ChartType, GraphBaseInterval, Metric, MultiGraphBox, Page, Tab } from '@dto/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemProperty } from '@entity/itemProperty.entity';
import { ItemRelation } from '@entity/itemRelation.entity';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants'; import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { HealthStatus } from './HealthStatus';
import { Table } from './Table';
import { Top } from './Top';
import { MoreThanOrEqual } from 'typeorm';
import { AbstractFolder, AbstractPage } from './AbstractMenu';
import { Color } from '@const/color.constants';
import { MPDefault, TabFactory } from './TabFactory';
import { Summary } from './Summary';
import { getDatabaseAgent, LinuxServerPage } from './Linux';

// menu folders
export class PostgresFolder extends AbstractFolder {
  hwType: string = 'postgres';
}

export class PostgresSubsystemFolder extends PostgresFolder {
  subsystem: string;
  itemId: string;

  constructor(itemId?: string) {
    super();
    if (itemId !== null) {
      this.itemId = itemId;
    }
  }
}

export class PostgresRootFolder extends PostgresFolder {
  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Total', this.hwType + '/total', 'total'));
    menuItems.push(new MenuLink('Health Status', this.hwType + '/health-status', 'health-status'));
    menuItems.push(new MenuLink('DB TOP', this.hwType + '/top', 'top'));

    let subsystem_server = 'dbfolders';
    let servers = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: subsystem_server,
    });

    servers.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    for (let item of servers) {
      let path = this.hwType + '/' + subsystem_server + '?ids=' + item.item_id;
      menuItems.push(new MenuFolder(item.label, path, this.hwType, subsystem_server, item.item_id, PostgresDbfoldersFolder));
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class PostgresDbfoldersFolder extends PostgresSubsystemFolder {
  subsystem: string = 'dbfolders';

  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Summary', this.hwType + '/summary?item_id=' + this.itemId, 'summary', this.itemId, true));

    if (await getDatabaseAgent(this.itemId)) {
       menuItems.push(new MenuLink('OS Agent', this.hwType + '/os-agent?item_id=' + this.itemId, 'os-agent', this.itemId));
    }

    menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration?item_id=' + this.itemId, 'configuration', this.itemId));
    menuItems.push(new MenuLink('BG writer', this.hwType + '/bg-writer?item_id=' + this.itemId, 'bg-writer', this.itemId));
    menuItems.push(new MenuLink('DB Health', this.hwType + '/db-health?item_id=' + this.itemId, 'db-health', this.itemId));

    let subsystems = [{
      subsystem: 'db',
      folder: PostgresDbsFolder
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
        menuItems.push(new MenuFolder("Instances", path, this.hwType, childSubsystem.subsystem, this.itemId, childSubsystem.folder));
      }
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class PostgresDbsFolder extends PostgresSubsystemFolder {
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
      //console.log("PARENTS for " + this.itemId + "(" + typeof(this.itemId ) + ") are " + parentChildren);\
      items.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
      for (let item of items) {
        if (childrenIds.includes(item.item_id)) {
          let path = this.hwType + '/' + this.subsystem + '?ids=' + item.item_id;
          menuItems.push(new MenuFolder(item.label, path, this.hwType, this.subsystem, item.item_id, PostgresDbFolder));
        }
      }
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class PostgresDbFolder extends PostgresSubsystemFolder {
  subsystem: string = 'db';

  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Size', this.hwType + '/size?item_id=' + this.itemId, 'size', this.itemId));
    menuItems.push(new MenuLink('Throughput', this.hwType + '/throughput?item_id=' + this.itemId, 'throughput', this.itemId));
    menuItems.push(new MenuLink('Sessions', this.hwType + '/sessions?item_id=' + this.itemId, 'sessions', this.itemId));
    menuItems.push(new MenuLink('Locks', this.hwType + '/locks?item_id=' + this.itemId, 'locks', this.itemId));
    menuItems.push(new MenuLink('SQL query', this.hwType + '/sql-query?item_id=' + this.itemId, 'sql-query', this.itemId));
    menuItems.push(new MenuLink('Wait events', this.hwType + '/wait-events?item_id=' + this.itemId, 'wait-events', this.itemId));
    menuItems.push(new MenuLink('Ratio', this.hwType + '/ratio?item_id=' + this.itemId, 'ratio', this.itemId));

    this.children = menuItems;

    return menuItems;
  }
}

export class PostgresPage extends AbstractPage {
  hwType: string = 'postgres';
  rootFolder: Newable<AbstractFolder> = PostgresRootFolder;
}

export abstract class PostgresSingleItemPage extends PostgresPage {
  subsystem: string;
  parentSubsystem: string = 'dbfolders';
  parentId: string;
  withItemId: boolean = true;
}

export class PostgresSummaryPage extends PostgresSingleItemPage {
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

export class PostgresOsagentPage extends PostgresSingleItemPage {
  async getPage() {
    const agent = await getDatabaseAgent(this.itemId);
    const agentPage = new LinuxServerPage(agent?.item_id ?? null, this.request);
    return agentPage.getPage();
  }
}

export class PostgresConfigurationPage extends PostgresSingleItemPage {
  title: string = 'Configuration';

  async getPage() {
    let title = 'Configuration';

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

    //const servers = await this.objectItemsRepository.find({ hw_type: 'POSTGRES', subsystem: 'DB' });
    //for (const server of servers) {
    //  await serverTable.addPropertiesItem(server.item_id);

    let serverTable = await gen_table('main', id, {
      'shared_buffers': 'Shared buffers',
      'work_mem': 'Work memory ',
      'max_connections': 'Max connections',
      'temp_buffers': 'Temp buffers',
      'maintenance_work_mem': 'Maintenance work mem',
      'autovacuum_work_mem': 'Autovacuum work mem',
      'wal_buffers': 'WAL buffers',
      'effective_cache_size': 'Effective cache size',
      'random_page_cost': 'Random page cost',
      'min_wal_size': 'Min WAL size',
      'max_wal_size': 'Max WAL size',
      'wal_sync_method': 'WAL sync method',
    });

    tabs.push({
      title: 'Configuration',
      content: [serverTable.generatePivotBox()],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PostgresTotalPage extends PostgresSingleItemPage {
  subsystem = 'db';
  title: string = 'Total';

  async getPage() {
    let title = 'Total';
    let tabs: Tab[] = [];

    const instances = await this.objectItemsRepository.find({ where: { hw_type: HwTypeKey.POSTGRES, subsystem: "db" } });

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.POSTGRES, "db", instances.map(i => i.item_id));
    tabFactory.addTab("Sessions", [
      { metric: 'active', default: MPDefault.LINE },
      { metric: 'idle', default: MPDefault.LINE },
      { metric: 'idleintransaction', default: MPDefault.LINE },
    ], { parent: { label: "Alias", subsystem: "dbfolders" }, setAggregated: true });
    tabFactory.addTab("Size", [
      { metric: 'size', default: MPDefault.LINE },
    ], { parent: { label: "Alias", subsystem: "dbfolders" }, setAggregated: true });
    tabFactory.addTab("Blocks", [
      { metric: 'blksread', default: MPDefault.LINE },
    ], { parent: { label: "Alias", subsystem: "dbfolders" }, setAggregated: true });
    tabFactory.addTab("Rollbacks", [
      { metric: 'xactrollback', default: MPDefault.LINE },
    ], { parent: { label: "Alias", subsystem: "dbfolders" }, setAggregated: true });
    tabFactory.addTab("Commits", [
      { metric: 'xactcommit', default: MPDefault.LINE },
    ], { parent: { label: "Alias", subsystem: "dbfolders" }, setAggregated: true });
    tabFactory.addTab("Ratio", [
      { metric: 'cachehitratio', default: MPDefault.LINE },
      { metric: 'commitratio', default: MPDefault.LINE },
    ], { parent: { label: "Alias", subsystem: "dbfolders" }, setAggregated: true });


    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class PostgresBgwriterPage extends PostgresSingleItemPage {
  subsystem = 'dbfolders';
  title: string = 'BG Writer';

  async getPage() {
    let title = 'BG Writer';
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.POSTGRES, "dbfolders", [this.itemId]);
    tabFactory.addTab("Buffers", [
      { metric: 'bufferscheckpoint', default: MPDefault.LINE },
      { metric: 'buffersbackend', default: MPDefault.LINE },
      { metric: 'buffersclean', default: MPDefault.LINE }
    ]);
    tabFactory.addTab("Checkpoints", [
      { metric: "checkpointsreq", default: MPDefault.LINE },
      { metric: "checkpointstimed", default: MPDefault.LINE }
    ]);
    tabFactory.addTab("Checkpoint time", [
      { metric: "checkpointwritetime", default: MPDefault.LINE },
      { metric: "checkpointsynctime", default: MPDefault.LINE }
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class PostgresDbhealthPage extends PostgresSingleItemPage {
  subsystem = 'dbfolders';
  title: string = 'DB Health';

  async getPage() {
    let title = 'DB Health';
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.POSTGRES, "dbfolders", [this.itemId]);
    tabFactory.addTab("Wraparound", [
      { metric: 'frozenxidage', default: MPDefault.LINE },
    ]);
    tabFactory.addTab("WAL retention", [
      { metric: 'slotretainedbytes', default: MPDefault.LINE },
    ]);
    tabFactory.addTab("Replication & archiver", [
      { metric: 'inactiveslots', default: MPDefault.LINE },
      { metric: 'archiverfailedcount', default: MPDefault.LINE },
    ]);
    tabFactory.addTab("Prepared transactions", [
      { metric: 'oldestpreparedage', default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class PostgresSizePage extends PostgresSingleItemPage {
  subsystem = 'db';
  title: string = 'DB Size';

  async getPage() {
    let title = 'DB Size';
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.POSTGRES, "db", [this.itemId]);
    tabFactory.addTab(title, [
      { metric: 'size', color: Color.metric.primary, default: MPDefault.LINE },
    ]);

    let tableType = 'relations';
    let id = this.itemId;

    let serverTable = await gen_table(tableType, id, {
      'Namespace': 'Namespace',
      'Name': 'Name',
      'Type': 'Type',
      'Size': 'Size\n[GiB]',
      'Pages': 'Pages',
      'Rows': 'Rows',
      'Dead tuples': 'Dead tuples'
    });

    tabs.push({
      title: 'Relations',
      content: [serverTable.generateBox()],
    });

    let deadTuplesTable = await gen_table('deadtuples', id, {
      'Namespace': 'Namespace',
      'Name': 'Name',
      'Dead tuples': 'Dead tuples',
      'Live tuples': 'Live tuples',
      'Last vacuum': 'Last vacuum'
    }, 2, true);

    tabs.push({
      title: 'Dead tuples',
      content: [deadTuplesTable.generateBox()],
    });

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class PostgresThroughputPage extends PostgresSingleItemPage {
  subsystem = 'db';
  title: string = 'Throughput';

  async getPage() {
    let title = 'Throughput';
    let tabs: Tab[] = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.POSTGRES, "db", [this.itemId]);
    tabFactory.addTab('Blocks', [
      { metric: 'blkshit', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'blksread', color: Color.metric.secondary, default: MPDefault.LINE },
    ]);
    tabFactory.addTab('Tuples', [
      { metric: 'tupupdated', color: Color.metric.secondary, default: MPDefault.LINE },
      { metric: 'tupinserted', color: Color.metric.tertiary, default: MPDefault.LINE },
      { metric: 'tupdeleted', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'tupreturned', color: Color.metric.extended.first, default: MPDefault.LINE },
      { metric: 'tupfetched', color: Color.metric.extended.second, default: MPDefault.LINE },
    ]);
    tabFactory.addTab('Temp', [
      { metric: 'tempfiles', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'tempbytes', color: Color.metric.secondary, default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class PostgresSessionsPage extends PostgresSingleItemPage {
  subsystem = 'db';
  title: string = 'Sessions';
  //KOLORLESS
  async getPage() {
    let title = 'Sessions';
    let tabs: Tab[] = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.POSTGRES, "db", [this.itemId]);
    tabFactory.addTab('Sessions', [
      { metric: 'active', default: MPDefault.AREA_STACKED },
      { metric: 'idle', default: MPDefault.AREA_STACKED },
      { metric: 'idleintransaction', default: MPDefault.AREA_STACKED },
      { metric: 'idleintransactionaborted', default: MPDefault.AREA_STACKED },
      { metric: 'fastpathfunctioncall', default: MPDefault.AREA_STACKED },
      { metric: 'disabled', default: MPDefault.AREA_STACKED },
    ]);


    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class PostgresLocksPage extends PostgresSingleItemPage {
  subsystem = 'db';
  title: string = 'Locks';

  async getPage() {
    let title = 'Locks';
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.POSTGRES, "db", [this.itemId]);
    tabFactory.addTab('Held', [
      { metric: 'hrelation', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'hextend', color: Color.metric.tertiary, default: MPDefault.LINE },
      { metric: 'hpage', color: Color.metric.secondary, default: MPDefault.LINE },
      { metric: 'htuple', color: Color.metric.extended.first, default: MPDefault.LINE },
      { metric: 'hobject', color: Color.metric.extended.second, default: MPDefault.LINE },
      { metric: 'huserlock', color: Color.metric.extended.third, default: MPDefault.LINE },
    ]);
    tabFactory.addTab('Awaited', [
      { metric: 'arelation', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'aextend', color: Color.metric.tertiary, default: MPDefault.LINE },
      { metric: 'apage', color: Color.metric.secondary, default: MPDefault.LINE },
      { metric: 'atuple', color: Color.metric.extended.first, default: MPDefault.LINE },
      { metric: 'aobject', color: Color.metric.extended.second, default: MPDefault.LINE },
      { metric: 'auserlock', color: Color.metric.extended.third, default: MPDefault.LINE },
    ]);
    tabFactory.addTab('Deadlocks', [
      { metric: 'deadlocks', color: Color.metric.primary, default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class PostgresSqlqueryPage extends PostgresSingleItemPage {
  subsystem = 'db';
  title: string = 'SQL query';

  async getPage() {
    let title = 'SQL query';
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.POSTGRES, "db", [this.itemId]);
    tabFactory.addTab('User', [
      { metric: 'xactcommit', color: Color.metric.primary, default: MPDefault.AREA_STACKED },
      { metric: 'xactrollback', color: Color.metric.secondary, default: MPDefault.AREA_STACKED },
    ]);
    tabFactory.addTab('Cursors', [
      { metric: 'cursors', color: Color.metric.primary, default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class PostgresWaiteventsPage extends PostgresSingleItemPage {
  subsystem = 'db';
  title: string = 'Wait events';

  async getPage() {
    let title = 'Wait events';
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.POSTGRES, "db", [this.itemId]);
    tabFactory.addTab('Type', [
      { metric: 'LWLockNamed', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'LWLockTranche', color: Color.metric.tertiary, default: MPDefault.LINE },
      { metric: 'Lock', color: Color.metric.secondary, default: MPDefault.LINE },
      { metric: 'BufferPin', color: Color.metric.extended.first, default: MPDefault.LINE },
    ]);
    tabFactory.addTab('LWLockNamed', [
      { metric: 'ShmemIndexLock', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'XidGenLock', color: Color.metric.tertiary, default: MPDefault.LINE },
      { metric: 'ProcArrayLock', color: Color.metric.secondary, default: MPDefault.LINE },
      { metric: 'WALBufMappingLock', color: Color.metric.extended.first, default: MPDefault.LINE },
      { metric: 'WALWriteLock', color: Color.metric.extended.second, default: MPDefault.LINE },
      { metric: 'ControlFileLock', color: Color.metric.extended.third, default: MPDefault.LINE },
      { metric: 'CheckpointLock', color: Color.metric.extended.fourth, default: MPDefault.LINE },
      { metric: 'RelCacheInitLock', color: Color.metric.extended.fifth, default: MPDefault.LINE },
      { metric: 'CheckpointerCommLock', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'TablespaceCreateLock', color: Color.metric.tertiary, default: MPDefault.LINE },
      { metric: 'AddinShmemInitLock', color: Color.metric.secondary, default: MPDefault.LINE },
      { metric: 'AutovacuumLock', color: Color.metric.extended.first, default: MPDefault.LINE },
      { metric: 'AutovacuumScheduleLock', color: Color.metric.extended.second, default: MPDefault.LINE },
      { metric: 'SyncScanLock', color: Color.metric.extended.third, default: MPDefault.LINE },
      { metric: 'RelationMappingLock', color: Color.metric.extended.fourth, default: MPDefault.LINE },
      { metric: 'AsyncCtlLock', color: Color.metric.extended.fifth, default: MPDefault.LINE },
      { metric: 'SerializableFinishedListLock', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'SerializablePredicateLockListLock', color: Color.metric.tertiary, default: MPDefault.LINE },
      { metric: 'OldSerXidLock', color: Color.metric.secondary, default: MPDefault.LINE },
      { metric: 'BackgroundWorkerLock', color: Color.metric.extended.first, default: MPDefault.LINE },
      { metric: 'ReplicationSlotAllocationLock', color: Color.metric.extended.second, default: MPDefault.LINE },
      { metric: 'CommitTsLock', color: Color.metric.extended.third, default: MPDefault.LINE },
      { metric: 'ReplicationOriginLock', color: Color.metric.extended.fourth, default: MPDefault.LINE },
      { metric: 'MultiXactTruncationLock', color: Color.metric.extended.fifth, default: MPDefault.LINE },
      { metric: 'OldSnapshotTimeMapLock', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'WrapLimitsVacuumLock', color: Color.metric.tertiary, default: MPDefault.LINE },
    ]);
    tabFactory.addTab('LWLockTranche', [
      { metric: 'clog', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'committimestamp', color: Color.metric.tertiary, default: MPDefault.LINE },
      { metric: 'subtrans', color: Color.metric.secondary, default: MPDefault.LINE },
      { metric: 'multixactoffset', color: Color.metric.extended.first, default: MPDefault.LINE },
      { metric: 'multixactmember', color: Color.metric.extended.second, default: MPDefault.LINE },
      { metric: 'async', color: Color.metric.extended.third, default: MPDefault.LINE },
      { metric: 'oldserxid', color: Color.metric.extended.fourth, default: MPDefault.LINE },
      { metric: 'walinsert', color: Color.metric.extended.fifth, default: MPDefault.LINE },
      { metric: 'buffercontent', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'bufferio', color: Color.metric.tertiary, default: MPDefault.LINE },
      { metric: 'replicationorigin', color: Color.metric.secondary, default: MPDefault.LINE },
      { metric: 'replicationslotio', color: Color.metric.extended.first, default: MPDefault.LINE },
      { metric: 'proc', color: Color.metric.extended.second, default: MPDefault.LINE },
      { metric: 'buffermapping', color: Color.metric.extended.third, default: MPDefault.LINE },
      { metric: 'lockmanager', color: Color.metric.extended.fourth, default: MPDefault.LINE },
      { metric: 'predicatelockmanager', color: Color.metric.extended.fifth, default: MPDefault.LINE },
    ]);

    tabFactory.addTab('Lock', [
      { metric: 'relation', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'extend', color: Color.metric.tertiary, default: MPDefault.LINE },
      { metric: 'frozenid', color: Color.metric.secondary, default: MPDefault.LINE },
      { metric: 'page', color: Color.metric.extended.first, default: MPDefault.LINE },
      { metric: 'tuple', color: Color.metric.extended.second, default: MPDefault.LINE },
      { metric: 'transactionid', color: Color.metric.extended.third, default: MPDefault.LINE },
      { metric: 'virtualxid', color: Color.metric.extended.fourth, default: MPDefault.LINE },
      { metric: 'speculativetoken', color: Color.metric.extended.fifth, default: MPDefault.LINE },
      { metric: 'object', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'userlock', color: Color.metric.tertiary, default: MPDefault.LINE },
      { metric: 'advisory', color: Color.metric.secondary, default: MPDefault.LINE },
      { metric: 'AutovacuumLock', color: Color.metric.extended.first, default: MPDefault.LINE },
      { metric: 'AutovacuumScheduleLock', color: Color.metric.extended.second, default: MPDefault.LINE },
      { metric: 'SyncScanLock', color: Color.metric.extended.third, default: MPDefault.LINE },
      { metric: 'RelationMappingLock', color: Color.metric.extended.fourth, default: MPDefault.LINE },
      { metric: 'AsyncCtlLock', color: Color.metric.extended.fifth, default: MPDefault.LINE },
      { metric: 'SerializableFinishedListLock', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'SerializablePredicateLockListLock', color: Color.metric.tertiary, default: MPDefault.LINE },
      { metric: 'OldSerXidLock', color: Color.metric.secondary, default: MPDefault.LINE },
      { metric: 'BackgroundWorkerLock', color: Color.metric.extended.first, default: MPDefault.LINE },
      { metric: 'ReplicationSlotAllocationLock', color: Color.metric.extended.second, default: MPDefault.LINE },
      { metric: 'CommitTsLock', color: Color.metric.extended.third, default: MPDefault.LINE },
      { metric: 'ReplicationOriginLock', color: Color.metric.extended.fourth, default: MPDefault.LINE },
      { metric: 'MultiXactTruncationLock', color: Color.metric.extended.fifth, default: MPDefault.LINE },
      { metric: 'OldSnapshotTimeMapLock', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'WrapLimitsVacuumLock', color: Color.metric.tertiary, default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class PostgresTopPage extends PostgresPage {
  title: string = 'DB TOP';

  async getPage() {
    const top = new Top();
    top.setSubsystem('postgres', 'db');
    top.setParentSubsystem('dbfolders');
    top.setAcl(this.request);

    const tabs = await top.genTabs();
    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export class PostgresHealthstatusPage extends PostgresPage {
  title: string = 'Health Status';

  async getPage() {
    let title = 'Health Status';
    let tabs: Tab[] = [];
    // hs per device
    let healthStatus = await new HealthStatus().setAcl(this.request).useDeviceAliasColumn(true).useLinkToItem(true).useClickableAlias(false).getHsTableBoxByParameters("db", "database", "Instance", "postgres");
    tabs.push({
      title: 'Health Status',
      content: [healthStatus],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PostgresRatioPage extends PostgresSingleItemPage {
  subsystem = 'db';
  title: string = 'Ratio';

  async getPage() {
    let title = 'Ratio';
    let tabs: Tab[] = [];

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.POSTGRES, "db", [this.itemId]);
    tabFactory.addTab('Cache', [
      { metric: 'cachehitratio', color: Color.metric.primary, default: MPDefault.LINE },
    ]);
    tabFactory.addTab('Commit', [
      { metric: 'commitratio', color: Color.metric.primary, default: MPDefault.LINE },
    ]);
    tabFactory.addTab('Checksum failures', [
      { metric: 'checksumfailures', color: Color.metric.primary, default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class PostgresMetrics {
  static Metric = class extends Metric {
    subsystem: string;
    async init() {
      const metric = MetricsWrapper.getMetric(ClassKey.DATABASE, HwTypeKey.POSTGRES, this.subsystem, this.metric);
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
  static BasicDbMetric = class extends PostgresMetrics.Metric {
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
  static CheckpointMetric = class extends PostgresMetrics.Metric {
    subsystem: string = 'DB';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'buffers_checkpoint';
    order: number = 0;
  };
}

async function gen_table(tableType: string, id: string, dict, sortIndex: number = 0, sortRev: boolean = true) {
  const itemsPropertiesRepository = getDataSource().getRepository(ItemProperty);

  // Server
  let serverTable = new Table();
  for (const item in dict) {
    let value = dict[item];
    let properties = {};
    if (value.includes("[GiB]")) {
      value = value.replace('\n[GiB]', '');
      properties = {
        prefix: "Gi",
        unit: "bytes",
        shortcut: "GiB",
        number: true,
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
    serverTable.sortByIndex(sortIndex, sortRev);
    return serverTable;
  } else {
    let row = [];
    row.push({
      order: 1,
      value: "value",
    });
    return serverTable.addRow(row);
  }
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

async function overviewBody(interval: 'day' | 'week' | 'month' | 'year', uuids: string[], subsystem: string) {
  return {
    type: BOX_TYPE.MultiGraphBox,
    graphs: [
      {
        metrics: [
          await new PostgresMetrics.BasicDbMetric('tupreturned', CHART_TYPE.line, subsystem, false, 0).init()
        ],
        uuids: uuids,
        interval: interval,
        aggregated: true,
      },
      {
        metrics: [
          await new PostgresMetrics.BasicDbMetric('blksread', CHART_TYPE.line, subsystem, false, 0).init(),
        ],
        uuids: uuids,
        interval: interval,
        aggregated: true,
      },
      {
        metrics: [
          await new PostgresMetrics.BasicDbMetric('active', CHART_TYPE.line, subsystem, false, 0).init()
        ],
        uuids: uuids,
        interval: interval,
        aggregated: true,
      }
    ],
  } as MultiGraphBox<GraphBaseInterval>
}