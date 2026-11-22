import { BOX_TYPE, CHART_TYPE, GRAPH_INTERVAL } from '@xormon/common/constants/pageResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@xormon/common/menuResponse.dto';
import { ChartType, GraphBaseInterval, Metric, MultiGraphBox, Page, Tab } from '@xormon/common/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { Metric as MetricClass } from '@xormon/service/metrics/Metric';
import { In } from 'typeorm';
import { HealthStatus } from './HealthStatus';
import { Table } from './Table';
import { Top } from './Top';
import { AbstractFolder, AbstractPage } from './AbstractMenu';
import { Color } from '@const/color.constants';
import { MPDefault, TabFactory } from './TabFactory';
import { Summary } from './Summary';
import { getDatabaseAgent, LinuxServerPage } from './Linux';

// menu folders
export class Db2Folder extends AbstractFolder {
  hwType: string = HwTypeKey.DB2;
}

export class Db2SubsystemFolder extends Db2Folder {
  subsystem: string;
  itemId: string;

  constructor(itemId?: string) {
    super();
    if (itemId !== null) {
      this.itemId = itemId;
    }
  }
}

export class Db2RootFolder extends Db2Folder {
  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Health Status', this.hwType + '/health-status', 'health-status'));
    menuItems.push(new MenuLink('DB TOP', this.hwType + '/top', 'top'));

    let subsystem_server = 'dbfolder';
    let servers = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: subsystem_server,
    });
    servers.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    for (let item of servers) {
      let path = this.hwType + '/' + subsystem_server + '?ids=' + item.item_id;
      menuItems.push(new MenuFolder(item.label, path, this.hwType, subsystem_server, item.item_id, Db2DbfolderFolder));
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class Db2DbfolderFolder extends Db2SubsystemFolder {
  subsystem: string = 'member';
  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Summary', this.hwType + '/summary?item_id=' + this.itemId, 'summary'));
    if (await getDatabaseAgent(this.itemId)) {
       menuItems.push(new MenuLink('OS Agent', this.hwType + '/os-agent?item_id=' + this.itemId, 'os-agent', this.itemId));
    }
    menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration?item_id=' + this.itemId, 'configuration'));
    menuItems.push(new MenuLink('IO', this.hwType + '/iototal?item_id=' + this.itemId, 'io'));
    menuItems.push(new MenuLink('Latency', this.hwType + '/latencytotal?item_id=' + this.itemId, 'latency'));
    menuItems.push(new MenuLink('Rows', this.hwType + '/rowstotal?item_id=' + this.itemId, 'rows'));
    menuItems.push(new MenuLink('Session', this.hwType + '/sessiontotal?item_id=' + this.itemId, 'session'));
    menuItems.push(new MenuLink('Network', this.hwType + '/networktotal?item_id=' + this.itemId, 'network'));
    menuItems.push(new MenuLink('SQL query', this.hwType + '/sql-querytotal?item_id=' + this.itemId, 'sql-query'));
    menuItems.push(new MenuLink('Waits', this.hwType + '/waitstotal?item_id=' + this.itemId, 'waits'));
    menuItems.push(new MenuLink('Agents', this.hwType + '/agentstotal?item_id=' + this.itemId, 'agents'));
    menuItems.push(new MenuLink('Locks', this.hwType + '/lockstotal?item_id=' + this.itemId, 'locks'));
    menuItems.push(new MenuLink('Ratio', this.hwType + '/ratiototal?item_id=' + this.itemId, 'ratio'));

    let subsystems = [{
      subsystem: "Member",
      folder: Db2MembersFolder
    }, {
      subsystem: "Bufferpool",
      folder: Db2BufferpoolsFolder
    }]

    for (let childSubsystem of subsystems) {
      let childSubsystemItems = await this.objectItemsRepository.findBy({
        hw_type: this.hwType,
        subsystem: childSubsystem.subsystem,
      });

      if (childSubsystemItems !== null) {
        let path = this.hwType + '/' + childSubsystem.subsystem + 's' + (this.itemId !== null ? '?ids=' + this.itemId : '');
        menuItems.push(new MenuFolder(childSubsystem.subsystem + 's', path, this.hwType, childSubsystem.subsystem.toLowerCase(), this.itemId, childSubsystem.folder));
      }
    }

    this.children = menuItems;
    return menuItems;
  }
}

export class Db2ChildSubsystemFolder extends Db2SubsystemFolder {
  subsystem: string;
  itemId: string;

  // pages: items
  async getChildren() {
    let menuItems = [];
    menuItems.push(
      new MenuLink(
        'Total',
        this.hwType + '/server-' + this.subsystem + '-totals?item_id=' + this.itemId,
        'server-' + this.subsystem + '-totals'
      )
    );

    let path = this.hwType + '/' + this.subsystem.toLowerCase() + 'items' + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder('Items', path, this.hwType, this.subsystem.toLowerCase()));

    this.children = menuItems;

    return menuItems;
  }
}

export class Db2ChildSubsystemItemsFolder extends Db2ChildSubsystemFolder {
  subsystem: string;
  itemId: string;

  // pages: items
  async getChildren() {
    let menuItems = [];

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });
    for (let item of items.sort((a, b) => (a.label.localeCompare(b.label) < b.label.localeCompare(a.label) ? -1 : 1))) {
      let path = this.hwType + '/' + this.subsystem + '?item_id=' + item.item_id;
      menuItems.push(new MenuLink(item.label, path, this.subsystem, item.item_id));
    }

    this.children = menuItems;

    return menuItems;
  }
}

export class Db2MembersFolder extends Db2SubsystemFolder {
  subsystem: string = 'member';
  itemId: string;

  // pages: items
  async getChildren() {
    let menuItems = [];

    let items = await this.objectItemsRepository.findBy({ hw_type: this.hwType, subsystem: this.subsystem });
    if (this.itemId) {
      let parentChildren = await this.itemRelationsRepository.find({ where: { parent: this.itemId.toString() } });
      let childrenIds = parentChildren.map((relation) => relation.child);
      //console.log("PARENTS for " + this.itemId + "(" + typeof(this.itemId ) + ") are " + parentChildren);
      for (let item of items) {
        if (childrenIds.includes(item.item_id)) {
          let path = this.hwType + '/' + this.subsystem + '?ids=' + item.item_id;
          menuItems.push(new MenuFolder(item.label, path, this.hwType, this.subsystem, item.item_id, Db2MemberFolder));
        }
      }
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class Db2MemberFolder extends Db2SubsystemFolder {
  subsystem: string = 'member';

  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('IO', this.hwType + '/io?item_id=' + this.itemId, 'io'));
    menuItems.push(new MenuLink('Latency', this.hwType + '/latency?item_id=' + this.itemId, 'latency'));
    menuItems.push(new MenuLink('Rows', this.hwType + '/rows?item_id=' + this.itemId, 'rows'));
    menuItems.push(new MenuLink('Session', this.hwType + '/session?item_id=' + this.itemId, 'session'));
    menuItems.push(new MenuLink('Network', this.hwType + '/network?item_id=' + this.itemId, 'network'));
    menuItems.push(new MenuLink('SQL query', this.hwType + '/sql-query?item_id=' + this.itemId, 'sql-query'));
    menuItems.push(new MenuLink('Waits', this.hwType + '/waits?item_id=' + this.itemId, 'waits'));
    menuItems.push(new MenuLink('Agents', this.hwType + '/agents?item_id=' + this.itemId, 'agents'));
    menuItems.push(new MenuLink('Locks', this.hwType + '/locks?item_id=' + this.itemId, 'locks'));
    menuItems.push(new MenuLink('Ratio', this.hwType + '/ratio?item_id=' + this.itemId, 'ratio'));

    this.children = menuItems;
    return menuItems;
  }
}

export class Db2Page extends AbstractPage {
  hwType: string = HwTypeKey.DB2;
  rootFolder: Newable<AbstractFolder> = Db2RootFolder;
}

export class Db2TotalsPage extends Db2Page {
  withItemId: boolean = true;
}

export abstract class Db2SingleItemPage extends Db2Page {
  subsystem: string;
  parentSubsystem: string = 'dbfolder';
  parentId: string;
  withItemId: boolean = true;
  total: boolean = false;
}

export class Db2SummaryPage extends Db2SingleItemPage {
  subsystem = 'member';
  title: string = 'Summary';

  async getPage() {
    let title = 'Summary';
    let tabs: Tab[] = [];
    let uuids = await getMembers(this.subsystem, this.hwType, this.itemId);;
    if (uuids === undefined) {
      uuids[0] = this.itemId;
    }

    const summary = await (new Summary(this.itemId, this.request)).gen();
    if (summary) {
      tabs.push(summary);
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class Db2OsagentPage extends Db2SingleItemPage {
  async getPage() {
    const agent = await getDatabaseAgent(this.itemId);
    const agentPage = new LinuxServerPage(agent?.item_id ?? null, this.request);
    return agentPage.getPage();
  }
}

export class Db2ConfigurationPage extends Db2SingleItemPage {
  subsystem = 'dbfolder';
  title: string = 'Configuration';


  async getPage() {
    let id = this.itemId;
    let title = 'Configuration';
    let tabs: Tab[] = [];


    let serverTable = await gen_table('db2main', id, {
      "service_level": "Service level",
      "server_platform": "Server platform",
      "status": "Status",
      "member": "Member",
      "product_name": "Product name",
      "timezone": "Timezone",
      "start_time": "Start time",
    });

    tabs.push({
      title: 'Main',
      content: [serverTable.generateBox()],
    });

    serverTable = await gen_table('db2size', id, {
      'Name': 'Name',
      'Used': 'Used\n[GiB]',
      'Free': 'Free\n[GiB]',
      'Total': 'Total\n[GiB]',
      'Used %': 'Usage\n[%]',
    });

    tabs.push({
      title: 'Tablespaces',
      content: [serverTable.generateBox()],
    });

    serverTable = await gen_table('db2member', id, {
      'ID': 'ID',
      'HOME_HOST': 'Home host',
      'CUR_HOST': 'Current host',
      'STATE': 'State',
      'ALERT': 'Alert',
    });

    tabs.push({
      title: 'Members',
      content: [serverTable.generateBox()],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class Db2HealthstatusPage extends Db2Page {
  title: string = 'Health Status';

  async getPage() {
    let title = 'Health Status';
    let tabs: Tab[] = [];

    // hs per device
    let healthStatus = await new HealthStatus().setAcl(this.request).useDeviceAliasColumn(true).useLinkToItem(true).getHsTableBoxByParameters("dbfolder", "database", "Database", "db2");
    tabs.push({
      title: 'Health Status',
      content: [healthStatus],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

//this is not used anyway, but will stay here for future
export class Db2CapacityPage extends Db2SingleItemPage {
  subsystem = 'db';
  title: string = 'Capacity';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.DB2, "db", [this.itemId]);

    tabFactory.addTab('Size', [
      { metric: 'unused', color: Color.db2.metric.capacity.unused, default: MPDefault.LINE },
      { metric: 'used', color: Color.db2.metric.capacity.used, default: MPDefault.LINE },
      { metric: 'available', color: Color.db2.metric.capacity.available, default: MPDefault.LINE },
      { metric: 'log_space', color: Color.db2.metric.capacity.logSpace, default: MPDefault.LINE },
    ]);
  }
}

export class Db2TopPage extends Db2Page {
  title: string = 'DB TOP';

  async getPage() {
    const top = new Top();
    top.setSubsystem('db2', 'member');
    top.setParentSubsystem('dbfolder');
    top.setAcl(this.request);

    const tabs = await top.genTabs();
    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export class Db2AgentsPage extends Db2SingleItemPage {
  subsystem = 'member';
  title: string = 'Agents';
  total: boolean;

  async getPage() {
    let aggregated = false;
    let uuids = [this.itemId];

    if (this.total) {
      uuids = await getMembers(this.subsystem, this.hwType, this.itemId);

      aggregated = true;
    }

    let title = this.title;
    let tabs: Tab[] = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.DB2, "member", uuids);


    tabFactory.addTab('Agents', [
      { metric: 'AGENTSSTOLEN', color: Color.db2.metric.agents.stolen, default: MPDefault.LINE },
      { metric: 'IDLEAGENTS', color: Color.db2.metric.agents.idle, default: MPDefault.LINE },
      { metric: 'AGENTSREGISTERED', color: Color.db2.metric.agents.registered, default: MPDefault.LINE },
      { metric: 'AGENTSTOP', color: Color.db2.metric.agents.stop, default: MPDefault.LINE },
      { metric: 'NUMPOOLEDAGENTS', color: Color.db2.metric.agents.numPooled, default: MPDefault.LINE },
      { metric: 'NUMASSOCAGENTS', color: Color.db2.metric.agents.numAssoc, default: MPDefault.LINE },
      { metric: 'NUMCOORDAGENTS', color: Color.db2.metric.agents.numCoord, default: MPDefault.LINE },
    ], { setAggregated: aggregated });

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class Db2LocksPage extends Db2SingleItemPage {
  subsystem = 'member';
  title: string = 'Locks';
  total: boolean;


  async getPage() {
    let aggregated = false;
    let uuids = [this.itemId];

    if (this.total) {
      uuids = await getMembers(this.subsystem, this.hwType, this.itemId);

      aggregated = true;
    }

    let title = this.title;
    let tabs: Tab[] = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.DB2, "member", uuids);

    tabFactory.addTab('Locks', [
      { metric: 'NUMLOCKSHELD', color: Color.db2.metric.locks.held, default: MPDefault.LINE },
      { metric: 'NUMLOCKSWAITING', color: Color.db2.metric.locks.waiting, default: MPDefault.LINE },
      { metric: 'LOCKESCALS', color: Color.db2.metric.locks.escalations, default: MPDefault.LINE },
      { metric: 'LOCKTIMEOUTS', color: Color.db2.metric.locks.timeouts, default: MPDefault.LINE },
    ], { setAggregated: aggregated });
    tabFactory.addTab('Deadlocks', [
      { metric: 'DEADLOCKS', color: Color.db2.metric.locks.deadlocks, default: MPDefault.LINE },
    ], { setAggregated: aggregated });

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }

}

export class Db2IoPage extends Db2SingleItemPage {
  subsystem = 'member';
  title: string = 'IO';
  total: boolean;

  async getPage() {
    let aggregated = false;
    let uuids = [this.itemId];

    if (this.total) {
      uuids = await getMembers(this.subsystem, this.hwType, this.itemId);

      aggregated = true;
    }

    let title = this.title;
    let tabs: Tab[] = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.DB2, "member", uuids);


    tabFactory.addTab('IO Read', [
      { metric: 'LOGICALREADS', color: Color.db2.metric.io.read.logical, default: MPDefault.LINE },
      { metric: 'PHYSICALREADS', color: Color.db2.metric.io.read.physical, default: MPDefault.LINE },
      { metric: 'DIRECTREADS', color: Color.db2.metric.io.read.direct, default: MPDefault.LINE },
    ], { setAggregated: aggregated });
    tabFactory.addTab('IO Write', [
      { metric: 'WRITES', color: Color.db2.metric.io.write.writes, default: MPDefault.LINE },
      { metric: 'DIRECTWRITES', color: Color.db2.metric.io.write.direct, default: MPDefault.LINE },
    ], { setAggregated: aggregated });

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class Db2LatencyPage extends Db2SingleItemPage {
  subsystem = 'member';
  title: string = 'Latency';
  total: boolean;

  async getPage() {
    let aggregated = false;
    let uuids = [this.itemId];

    if (this.total) {
      uuids = await getMembers(this.subsystem, this.hwType, this.itemId);

      aggregated = true;
    }

    let title = this.title;
    let tabs: Tab[] = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.DB2, "member", uuids);


    tabFactory.addTab('Latency direct', [
      { metric: 'DIRECTREADTIME', color: Color.db2.metric.latency.direct.read, default: MPDefault.LINE },
      { metric: 'DIRECTWRITETIME', color: Color.db2.metric.latency.direct.write, default: MPDefault.LINE },
    ], { setAggregated: aggregated });
    tabFactory.addTab('Latency pool', [
      { metric: 'POOLWRITETIME', color: Color.db2.metric.latency.pool.write, default: MPDefault.LINE },
      { metric: 'POOLREADTIME', color: Color.db2.metric.latency.pool.read, default: MPDefault.LINE },
    ], { setAggregated: aggregated });
    tabFactory.addTab('Latency log', [
      { metric: 'LOGDISKWAITTIME', color: Color.db2.metric.latency.log.wait, default: MPDefault.LINE },
    ], { setAggregated: aggregated });

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class Db2RowsPage extends Db2SingleItemPage {
  subsystem = 'member';
  title: string = 'Rows';
  total: boolean;

  async getPage() {
    let aggregated = false;
    let uuids = [this.itemId];

    if (this.total) {
      uuids = await getMembers(this.subsystem, this.hwType, this.itemId);

      aggregated = true;
    }

    let title = this.title;
    let tabs: Tab[] = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.DB2, "member", uuids);


    tabFactory.addTab('Total', [
      { metric: 'ROWSMODIFIED', color: Color.db2.metric.rows.total.modified, default: MPDefault.LINE },
      { metric: 'ROWSRETURNED', color: Color.db2.metric.rows.total.returned, default: MPDefault.LINE },
      { metric: 'ROWSREAD', color: Color.db2.metric.rows.total.read, default: MPDefault.LINE },
      { metric: 'ROWSUPDATED', color: Color.db2.metric.rows.total.updated, default: MPDefault.LINE },
      { metric: 'ROWSDELETED', color: Color.db2.metric.rows.total.deleted, default: MPDefault.LINE },
      { metric: 'ROWSINSERTED', color: Color.db2.metric.rows.total.inserted, default: MPDefault.LINE },
    ], { setAggregated: aggregated });
    tabFactory.addTab('INT', [
      { metric: 'INTROWSDELETED', color: Color.db2.metric.rows.int.deleted, default: MPDefault.LINE },
      { metric: 'INTROWSINSERTED', color: Color.db2.metric.rows.int.inserted, default: MPDefault.LINE },
      { metric: 'INTROWSUPDATED', color: Color.db2.metric.rows.int.updated, default: MPDefault.LINE },
    ], { setAggregated: aggregated });
    tabFactory.addTab('FED', [
      { metric: 'FEDROWSRETURNED', color: Color.db2.metric.rows.fed.returned, default: MPDefault.LINE },
      { metric: 'FEDROWSREAD', color: Color.db2.metric.rows.fed.read, default: MPDefault.LINE },
      { metric: 'FEDROWSUPDATED', color: Color.db2.metric.rows.fed.updated, default: MPDefault.LINE },
      { metric: 'FEDROWSDELETED', color: Color.db2.metric.rows.fed.deleted, default: MPDefault.LINE },
      { metric: 'FEDROWSINSERTED', color: Color.db2.metric.rows.fed.inserted, default: MPDefault.LINE },
    ], { setAggregated: aggregated });

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class Db2NetworkPage extends Db2SingleItemPage {
  subsystem = 'member';
  title: string = 'Network';
  total: boolean;

  async getPage() {
    let aggregated = false;
    let uuids = [this.itemId];

    if (this.total) {
      uuids = await getMembers(this.subsystem, this.hwType, this.itemId);

      aggregated = true;
    }

    let title = this.title;
    let tabs: Tab[] = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.DB2, "member", uuids);


    tabFactory.addTab('Remote', [
      { metric: 'TCPIPSENDVOLUME', color: Color.db2.metric.network.remote.send, default: MPDefault.AREA_STACKED },
      { metric: 'TCPIPRECVVOLUME', color: Color.db2.metric.network.remote.receive, default: MPDefault.AREA_STACKED },
    ], { setAggregated: aggregated });
    tabFactory.addTab('Local clients', [
      { metric: 'IPCSENDVOLUME', color: Color.db2.metric.network.local.send, default: MPDefault.AREA_STACKED },
      { metric: 'IPCRECVVOLUME', color: Color.db2.metric.network.local.receive, default: MPDefault.AREA_STACKED },
    ], { setAggregated: aggregated });
    tabFactory.addTab('FCM', [
      { metric: 'FCMSENDVOLUME', color: Color.db2.metric.network.fcm.send, default: MPDefault.AREA_STACKED },
      { metric: 'FCMRECVVOLUME', color: Color.db2.metric.network.fcm.receive, default: MPDefault.AREA_STACKED },
    ], { setAggregated: aggregated });

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class Db2SqlqueryPage extends Db2SingleItemPage {
  subsystem = 'member';
  title: string = 'SQL query';

  async getPage() {
    let aggregated = false;
    let uuids = [this.itemId];

    if (this.total) {
      uuids = await getMembers(this.subsystem, this.hwType, this.itemId);

      aggregated = true;
    }

    let title = this.title;
    let tabs: Tab[] = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.DB2, "member", uuids);


    tabFactory.addTab('Transaction', [
      { metric: 'TOTALAPPCOMMITS', color: Color.db2.metric.query.transaction.commits, default: MPDefault.AREA_STACKED },
      { metric: 'TOTALAPPROLLBACKS', color: Color.db2.metric.query.transaction.rollbacks, default: MPDefault.AREA_STACKED },
    ], { setAggregated: aggregated });
    tabFactory.addTab('Compilation', [
      { metric: 'PKGCACHELOOKUPS', color: Color.db2.metric.query.compilation.lookups, default: MPDefault.LINE },
      { metric: 'PKGCACHEINSERTS', color: Color.db2.metric.query.compilation.inserts, default: MPDefault.LINE },
    ], { setAggregated: aggregated });

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class Db2WaitsPage extends Db2SingleItemPage {
  subsystem = 'member';
  title: string = 'Waits';
  total: boolean;

  async getPage() {
    let aggregated = false;
    let uuids = [this.itemId];

    if (this.total) {
      uuids = await getMembers(this.subsystem, this.hwType, this.itemId);

      aggregated = true;
    }

    let title = this.title;
    let tabs: Tab[] = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.DB2, "member", uuids);


    tabFactory.addTab('Total', [
      { metric: 'TCPIPSENDWAITTIME', color: Color.db2.metric.waits.total.tcpipSendWaitTime, default: MPDefault.LINE },
      { metric: 'LOGDISKWAITTIME', color: Color.db2.metric.waits.total.logDiskWaitTime, default: MPDefault.LINE },
      { metric: 'TCPIPRECVWAITTIME', color: Color.db2.metric.waits.total.tcpipRecvWaitTime, default: MPDefault.LINE },
      { metric: 'IPCSENDWAITTIME', color: Color.db2.metric.waits.total.ipcSendWaitTime, default: MPDefault.LINE },
      { metric: 'IPCRECVWAITTIME', color: Color.db2.metric.waits.total.ipcRecvWaitTime, default: MPDefault.LINE },
      { metric: 'FCMSENDWAITTIME', color: Color.db2.metric.waits.total.fcmSendWaitTime, default: MPDefault.LINE },
      { metric: 'FCMRECVWAITTIME', color: Color.db2.metric.waits.total.fcmRecvWaitTime, default: MPDefault.LINE },
      { metric: 'CFWAITTIME', color: Color.db2.metric.waits.total.cfWaitTime, default: MPDefault.LINE },
      { metric: 'LOCKWAITTIME', color: Color.db2.metric.waits.total.lockWaitTime, default: MPDefault.LINE },
      { metric: 'AGENTWAITTIME', color: Color.db2.metric.waits.total.agentWaitTime, default: MPDefault.LINE },
      { metric: 'WLMQUEUETIMETOTAL', color: Color.db2.metric.waits.total.wlmQueueTimeTotal, default: MPDefault.LINE },
      { metric: 'POOLREADTIME', color: Color.db2.metric.waits.total.poolReadTime, default: MPDefault.LINE },
      { metric: 'POOLWRITETIME', color: Color.db2.metric.waits.total.poolWriteTime, default: MPDefault.LINE },
      { metric: 'DIRECTREADTIME', color: Color.db2.metric.waits.total.directReadTime, default: MPDefault.LINE },
      { metric: 'DIRECTWRITETIME', color: Color.db2.metric.waits.total.directWriteTime, default: MPDefault.LINE },
    ], { setAggregated: aggregated });
    tabFactory.addTab('IO', [
      { metric: 'LOGDISKWAITTIME', color: Color.db2.metric.waits.io.logDiskWaitTime, default: MPDefault.LINE },
      { metric: 'POOLREADTIME', color: Color.db2.metric.waits.io.poolReadTime, default: MPDefault.LINE },
      { metric: 'POOLWRITETIME', color: Color.db2.metric.waits.io.poolWriteTime, default: MPDefault.LINE },
      { metric: 'DIRECTREADTIME', color: Color.db2.metric.waits.io.directReadTime, default: MPDefault.LINE },
      { metric: 'DIRECTWRITETIME', color: Color.db2.metric.waits.io.directWriteTime, default: MPDefault.LINE },
    ], { setAggregated: aggregated });
    tabFactory.addTab('Network', [
      { metric: 'TCPIPSENDWAITTIME', color: Color.db2.metric.waits.network.tcpipSendWaitTime, default: MPDefault.LINE },
      { metric: 'TCPIPRECVWAITTIME', color: Color.db2.metric.waits.network.tcpipRecvWaitTime, default: MPDefault.LINE },
      { metric: 'IPCSENDWAITTIME', color: Color.db2.metric.waits.network.ipcSendWaitTime, default: MPDefault.LINE },
      { metric: 'IPCRECVWAITTIME', color: Color.db2.metric.waits.network.ipcRecvWaitTime, default: MPDefault.LINE },
      { metric: 'FCMSENDWAITTIME', color: Color.db2.metric.waits.network.fcmSendWaitTime, default: MPDefault.LINE },
      { metric: 'FCMRECVWAITTIME', color: Color.db2.metric.waits.network.fcmRecvWaitTime, default: MPDefault.LINE },
    ], { setAggregated: aggregated });
    tabFactory.addTab('Misc', [
      { metric: 'CFWAITTIME', color: Color.db2.metric.waits.misc.cfWaitTime, default: MPDefault.LINE },
      { metric: 'LOCKWAITTIME', color: Color.db2.metric.waits.misc.lockWaitTime, default: MPDefault.LINE },
      { metric: 'AGENTWAITTIME', color: Color.db2.metric.waits.misc.agentWaitTime, default: MPDefault.LINE },
      { metric: 'WLMQUEUETIMETOTAL', color: Color.db2.metric.waits.misc.wlmQueueTimeTotal, default: MPDefault.LINE },
    ], { setAggregated: aggregated });

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class Db2SessionPage extends Db2SingleItemPage {
  subsystem = 'member';
  title: string = 'Session';
  total: boolean;

  async getPage() {
    let aggregated = false;
    let uuids = [this.itemId];

    if (this.total) {
      uuids = await getMembers(this.subsystem, this.hwType, this.itemId);

      aggregated = true;
    }

    let title = this.title;
    let tabs: Tab[] = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.DB2, "member", uuids);


    tabFactory.addTab('Session', [
      { metric: 'TOTALCONS', color: Color.db2.metric.session.totalConnections, default: MPDefault.LINE },
      { metric: 'TOTALSECCONS', color: Color.db2.metric.session.totalSecondaryConnections, default: MPDefault.LINE },
      { metric: 'APPLSCURCONS', color: Color.db2.metric.session.applsCurConnections, default: MPDefault.LINE },
      { metric: 'CONNECTIONSTOP', color: Color.db2.metric.session.connectionsTop, default: MPDefault.LINE },
    ], { setAggregated: aggregated });

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class Db2RatioPage extends Db2SingleItemPage {
  subsystem = 'member';
  title: string = 'Ratio';
  total: boolean;

  async getPage() {
    let aggregated = false;
    let uuids = [this.itemId];

    if (this.total) {
      uuids = await getMembers(this.subsystem, this.hwType, this.itemId);

      aggregated = true;
    }

    let title = this.title;
    let tabs: Tab[] = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.DB2, "member", uuids);


    tabFactory.addTab('Ratio', [
      { metric: 'RATINLOG', color: Color.db2.metric.ratio.log, default: MPDefault.LINE },
      { metric: 'RATIOCACHE', color: Color.db2.metric.ratio.cache, default: MPDefault.LINE },
      { metric: 'RATIOBUFFER', color: Color.db2.metric.ratio.buffer, default: MPDefault.LINE },
      { metric: 'RATIOCPUT', color: Color.db2.metric.ratio.cPut, default: MPDefault.LINE },
    ], { setAggregated: aggregated });

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class Db2BufferpoolsFolder extends Db2SubsystemFolder {

  async getChildren() {
    let menuItems = [];

    let bufferpools = await this.objectItemsRepository.findOne({
      relations: {
        children: {
          _child: {
            parents: true
          }
        }
      },
      where: {
        item_id: this.itemId.toString(),
        children: {
          _child: {
            subsystem: 'bufferpool'
          }
        }
      }
    });


    if (bufferpools) {
      bufferpools.children.sort((a, b) => {
        return a._child.label > b._child.label ? 1 : -1
      });
      for (const childIndex in bufferpools.children) {
        const datastore = bufferpools.children[childIndex]._child;

        menuItems.push(new MenuLink(datastore.label, this.hwType + '/bufferpool?item_id=' + datastore.item_id, 'bufferpool'));

      }
    }

    this.children = menuItems;

    return menuItems;
  }
}

export class Db2BufferpoolPage extends Db2SingleItemPage {
  subsystem = 'bufferpool';
  title: string = 'Bufferpool';
  total: boolean;

  async getPage() {
    let aggregated = false;
    let uuids = [this.itemId];

    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Bufferpool ' + (item !== null ? item.label : this.itemId);
    let tabs: Tab[] = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.DB2, "bufferpool", [this.itemId]);


    tabFactory.addTab('IO Read', [
      { metric: 'LOGICALREADS', color: Color.db2.metric.bufferPool.ioRead.logical, default: MPDefault.LINE },
      { metric: 'PHYSICALREADS', color: Color.db2.metric.bufferPool.ioRead.physical, default: MPDefault.LINE },
      { metric: 'DIRECTREADS', color: Color.db2.metric.bufferPool.ioRead.direct, default: MPDefault.LINE },
    ], { setAggregated: aggregated });
    tabFactory.addTab('IO Write', [
      { metric: 'WRITES', color: Color.db2.metric.bufferPool.ioWrite.writes, default: MPDefault.LINE },
      { metric: 'DIRECTWRITES', color: Color.db2.metric.bufferPool.ioWrite.direct, default: MPDefault.LINE },
    ], { setAggregated: aggregated });
    tabFactory.addTab('Latency direct', [
      { metric: 'DIRECTREADTIME', color: Color.db2.metric.bufferPool.latencyDirect.read, default: MPDefault.LINE },
      { metric: 'DIRECTWRITETIME', color: Color.db2.metric.bufferPool.latencyDirect.write, default: MPDefault.LINE },
    ], { setAggregated: aggregated });
    tabFactory.addTab('Latency pool', [
      { metric: 'POOLWRITETIME', color: Color.db2.metric.bufferPool.latencyPool.write, default: MPDefault.LINE },
      { metric: 'POOLREADTIME', color: Color.db2.metric.bufferPool.latencyPool.read, default: MPDefault.LINE },
    ], { setAggregated: aggregated });
    tabFactory.addTab('Ratio', [
      { metric: 'RATINLOG', color: Color.db2.metric.ratio.log, default: MPDefault.LINE },
      { metric: 'RATIOCACHE', color: Color.db2.metric.ratio.cache, default: MPDefault.LINE },
      { metric: 'RATIOBUFFER', color: Color.db2.metric.ratio.buffer, default: MPDefault.LINE },
      { metric: 'RATIOCPUT', color: Color.db2.metric.ratio.cPut, default: MPDefault.LINE },
    ], { setAggregated: aggregated });

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class Db2Metrics {
  static Metric = class extends Metric {
    subsystem: string;
    async init() {
      const metric = MetricClass.getMetric(ClassKey.DATABASE, HwTypeKey.DB2, this.subsystem, this.metric);
      if (metric) {
        Object.assign(this, metric);
      }
      return this;
    }
  };

  // DB Read
  static BasicDbMetric = class extends Db2Metrics.Metric {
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
}

export abstract class Db2IototalPage extends Db2IoPage {
  subsystem = 'member';
  total = true;
}
export abstract class Db2AgentstotalPage extends Db2AgentsPage {
  subsystem = 'member';
  total = true;
}
export abstract class Db2LockstotalPage extends Db2LocksPage {
  subsystem = 'member';
  total = true;
}
export abstract class Db2LatencytotalPage extends Db2LatencyPage {
  subsystem = 'member';
  total = true;
}
export abstract class Db2RowstotalPage extends Db2RowsPage {
  subsystem = 'member';
  total = true;
}
export abstract class Db2SessiontotalPage extends Db2SessionPage {
  subsystem = 'member';
  total = true;
}
export abstract class Db2SqlquerytotalPage extends Db2SqlqueryPage {
  subsystem = 'member';
  total = true;
}
export abstract class Db2NetworktotalPage extends Db2NetworkPage {
  subsystem = 'member';
  total = true;
}
export abstract class Db2RatiototalPage extends Db2RatioPage {
  subsystem = 'member';
  total = true;
}
export abstract class Db2WaitstotalPage extends Db2WaitsPage {
  subsystem = 'member';
  total = true;
}

async function gen_table(tableType: string, id: string, dict) {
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

async function getMembers(subsystem: string, hw_type: string, item_id: string) {
  let itemsTotal = [];
  let member_ids = [];
  let objectItemsRepository = getDataSource().getRepository(ObjectItem);
  let itemRelationsRepository = getDataSource().getRepository(ItemRelation);

  let items = [];

  let ItemRelations = await itemRelationsRepository.findBy({ parent: item_id });
  for (let relation of ItemRelations) {
    items.push(relation.child);
  }

  let members = await objectItemsRepository.findBy({ hw_type: hw_type, subsystem: subsystem, item_id: In(items) });
  for (let member of members) {
    member_ids.push(member.item_id);
  }

  return member_ids;
}

async function overviewBody(interval: 'day' | 'week' | 'month' | 'year', uuids: string[], subsystem: string) {
  return {
    type: BOX_TYPE.MultiGraphBox,
    graphs: [
      {
        metrics: [
          await new Db2Metrics.BasicDbMetric('CONNECTIONSTOP', CHART_TYPE.line, subsystem, false, 0).init(),
          await new Db2Metrics.BasicDbMetric('TOTALCONS', CHART_TYPE.line, subsystem, false, 0).init(),
          await new Db2Metrics.BasicDbMetric('APPLSCURCONS', CHART_TYPE.line, subsystem, false, 0).init()
        ],
        uuids: uuids,
        interval: interval,
        aggregated: true,
      },
      {
        type: BOX_TYPE.MultiGraphBox,
        metrics: [
          await new Db2Metrics.BasicDbMetric('AGENTSTOP', CHART_TYPE.line, subsystem, false, 0).init(),
          await new Db2Metrics.BasicDbMetric('NUMASSOCAGENTS', CHART_TYPE.line, subsystem, false, 0).init(),
          await new Db2Metrics.BasicDbMetric('NUMPOOLEDAGENTS', CHART_TYPE.line, subsystem, false, 0).init()
        ],
        uuids: uuids,
        interval: interval,
        aggregated: true,
      },
      {
        type: BOX_TYPE.MultiGraphBox,
        metrics: [
          await new Db2Metrics.BasicDbMetric('DIRECTREADS', CHART_TYPE.line, subsystem, false, 0).init(),
          await new Db2Metrics.BasicDbMetric('LOGICALREADS', CHART_TYPE.line, subsystem, false, 0).init(),
          await new Db2Metrics.BasicDbMetric('PHYSICALREADS', CHART_TYPE.line, subsystem, false, 0).init()
        ],
        uuids: uuids,
        interval: interval,
        aggregated: true,
      },
      {
        type: BOX_TYPE.MultiGraphBox,
        metrics: [
          await new Db2Metrics.BasicDbMetric('DIRECTWRITES', CHART_TYPE.line, subsystem, false, 0).init(),
          await new Db2Metrics.BasicDbMetric('WRITES', CHART_TYPE.line, subsystem, false, 0).init()
        ],
        uuids: uuids,
        interval: interval,
        aggregated: true,
      },
      {
        type: BOX_TYPE.MultiGraphBox,
        metrics: [
          await new Db2Metrics.BasicDbMetric('TCPIPSENDVOLUME', CHART_TYPE.line, subsystem, false, 0).init(),
          await new Db2Metrics.BasicDbMetric('TCPIPRECVVOLUME', CHART_TYPE.line, subsystem, false, 0).init()
        ],
        uuids: uuids,
        interval: interval,
        aggregated: true,
      }
    ],
  } as MultiGraphBox<GraphBaseInterval>;
}