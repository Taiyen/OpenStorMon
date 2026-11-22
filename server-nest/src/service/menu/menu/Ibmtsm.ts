import { ClassKey } from '@const/class.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { BOX_TYPE, GRAPH_INTERVAL, METRIC_AGGREGATE } from "@const/pageResponse.constants";
import { MenuFolder, MenuLink, Newable } from "@dto/menuResponse.dto";
import { Box, ChartType, GraphBaseInterval, Metric, MetricAggregate, MultiGraphBox, Page, Tab } from "@dto/pageResponse.dto";
import { getDataSource } from "@xormon/config/dataSource";
import { ItemProperty } from "@entity/itemProperty.entity";
import { Color } from "@const/color.constants";
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { In, ObjectId } from "typeorm";
import { AbstractFolder, AbstractPage } from "./AbstractMenu";
import { GraphBuilder } from "./GraphBuilder";
import { MPDefault, TabFactory } from "./TabFactory";
import { Table, getTableInfoFromJSON } from "./Table";
import { HealthStatus } from './HealthStatus';
import { NotFoundException } from '@nestjs/common';
import { createLazyContentURL } from './MenuDefinitions';
import { filterChildren } from '../utils';
import { ObjectItem } from '@entity/objectItem.entity';
import { Summary } from './Summary';
import { CustomTable } from '@entity/customTable.entity';
import { HealthStatusTimeLineTabFactory } from "./HealthStatusTimelineBuilder";
import { ACLCheck } from "@xormon/service/acl/ACLCheck";

const HWTYPE = HwTypeKey.IBMTSM;

export class IbmtsmFolder extends AbstractFolder {
  hwType: string = HWTYPE;
}

export class IbmtsmPage extends AbstractPage {
  hwType: string = HWTYPE;
  rootFolder: Newable<AbstractFolder> = IbmtsmRootFolder;
}

export class IbmtsmSubsystemFolder extends IbmtsmFolder {
  subsystem: string;
  itemId: string;

  constructor(itemId?: string) {
    super();
    if (itemId !== null) {
      this.itemId = itemId;
    }
  }
}

export abstract class IbmtsmSingleItemPage extends IbmtsmPage {
  subsystem: string;
  withItemId: boolean = true;
}

export class IbmtsmRootFolder extends IbmtsmFolder {

  async _get() {
    let menuItems: MenuFolder[] = [];

    //menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration', 'configuration'));
    menuItems.push(new MenuLink('Overview', this.hwType + '/overview', 'overview'));
    menuItems.push(new MenuLink('Health status', this.hwType + '/total-health-status', 'total-health-status'));

    let subsystem = 'device';
    let servers = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: subsystem,
    });

    servers.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    for (let item of servers) {
      let path = this.hwType + '/' + subsystem + '?ids=' + item.item_id;
      menuItems.push(new MenuFolder(item.label, path, this.hwType, subsystem, item.item_id, IbmtsmDeviceFolder));
    }

    this.children = menuItems;

    return menuItems;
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

export class IbmtsmDeviceFolder extends IbmtsmSubsystemFolder {
  subsystem: string = 'device';

  async _get() {
    let menuItems = [];

    menuItems.push(new MenuLink('Summary', this.hwType + '/device-overview?item_id=' + this.itemId, 'overview', this.itemId));
    menuItems.push(new MenuLink('Configuration', this.hwType + '/device-configuration?item_id=' + this.itemId, 'configuration', this.itemId));
    menuItems.push(new MenuLink('Totals', this.hwType + '/device-totals?item_id=' + this.itemId, 'configuration', this.itemId));
    menuItems.push(new MenuLink('Health status', this.hwType + '/health-status?item_id=' + this.itemId, 'health-status', this.itemId));
    menuItems.push(new MenuLink('SUR', this.hwType + '/device-sur?item_id=' + this.itemId, 'configuration', this.itemId));


    let subsystems = [
      {
        subsystem: 'Database',
        folder: IbmtsmDatabaseFolder
      },
      {
        subsystem: 'Activity',
        folder: IbmtsmActivityFolder
      },
      {
        subsystem: 'Pool',
        folder: IbmtsmPoolFolder
      },
      {
        subsystem: 'Volume',
        folder: IbmtsmVolumeFolder
      },
      {
        subsystem: 'Library',
        folder: IbmtsmLibraryFolder
      },
      {
        subsystem: 'Node',
        folder: IbmtsmNodeFolder
      },
      {
        subsystem: 'Drive',
        folder: IbmtsmDriveFolder
      },
    ];

    for (let subsystemDefinition of subsystems) {
      let path = this.hwType + `/${subsystemDefinition.subsystem.toLowerCase()}${(this.itemId !== null ? '?ids=' + `${this.itemId}` : '')}`;
      menuItems.push(new MenuFolder(subsystemDefinition.subsystem, path, this.hwType, subsystemDefinition.subsystem.toLowerCase(), `${this.itemId}`, subsystemDefinition.folder));
    }
    this.children = menuItems;

    return menuItems;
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

export class IbmtsmDatabaseFolder extends IbmtsmSubsystemFolder {
  subsystem: string = 'device';
  itemId: string;

  // pages: items
  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Capacity', this.hwType + '/database-capacity?item_id=' + this.itemId, 'capacity', this.itemId));
    menuItems.push(new MenuLink('Logs', this.hwType + '/database-logcapacity?item_id=' + this.itemId, 'logcapacity', this.itemId));

    this.children = menuItems;

    return menuItems;
  }

  async getChildrenAcl() {
    return await filterChildren(this, IbmtsmDatabaseitemsFolder);
  }
}

export class IbmtsmPoolFolder extends IbmtsmSubsystemFolder {
  subsystem: string = 'pool';
  itemId: string;

  // pages: items
  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Capacity', this.hwType + '/pool-capacity?item_id=' + this.itemId, 'capacity', this.itemId));

    let path = this.hwType + `/${this.subsystem}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, IbmtsmPoolitemsFolder));

    this.children = menuItems;

    return menuItems;
  }

  async getChildrenAcl() {
    return await filterChildren(this, IbmtsmPoolitemsFolder);
  }
}
export class IbmtsmActivityFolder extends IbmtsmSubsystemFolder {
  subsystem: string = 'activity';
  itemId: string;

  // pages: items
  async _get() {
    let menuItems = [];

    menuItems.push(new MenuLink('Capacity', this.hwType + '/activity-capacity?item_id=' + this.itemId, 'capacity', this.itemId));

    let path = this.hwType + `/${this.subsystem}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, IbmtsmActivityitemsFolder));

    this.children = menuItems;

    return menuItems;
  }

  async getChildren() {
    let menuItems = [];
    menuItems.push(...(await this._get()));

    return menuItems;
  }

  async getChildrenAcl() {
    return await filterChildren(this, IbmtsmActivityitemsFolder);
  }
}

export class IbmtsmLibraryFolder extends IbmtsmSubsystemFolder {
  subsystem: string = 'library';
  itemId: string;

  // pages: items
  async _get() {
    let menuItems = [];

    menuItems.push(new MenuLink('Capacity', this.hwType + '/library-capacity?item_id=' + this.itemId, 'capacity', this.itemId));

    let path = this.hwType + `/${this.subsystem}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, IbmtsmLibraryitemsFolder));

    this.children = menuItems;

    return menuItems;
  }

  async getChildren() {
    let menuItems = [];
    menuItems.push(...(await this._get()));

    return menuItems;
  }

  async getChildrenAcl() {
    return await filterChildren(this, IbmtsmLibraryitemsFolder);
  }
}

export class IbmtsmVolumeFolder extends IbmtsmSubsystemFolder {
  subsystem: string = 'Volume';
  itemId: string;

  // pages: items
  async _get() {
    let menuItems = [];

    menuItems.push(new MenuLink('Capacity', this.hwType + '/volume-capacity?item_id=' + this.itemId, 'capacity', this.itemId));

    let path = this.hwType + `/${this.subsystem}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, IbmtsmVolumeitemsFolder));

    this.children = menuItems;

    return menuItems;
  }

  async getChildren() {
    let menuItems = [];
    menuItems.push(...(await this._get()));

    return menuItems;
  }

  async getChildrenAcl() {
    return await filterChildren(this, IbmtsmVolumeitemsFolder);
  }
}


export class IbmtsmDriveFolder extends IbmtsmSubsystemFolder {
  subsystem: string = 'drive';
  itemId: string;

  // pages: items
  async _get() {
    let menuItems = [];

    menuItems.push(new MenuLink('Usage', this.hwType + '/drive-usage?item_id=' + this.itemId, 'drive-usage', this.itemId));

    let path = this.hwType + `/${this.subsystem}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, IbmtsmDriveitemsFolder));

    this.children = menuItems;

    return menuItems;
  }

  async getChildren() {
    let menuItems = [];
    menuItems.push(...(await this._get()));

    return menuItems;
  }

  async getChildrenAcl() {
    return await filterChildren(this, IbmtsmDriveitemsFolder);
  }
}

export class IbmtsmNodeFolder extends IbmtsmSubsystemFolder {
  subsystem: string = 'node';
  itemId: string;

  // pages: items
  async _get() {
    let menuItems = [];

    menuItems.push(new MenuLink('Capacity', this.hwType + '/node-capacity?item_id=' + this.itemId, 'capacity', this.itemId));
    menuItems.push(new MenuLink('Events', this.hwType + '/node-events?item_id=' + this.itemId, 'node-events', this.itemId));
    menuItems.push(new MenuLink('Admin Events', this.hwType + '/node-adminevents?item_id=' + this.itemId, 'node-events', this.itemId));
    menuItems.push(new MenuLink('VM events', this.hwType + '/node-winvirtual?item_id=' + this.itemId, 'node-events', this.itemId));

    let path = this.hwType + `/${this.subsystem}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, IbmtsmNodeitemsFolder));

    this.children = menuItems;

    return menuItems;
  }

  async getChildren() {
    let menuItems = [];
    menuItems.push(...(await this._get()));

    return menuItems;
  }

  async getChildrenAcl() {
    return await filterChildren(this, IbmtsmNodeitemsFolder);
  }
}

export class IbmtsmItemsFolder extends IbmtsmSubsystemFolder {
  subsystem: string;
  itemId: string;

  constructor(itemId: string) {
    super(itemId);
    if (Array.isArray(itemId)) {
      this.itemId = itemId[0];
    }
  }

  // pages: items
  async _get() {
    let menuItems = [];
    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: {
          _parent: true
        }
      }
    });
    for (const item of items) {
      menuItems.push(new MenuLink(item.label, this.hwType + `/${item.subsystem}-item?item_id=${item.item_id}`, `${item.subsystem}`, item.item_id));
    }

    this.children = menuItems;
    return menuItems;
  }

  async getChildren() {
    let menuItems = [];
    menuItems.push(...(await this._get()));

    return menuItems;
  }
}

export class IbmtsmPoolitemsFolder extends IbmtsmItemsFolder {
  subsystem: string = 'pool';
}
export class IbmtsmActivityitemsFolder extends IbmtsmItemsFolder {
  subsystem: string = 'activity';
}
export class IbmtsmLibraryitemsFolder extends IbmtsmItemsFolder {
  subsystem: string = 'library';
}
export class IbmtsmVolumeitemsFolder extends IbmtsmItemsFolder {
  subsystem: string = 'volume';
}
export class IbmtsmNodeitemsFolder extends IbmtsmItemsFolder {
  subsystem: string = 'node';
}
export class IbmtsmDatabaseitemsFolder extends IbmtsmItemsFolder {
  subsystem: string = 'device';
}
export class IbmtsmDriveitemsFolder extends IbmtsmItemsFolder {
  subsystem: string = 'drive';
}



export class IbmtsmMetrics {
  static Metric = class extends Metric {
    constructor(subsystem: string, metric: string) {
      super();
      this.metric = metric;

      const definition = MetricsWrapper.getMetric(ClassKey.BACKUP, HWTYPE, subsystem, metric);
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
export class IbmtsmOverviewPage extends IbmtsmSingleItemPage {
  subsystem: string = 'device';

  async getPage() {
    let title = "this.title";
    let tabs: Tab[] = [];

    const itemsPropertiesRepository = getDataSource().getRepository(CustomTable);
    const confDefinitions = MetricsWrapper.getConfiguration(ClassKey.BACKUP, HWTYPE, this.subsystem);

    let devices = await this.objectItemsRepository.find({
      where: {
        hw_type: HWTYPE,
        subsystem: this.subsystem,
      }
    });
    let deviceIds = devices.map(item => item.item_id);
    let tableBoxes: { [key: string]: Box; } = {};

    let tableDefinitions = ['Device', 'server_name', 'platform', 'version', 'server_hla', 'server_lla', 'crossdefine', 'database_name', 'last_reorg', 'last_backup_date'];

    let table = new Table();
    let jsonBodyArray = await itemsPropertiesRepository.find({ where: { item_id: In(deviceIds), table_name: In(['device_configuration', 'db']) } });
    let header;
    let rows = [];

    for (const item of devices) {
      let id = item.item_id;
      let body = { Device: item.label };
      for (let jsonBody of jsonBodyArray) {
        if (jsonBody.item_id !== id) {
          continue;
        }
        Object.assign(body, ...JSON.parse(jsonBody.table_contents));
      }
      let tableBody = await getTableInfoFromJSON([body], tableDefinitions, confDefinitions);
      header = tableBody.header;
      rows.push(...tableBody.rows);
    }

    table.fillTableAtOnce(header, rows);
    let nodes = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: "node",
    });
    let activities = await this.objectItemsRepository.findBy({
      label: In(["BACKUP", "ARCHIVE"]),
      hw_type: this.hwType,
      subsystem: "activity",
    });
    let libraries = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: "library",
    });
    let pools = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: "pool",
    });

    const tableBox = table.generateBox();

    tabs.push({
      title: 'Day',
      content: [
        tableBox,
        overviewBody("day", deviceIds, activities, pools, nodes, libraries, true),
      ],
    });
    tabs.push({
      title: 'Week',
      content: [
        tableBox,
        overviewBody("week", deviceIds, activities, pools, nodes, libraries, true),
      ],
    });
    tabs.push({
      title: 'Month',
      content: [
        tableBox,
        overviewBody("month", deviceIds, activities, pools, nodes, libraries, true),
      ],
    });
    tabs.push({
      title: 'Year',
      content: [
        tableBox,
        overviewBody("year", deviceIds, activities, pools, nodes, libraries, true),
      ],
    });

    this.page = new Page(title, tabs);

    return this.page;
  }
}
export class IbmtsmDeviceoverviewPage extends IbmtsmSingleItemPage {
  subsystem: string = 'device';

  async getPage() {
    let title = "this.title";
    let tabs: Tab[] = [];

    const summary = await (new Summary(this.itemId, this.request)).gen();
    if (summary) {
      tabs.push(summary);
    }

    this.page = new Page(title, tabs);

    return this.page;
  }
}
export class IbmtsmDeviceconfigurationPage extends IbmtsmSingleItemPage {
  subsystem: string = 'device';

  async getPage() {
    let title = "this.title";
    let tabs: Tab[] = [];

    tabs.push({
      title: 'Configuration',
      lazyContent: createLazyContentURL('ibmtsm', 'Deviceconfiguration', 'Configuration', this.itemId)
    });
    tabs.push({
      title: 'Path',
      lazyContent: createLazyContentURL('ibmtsm', 'Deviceconfiguration', 'Path', this.itemId)
    });
    tabs.push({
      title: 'Nodes',
      lazyContent: createLazyContentURL('ibmtsm', 'Deviceconfiguration', 'Nodes', this.itemId)
    });
    tabs.push({
      title: 'Database',
      lazyContent: createLazyContentURL('ibmtsm', 'Deviceconfiguration', 'Database', this.itemId)
    });
    tabs.push({
      title: 'Activity log',
      lazyContent: createLazyContentURL('ibmtsm', 'Deviceconfiguration', 'Activity log', this.itemId)
    });

    this.page = new Page(title, tabs);

    return this.page;
  }

  async getTab(tab: string) {
    const itemsPropertiesRepository = getDataSource().getRepository(CustomTable);

    let tableDefinitions = {
      device_configuration: ['server_name', 'platform', 'version', 'server_hla', 'server_lla', 'crossdefine', 'licensecompliance'],
      fullpath: ['source_name', 'library', 'drive', 'serial', 'device', 'drive_state', 'volume', 'drive_online', 'path_online'],
      path: ['device', 'source_name', 'source_type', 'destination_name', 'destination_type', 'online'],
      drives: ['library_name', 'drive_name', 'wwn', 'drive_state', 'online'],
      volume: ['volume_name', 'stgpool_name', 'write_errors', 'read_errors', 'status', 'access'],
      db: ['database_name', 'full_dev_class', 'encrypt_db_backup', 'compress_db_backups', 'last_reorg', 'last_backup_date'],
      log: ['active_log_dir', 'arch_log_dir', 'afailover_log_dir', 'mirror_log_dir'],
      node: ['node_name', 'nodetype', 'platform', 'client_version', 'client_level', 'client_os_level', 'lastsess_duration', 'lastsess_mediawait', 'lastacc_time', 'locked'],
      filespaces: ['filespace_name', 'node_name', 'filespace_type', 'macaddr', 'utilization_percent', 'last_backup_complete', 'last_snapshot_complete'],
      associations: ['node_name', 'schedule_name', 'description', 'objects', 'starttime', 'perunits', 'dayofweek'],
      adminevent: ['schedule_name', 'scheduled_start', 'elaptime', 'status'],
      activlog: ['date_time', 'severity', 'message', 'originator', 'nodename', 'ownername'],
    };

    if (tab === 'Configuration') {
      return {
        title: 'Configuration',
        content: await getJSONTableBox(itemsPropertiesRepository, this.itemId, this.subsystem, {
          "device_configuration": tableDefinitions["device_configuration"]
        }),
      };
    }
    if (tab === 'Path') {
      return {
        title: 'Path',
        content: await getJSONTableBox(itemsPropertiesRepository, this.itemId, this.subsystem, {
          "fullpath": tableDefinitions["fullpath"],
          "path": tableDefinitions["path"],
          "drives": tableDefinitions["drives"],
          "volume": tableDefinitions["volume"],
        }),
      };
    }
    else if (tab === 'Nodes') {
      return {
        title: 'Nodes',
        content: await getJSONTableBox(itemsPropertiesRepository, this.itemId, this.subsystem, {
          "node": tableDefinitions["node"],
          "associations": tableDefinitions["associations"],
          "filespaces": tableDefinitions["filespaces"],
        }),
      };
    }
    else if (tab === 'Database') {
      return {
        title: 'Database',
        content: await getJSONTableBox(itemsPropertiesRepository, this.itemId, this.subsystem, {
          "db": tableDefinitions["db"],
          "log": tableDefinitions["log"],
        }),
      };
    }
    else if (tab === 'Admin Events') {
      return {
        title: 'Admin Events',
        content: await getJSONTableBox(itemsPropertiesRepository, this.itemId, this.subsystem, {
          "adminevent": tableDefinitions["adminevent"]
        }),
      };
    }
    else if (tab === 'Activity log') {
      return {
        title: 'Activity log',
        content: await getJSONTableBox(itemsPropertiesRepository, this.itemId, this.subsystem, {
          "activlog": tableDefinitions["activlog"]
        }),
      };
    }
    else {
      throw new NotFoundException();
    }
  }
}
export class IbmtsmTotalhealthstatusPage extends IbmtsmSingleItemPage {
  subsystem: string = 'device';

  async getPage() {
    let title = "this.title";
    let tabs: Tab[] = [];

    const itemsPropertiesRepository = getDataSource().getRepository(CustomTable);
    const confDefinitions = MetricsWrapper.getConfiguration(ClassKey.BACKUP, HWTYPE, this.subsystem);

    let devices = await this.objectItemsRepository.find({
      where: {
        hw_type: HWTYPE,
        subsystem: this.subsystem,
      }
    });
    // ACL filter
    devices = await ACLCheck.filterObjectItemsWithRequest(this.request, devices);

    let tableDefinitions = ["server_name", "element_name", "element", "element_string", "activity_date", "activity_name", "element_state"];

    let deviceIds = devices.map(item => item.item_id);
    let table = new Table();
    let jsonBodyArray = await itemsPropertiesRepository.find({ where: { item_id: In(deviceIds), table_name: In(['monstatus']) } });

    // one table row per monstatus event of every device
    let events = jsonBodyArray.flatMap(jsonBody => JSON.parse(jsonBody.table_contents));
    let tableBody = await getTableInfoFromJSON(events, tableDefinitions, confDefinitions);
    table.fillTableAtOnce(tableBody.header, tableBody.rows);

    const hs = new HealthStatus().setAcl(this.request);
    const gs = await hs.getGlobalStatus(ClassKey.BACKUP, 'ibmtsm');

    tabs.push({
      title: 'Status',
      content: [await hs.getGlobalStatusHsBox('all', gs)],
    });

    tabs.push({
      title: 'Events',
      content: [table.generateBox()],
    });

    this.page = new Page(title, tabs);

    return this.page;
  }
}
export class IbmtsmHealthstatusPage extends IbmtsmSingleItemPage {
  subsystem: string = 'device';

  async getPage() {
    let title = "this.title";
    let tabs: Tab[] = [];

    const itemsPropertiesRepository = getDataSource().getRepository(CustomTable);
    const confDefinitions = MetricsWrapper.getConfiguration(ClassKey.BACKUP, HWTYPE, this.subsystem);

    let tableBoxes: { [key: string]: Box; } = {};

    let tableDefinitions = {
      monstatus: ["server_name", "element_name", "element", "element string", "activity_date", "activity_name", "element_state"],
    };

    for (const tableName of Object.keys(tableDefinitions)) {
      let table = new Table();
      let jsonBody = await itemsPropertiesRepository.findOneBy({ item_id: this.itemId, table_name: tableName });
      if (jsonBody) {
        let body = await getTableInfoFromJSON(JSON.parse(jsonBody.table_contents), tableDefinitions[tableName], confDefinitions);
        table.fillTableAtOnce(body.header, body.rows);
        tableBoxes[tableName] = table.generateBox();
      }
    }

    tabs.push({
      title: 'Events',
      content: tableBoxes["monstatus"] ? [tableBoxes["monstatus"]] : [],
    });

    this.page = new Page(title, tabs);

    return this.page;
  }
}
export class IbmtsmNodeeventsPage extends IbmtsmSingleItemPage {
  subsystem: string = 'device';

  async getPage() {
    let title = "this.title";
    let tabs: Tab[] = [];

    tabs.push({
      title: 'Events Daily',
      lazyContent: createLazyContentURL('ibmtsm', 'Nodeevents', 'EventsDaily', this.itemId)
    });

    tabs.push({
      title: 'Events Weekly',
      lazyContent: createLazyContentURL('ibmtsm', 'Nodeevents', 'EventsWeekly', this.itemId)
    });

    tabs.push({
      title: 'Events Monthly',
      lazyContent: createLazyContentURL('ibmtsm', 'Nodeevents', 'EventsMonthly', this.itemId)
    });

    this.page = new Page(title, tabs);

    return this.page;
  }

  async getTab(tab: string) {
    const itemsPropertiesRepository = getDataSource().getRepository(CustomTable);

    let tableDefinitions = {
      nodeeventhour: ["node_name", "scheduled_start", "schedule_name", "elaptime", "status"],
      nodeeventday: ["node_name", "scheduled_start", "schedule_name", "elaptime", "status"],
      nodeeventweek: ["node_name", "scheduled_start", "schedule_name", "elaptime", "status"],
    };

    if (tab === 'EventsDaily') {
      return {
        title: 'Events Daily',
        content: await getJSONTableBox(itemsPropertiesRepository, this.itemId, this.subsystem, {
          "nodeeventhour": tableDefinitions["nodeeventhour"],
        }),
      };
    }
    if (tab === 'EventsWeekly') {
      return {
        title: 'Events Weekly',
        content: await getJSONTableBox(itemsPropertiesRepository, this.itemId, this.subsystem, {
          "nodeeventday": tableDefinitions["nodeeventday"],
        }),
      };
    }
    else if (tab === 'EventsMonthly') {
      return {
        title: 'Events Monthly',
        content: await getJSONTableBox(itemsPropertiesRepository, this.itemId, this.subsystem, {
          "nodeeventweek": tableDefinitions["nodeeventweek"],
        }),
      };
    }
    else {
      throw new NotFoundException();
    }
  }
}
export class IbmtsmNodeadmineventsPage extends IbmtsmSingleItemPage {
  subsystem: string = 'device';

  async getPage() {
    let title = "this.title";
    let tabs: Tab[] = [];

    tabs.push({
      title: 'Events Daily',
      lazyContent: createLazyContentURL('ibmtsm', 'Nodeadminevents', 'EventsDaily', this.itemId)
    });

    tabs.push({
      title: 'Events Weekly',
      lazyContent: createLazyContentURL('ibmtsm', 'Nodeadminevents', 'EventsWeekly', this.itemId)
    });

    tabs.push({
      title: 'Events Monthly',
      lazyContent: createLazyContentURL('ibmtsm', 'Nodeadminevents', 'EventsMonthly', this.itemId)
    });

    this.page = new Page(title, tabs);

    return this.page;
  }

  async getTab(tab: string) {
    const itemsPropertiesRepository = getDataSource().getRepository(CustomTable);

    let tableDefinitions = {
      admineventhour: ["node_name", "scheduled_start", "schedule_name", "elaptime", "status"],
      admineventday: ["node_name", "scheduled_start", "schedule_name", "elaptime", "status"],
      admineventweek: ["node_name", "scheduled_start", "schedule_name", "elaptime", "status"],
    };

    if (tab === 'EventsDaily') {
      return {
        title: 'Events Daily',
        content: await getJSONTableBox(itemsPropertiesRepository, this.itemId, this.subsystem, {
          "admineventhour": tableDefinitions["admineventhour"],
        }),
      };
    }
    if (tab === 'EventsWeekly') {
      return {
        title: 'Events Weekly',
        content: await getJSONTableBox(itemsPropertiesRepository, this.itemId, this.subsystem, {
          "admineventday": tableDefinitions["admineventday"],
        }),
      };
    }
    else if (tab === 'EventsMonthly') {
      return {
        title: 'Events Monthly',
        content: await getJSONTableBox(itemsPropertiesRepository, this.itemId, this.subsystem, {
          "admineventweek": tableDefinitions["admineventweek"],
        }),
      };
    }
    else {
      throw new NotFoundException();
    }
  }
}

export class IbmtsmNodewinvirtualPage extends IbmtsmSingleItemPage {
  subsystem: string = 'device';

  async getPage() {
    let title = "this.title";
    let tabs: Tab[] = [];

    tabs.push({
      title: 'Events Daily',
      lazyContent: createLazyContentURL('ibmtsm', 'nodewinvirtual', 'EventsDaily', this.itemId)
    });

    tabs.push({
      title: 'Events Weekly',
      lazyContent: createLazyContentURL('ibmtsm', 'nodewinvirtual', 'EventsWeekly', this.itemId)
    });

    tabs.push({
      title: 'Events Monthly',
      lazyContent: createLazyContentURL('ibmtsm', 'nodewinvirtual', 'EventsMonthly', this.itemId)
    });

    this.page = new Page(title, tabs);

    return this.page;
  }

  async getTab(tab: string) {
    const itemsPropertiesRepository = getDataSource().getRepository(CustomTable);

    let tableDefinitions = {
      winvirtualhour: ["domain", "node_name", "start_time", "end_time", "successful", "failed", "completion_code"],
      winvirtualday: ["domain", "node_name", "start_time", "end_time", "successful", "failed", "completion_code"],
      winvirtualweek: ["domain", "node_name", "start_time", "end_time", "successful", "failed", "completion_code"],
    };

    if (tab === 'EventsDaily') {
      return {
        title: 'Events Daily',
        content: await getJSONTableBox(itemsPropertiesRepository, this.itemId, this.subsystem, {
          "winvirtualhour": tableDefinitions["winvirtualhour"],
        }),
      };
    }
    if (tab === 'EventsWeekly') {
      return {
        title: 'Events Weekly',
        content: await getJSONTableBox(itemsPropertiesRepository, this.itemId, this.subsystem, {
          "winvirtualday": tableDefinitions["winvirtualday"],
        }),
      };
    }
    else if (tab === 'EventsMonthly') {
      return {
        title: 'Events Monthly',
        content: await getJSONTableBox(itemsPropertiesRepository, this.itemId, this.subsystem, {
          "winvirtualweek": tableDefinitions["winvirtualweek"],
        }),
      };
    }
    else {
      throw new NotFoundException();
    }
  }
}

export class IbmtsmDevicesurPage extends IbmtsmSingleItemPage {
  subsystem: string = 'device';

  async getPage() {
    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        item_id: this.itemId
      }
    });

    const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.IBMTSM, this.subsystem, items.map(item => item.item_id));
    tabFactory.addTab("Total", [
      { metric: "totalsurocc", default: MPDefault.LINE },
      { metric: "totalsurretocc", default: MPDefault.LINE },
      { metric: "frontend_cap", default: MPDefault.LINE },
    ]);
    tabFactory.addTab("Backend Backup", [
      { metric: "totalsurocc", default: MPDefault.LINE },
    ]);
    tabFactory.addTab("Backend Archive", [
      { metric: "totalsurretocc", default: MPDefault.LINE },
    ]);
    tabFactory.addTab("Frontend", [
      { metric: "frontend_cap", default: MPDefault.LINE },
    ]);

    this.page = new Page("Capacity", tabFactory.getTabs());
    return this.page;
  }
}

export class IbmtsmDevicetotalsPage extends IbmtsmSingleItemPage {
  subsystem: string = 'device';

  async getPage() {
    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        item_id: this.itemId
      }
    });

    const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.IBMTSM, this.subsystem, items.map(item => item.item_id));
    tabFactory.addTab("Scratched", [
      { metric: "private", default: MPDefault.AREA_STACKED },
      { metric: "scratch", default: MPDefault.AREA_STACKED }
    ]);
    tabFactory.addTab("Volume", [
      { metric: "volumes_count", color: Color.ibmTsm.device.volume.count, default: MPDefault.LINE },
      { metric: "volumes_count_error", color: Color.ibmTsm.device.volume.error, default: MPDefault.LINE },
      { metric: "volumes_nonaccess", color: Color.ibmTsm.device.volume.noAccess, default: MPDefault.LINE },
    ]);
    tabFactory.addTab("Node", [
      { metric: "nodes_count", color: Color.ibmTsm.device.node.count, default: MPDefault.LINE },
      { metric: "nodes_count_locked", color: Color.ibmTsm.device.node.locked, default: MPDefault.LINE },
    ]);

    this.page = new Page("Capacity", tabFactory.getTabs());
    return this.page;
  }
}

export class IbmtsmDatabasecapacityPage extends IbmtsmSingleItemPage {
  subsystem: string = 'device';

  async getPage() {
    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        item_id: this.itemId
      },
    });

    const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.IBMTSM, this.subsystem, items.map(item => item.item_id));
    tabFactory.addTab("Capacity", [
      { metric: "db_capacity_free", color: Color.ibmTsm.database.capacity.free, default: MPDefault.AREA_STACKED },
      { metric: "db_capacity_used", color: Color.ibmTsm.database.capacity.used, default: MPDefault.AREA_STACKED }
    ]);
    tabFactory.addTab("Hit Ratio", [
      { metric: "cache_hit_ration", default: MPDefault.LINE },
      { metric: "buffer_hit_ratio", default: MPDefault.LINE },
    ]);


    this.page = new Page("Capacity", tabFactory.getTabs());
    return this.page;
  }
}

export class IbmtsmDriveusagePage extends IbmtsmSingleItemPage {
  subsystem: string = 'drive';

  async getPage() {
    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: {
          _parent: true
        }
      }
    });

    const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.IBMTSM, this.subsystem, items.map(item => item.item_id));
    tabFactory.addTab("Usage", { metric: "usage_max", default: MPDefault.AREA_STACKED }, { setAggregated: true });


    let tabs = [];
    const itemsPropertiesRepository = getDataSource().getRepository(CustomTable);
    const confDefinitions = MetricsWrapper.getConfiguration(ClassKey.BACKUP, HWTYPE, this.subsystem);

    let tableBoxes: { [key: string]: Box; } = {};

    let tableDefinitions = {
      driveusagehour: ["drive_name", "start_time", "end_time", "minutes"],
    };

    for (const tableName of Object.keys(tableDefinitions)) {
      let table = new Table();
      let jsonBody = await itemsPropertiesRepository.findOneBy({ item_id: this.itemId, table_name: tableName });
      if (jsonBody) {
        let body = await getTableInfoFromJSON(JSON.parse(jsonBody.table_contents), tableDefinitions[tableName], confDefinitions);
        table.fillTableAtOnce(body.header, body.rows);
        tableBoxes[tableName] = table.generateBox();
      }
    }

    tabs.push({
      title: 'Usage Table',
      content: tableBoxes["driveusagehour"] ? [tableBoxes["driveusagehour"]] : [],
    });

    this.page = new Page("Usage", [...tabFactory.getTabs(), ...tabs]);
    return this.page;
  }
}

export class IbmtsmDatabaselogcapacityPage extends IbmtsmSingleItemPage {
  subsystem: string = 'device';

  async getPage() {
    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        item_id: this.itemId
      },
    });

    const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.IBMTSM, this.subsystem, items.map(item => item.item_id));
    tabFactory.addTab("Log", [
      { metric: "log_capacity_free", color: Color.ibmTsm.log.free, default: MPDefault.AREA_STACKED },
      { metric: "log_capacity_used", color: Color.ibmTsm.log.used, default: MPDefault.AREA_STACKED }
    ]);
    tabFactory.addTab("Active", [
      { metric: "active_capacity_free", color: Color.ibmTsm.log.active.free, default: MPDefault.AREA_STACKED },
      { metric: "active_capacity_used", color: Color.ibmTsm.log.active.used, default: MPDefault.AREA_STACKED }
    ]);
    tabFactory.addTab("Failover", [
      { metric: "failover_capacity_free", color: Color.ibmTsm.log.failover.free, default: MPDefault.AREA_STACKED },
      { metric: "failover_capacity_used", color: Color.ibmTsm.log.failover.used, default: MPDefault.AREA_STACKED }
    ]);
    tabFactory.addTab("Archive", [
      { metric: "archive_capacity_free", color: Color.ibmTsm.log.archive.free, default: MPDefault.AREA_STACKED },
      { metric: "archive_capacity_used", color: Color.ibmTsm.log.archive.used, default: MPDefault.AREA_STACKED }
    ]);
    tabFactory.addTab("Mirror", [
      { metric: "mirror_capacity_free", color: Color.ibmTsm.log.mirror.free, default: MPDefault.AREA_STACKED },
      { metric: "mirror_capacity_used", color: Color.ibmTsm.log.mirror.used, default: MPDefault.AREA_STACKED }
    ]);

    this.page = new Page("Capacity", tabFactory.getTabs());
    return this.page;
  }
}
export class IbmtsmPoolcapacityPage extends IbmtsmSingleItemPage {
  subsystem: string = 'pool';

  async getPage() {
    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: {
          _parent: true
        }
      }
    });

    const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.IBMTSM, this.subsystem, items.map(item => item.item_id));
    tabFactory.addTab("Utilized", { metric: "utilization_percent", default: MPDefault.LINE }, { setAggregated: true });
    tabFactory.addTab("Used", { metric: "capacity_used", color: Color.ibmTsm.pool.used, default: MPDefault.AREA_STACKED }, { setAggregated: true });
    tabFactory.addTab("Free", { metric: "capacity_free", color: Color.ibmTsm.pool.free, default: MPDefault.AREA_STACKED }, { setAggregated: true });
    tabFactory.addTab("Scratched", [
      { metric: "scratch_used", color: Color.ibmTsm.pool.scratched, default: MPDefault.AREA_STACKED }
    ], { setAggregated: true });

    this.page = new Page("Capacity", tabFactory.getTabs());
    return this.page;
  }
}

export class IbmtsmActivitycapacityPage extends IbmtsmSingleItemPage {
  subsystem: string = 'activity';

  async getPage() {
    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: {
          _parent: true
        }
      }
    });

    const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.IBMTSM, this.subsystem, items.map(item => item.item_id));
    tabFactory.addTab("Used", { metric: "capacity_used", color: Color.ibmTsm.activity.used, default: MPDefault.AREA_STACKED }, { setAggregated: true });
    tabFactory.addTab("Failed", { metric: "files_failed", default: MPDefault.AREA_STACKED }, { setAggregated: true });
    tabFactory.addTab("Affected", { metric: "files_affected", default: MPDefault.AREA_STACKED }, { setAggregated: true });
    tabFactory.addTab("Examined", { metric: "files_examined", default: MPDefault.AREA_STACKED }, { setAggregated: true });
    tabFactory.addTab("Protected", { metric: "capacity_protected", default: MPDefault.AREA_STACKED }, { setAggregated: true });
    tabFactory.addTab("Written", { metric: "capacity_written", default: MPDefault.AREA_STACKED }, { setAggregated: true });
    tabFactory.addTab("Compression", { metric: "compression_saving", default: MPDefault.AREA_STACKED }, { setAggregated: true });
    this.page = new Page("Capacity", tabFactory.getTabs());
    return this.page;
  }
}
export class IbmtsmLibrarycapacityPage extends IbmtsmSingleItemPage {
  subsystem: string = 'library';

  async getPage() {
    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: {
          _parent: true
        }
      }
    });

    const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.IBMTSM, this.subsystem, items.map(item => item.item_id));
    tabFactory.addTab("Scratch Ratio", { metric: "scratch_ratio", default: MPDefault.LINE }, { setAggregated: true });
    tabFactory.addTab("Scratched", { metric: "scratch", default: MPDefault.AREA_STACKED }, { setAggregated: true });
    tabFactory.addTab("Private", { metric: "private", default: MPDefault.AREA_STACKED }, { setAggregated: true });

    this.page = new Page("Capacity", tabFactory.getTabs());
    return this.page;
  }
}
export class IbmtsmVolumecapacityPage extends IbmtsmSingleItemPage {
  subsystem: string = 'volume';

  async getPage() {
    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: {
          _parent: true
        }
      }
    });

    const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.IBMTSM, this.subsystem, items.map(item => item.item_id));
    tabFactory.addTab("Utilized", { metric: "utilization_percent", default: MPDefault.LINE }, { setAggregated: true });
    tabFactory.addTab("Used", { metric: "capacity_used", color: Color.ibmTsm.volume.used, default: MPDefault.AREA_STACKED }, { setAggregated: true });
    tabFactory.addTab("Free", { metric: "capacity_free", color: Color.ibmTsm.volume.free, default: MPDefault.AREA_STACKED }, { setAggregated: true });

    this.page = new Page("Capacity", tabFactory.getTabs());
    return this.page;
  }
}

export class IbmtsmNodecapacityPage extends IbmtsmSingleItemPage {
  subsystem: string = 'node';

  async getPage() {
    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: {
          _parent: true
        }
      }
    });

    const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.IBMTSM, this.subsystem, items.map(item => item.item_id));
    tabFactory.addTab("Utilized", { metric: "utilization_percent", default: MPDefault.LINE }, { setAggregated: true });
    tabFactory.addTab("Backup", { metric: "backup_capacity_total", default: MPDefault.AREA_STACKED }, { setAggregated: true });
    tabFactory.addTab("Archive", { metric: "archive_capacity_total", default: MPDefault.AREA_STACKED }, { setAggregated: true });
    tabFactory.addTab("Used", { metric: "capacity_used", color: Color.ibmTsm.node.used, default: MPDefault.AREA_STACKED }, { setAggregated: true });
    tabFactory.addTab("Free", { metric: "capacity_free", color: Color.ibmTsm.node.free, default: MPDefault.AREA_STACKED }, { setAggregated: true });
    tabFactory.addTab("Files", { metric: "files_count", default: MPDefault.AREA_STACKED }, { setAggregated: true });
    tabFactory.addTab("Errored Schedules", { metric: "schedule_errored", default: MPDefault.AREA_STACKED }, { setAggregated: true, skipNull: true });
    tabFactory.addTab("Errored VMs", { metric: "vms_errored", default: MPDefault.AREA_STACKED }, { setAggregated: true, skipNull: true });

    this.page = new Page("Capacity", tabFactory.getTabs());
    return this.page;
  }
}

export class IbmtsmPoolitemPage extends IbmtsmSingleItemPage {
  subsystem: string = 'pool';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Pool ' + (item !== null ? item.label : this.itemId);

    const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.IBMTSM, this.subsystem, [item.item_id]);
    tabFactory.addTab("Capacity", [
      { metric: "capacity_free", color: Color.ibmTsm.pool.free, default: MPDefault.AREA_STACKED },
      { metric: "capacity_used", color: Color.ibmTsm.pool.used, default: MPDefault.AREA_STACKED },
    ]);
    tabFactory.addTab("Utilized", { metric: "utilization_percent", default: MPDefault.LINE });
    tabFactory.addTab("Scratch", [
      { metric: "scratch_max", default: MPDefault.LINE },
      { metric: "scratch_used", color: Color.ibmTsm.pool.scratched, default: MPDefault.AREA }
    ]);

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}
export class IbmtsmActivityitemPage extends IbmtsmSingleItemPage {
  subsystem: string = 'activity';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = this.subsystem + (item !== null ? item.label : this.itemId);

    const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.IBMTSM, this.subsystem, [item.item_id]);
    tabFactory.addTab("Used", { metric: "capacity_used", color: Color.ibmTsm.activity.used, default: MPDefault.LINE });
    tabFactory.addTab("Changes", [
      { metric: "files_examined", color: Color.ibmTsm.activity.examined, default: MPDefault.LINE },
      { metric: "failed", default: MPDefault.AREA_STACKED },
      { metric: "files_affected", default: MPDefault.AREA_STACKED }
    ]);
    tabFactory.addTab("Examined", { metric: "files_examined", default: MPDefault.LINE });
    tabFactory.addTab("Failed", { metric: "files_failed", default: MPDefault.LINE });
    tabFactory.addTab("Affected", { metric: "files_affected", default: MPDefault.LINE });
    tabFactory.addTab("Protected", { metric: "capacity_protected", default: MPDefault.LINE });
    tabFactory.addTab("Written", { metric: "capacity_written", default: MPDefault.LINE });
    tabFactory.addTab("Compression", { metric: "compression_saving", default: MPDefault.LINE });


    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}
export class IbmtsmLibraryitemPage extends IbmtsmSingleItemPage {
  subsystem: string = 'library';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = this.subsystem + (item !== null ? item.label : this.itemId);

    const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.IBMTSM, this.subsystem, [item.item_id]);
    tabFactory.addTab("Scratch", [
      { metric: "private", color: Color.ibmTsm.library.private, default: MPDefault.AREA_STACKED },
      { metric: "scratch", color: Color.ibmTsm.library.scratch, default: MPDefault.AREA_STACKED }
    ]);

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class IbmtsmVolumeitemPage extends IbmtsmSingleItemPage {
  subsystem: string = 'volume';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = this.subsystem + (item !== null ? item.label : this.itemId);

    const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.IBMTSM, this.subsystem, [item.item_id]);
    tabFactory.addTab("Capacity", [
      { metric: "capacity_free", color: Color.ibmTsm.volume.free, default: MPDefault.AREA_STACKED },
      { metric: "capacity_used", color: Color.ibmTsm.volume.used, default: MPDefault.AREA_STACKED },
    ]);
    tabFactory.addTab("Utilized", { metric: "utilization_percent", default: MPDefault.LINE });

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class IbmtsmNodeitemPage extends IbmtsmSingleItemPage {
  subsystem: string = 'node';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = this.subsystem + (item !== null ? item.label : this.itemId);

    const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.IBMTSM, this.subsystem, [item.item_id]);
    tabFactory.addTab("Utilized", { metric: "utilization_percent", default: MPDefault.LINE });
    tabFactory.addTab("Backup", { metric: "backup_capacity_total", default: MPDefault.LINE });
    tabFactory.addTab("Archive", { metric: "archive_capacity_total", default: MPDefault.LINE });
    tabFactory.addTab("Capacity", [
      { metric: "capacity_free", color: Color.ibmTsm.node.free, default: MPDefault.AREA_STACKED },
      { metric: "capacity_used", color: Color.ibmTsm.node.used, default: MPDefault.AREA_STACKED },
    ]);
    tabFactory.addTab("Files", { metric: "files_count", default: MPDefault.LINE });


    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class IbmtsmDriveitemPage extends IbmtsmSingleItemPage {
  subsystem: string = 'drive';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = this.subsystem + (item !== null ? item.label : this.itemId);

    const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.IBMTSM, this.subsystem, [item.item_id]);
    tabFactory.addTab("Usage", { metric: "usage_max", default: MPDefault.AREA_STACKED });

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

function overviewBody(interval: 'day' | 'week' | 'month' | 'year', deviceIds: string[], activities: ObjectItem[], pools: ObjectItem[], nodes: ObjectItem[], libraries: ObjectItem[], total?: boolean) {
  return {
    type: BOX_TYPE.MultiGraphBox,
    graphs: [
      new GraphBuilder(ClassKey.BACKUP, HwTypeKey.IBMTSM, "activity")
        .addItems(activities.map(activity => activity.item_id))
        .setAggregated()
        .addMetric("capacity_used", 'area', true)
        .setLabel('Activity')
        .setParent(total ? {
          label: 'Device',
          subsystem: 'device'
        } : undefined)
        .setGraphLabel(`Device - Backup + Archived (Last ${interval})`)
        .generateSingleGraph(interval),

      new GraphBuilder(ClassKey.BACKUP, HwTypeKey.IBMTSM, "pool")
        .addItems(pools.map(pool => pool.item_id))
        .setAggregated()
        .setLabel('Pool')
        .setParent(total ? {
          label: 'Device',
          subsystem: 'device'
        } : undefined)
        .addMetric("utilization_percent", 'line', false)
        .setGraphLabel(`Pool - Utilized (Last ${interval})`)
        .generateSingleGraph(interval),

      new GraphBuilder(ClassKey.BACKUP, HwTypeKey.IBMTSM, "node")
        .addItems(nodes.map(node => node.item_id))
        .setAggregated()
        .addMetric("backup_capacity_total", 'area', true)
        .setLabel('Node')
        .setParent(total ? {
          label: 'Device',
          subsystem: 'device'
        } : undefined)
        .setGraphLabel(`Node - Backup (Last ${interval})`)
        .generateSingleGraph(interval),

      new GraphBuilder(ClassKey.BACKUP, HwTypeKey.IBMTSM, "node")
        .addItems(nodes.map(node => node.item_id))
        .setAggregated()
        .addMetric("archive_capacity_total", 'area', true)
        .setLabel('Node')
        .setParent(total ? {
          label: 'Device',
          subsystem: 'device'
        } : undefined)
        .setGraphLabel(`Node - Archived (Last ${interval})`)
        .generateSingleGraph(interval),

      new GraphBuilder(ClassKey.BACKUP, HwTypeKey.IBMTSM, "node")
        .addItems(nodes.map(node => node.item_id))
        .setAggregated()
        .addMetric("schedule_errored", 'area', true)
        .setLabel('Node')
        .setParent(total ? {
          label: 'Device',
          subsystem: 'device'
        } : undefined)
        .setGraphLabel(`Node - Errored Schedules (Last ${interval})`)
        .generateSingleGraph(interval),

      new GraphBuilder(ClassKey.BACKUP, HwTypeKey.IBMTSM, "device")
        .addItems(deviceIds)
        .setAggregated()
        .addMetric("schedule_missed", 'area', true)
        .setGraphLabel(`Errored Admin Schedules (Last ${interval})`)
        .generateSingleGraph(interval),

      new GraphBuilder(ClassKey.BACKUP, HwTypeKey.IBMTSM, "device")
        .addItems(deviceIds)
        .setAggregated()
        .addMetric("vms_errored", 'area', true)
        .setGraphLabel(`Errored VMs (Last ${interval})`)
        .generateSingleGraph(interval),

      new GraphBuilder(ClassKey.BACKUP, HwTypeKey.IBMTSM, "device")
        .addItems(deviceIds)
        .setAggregated()
        .setLabel('Device')
        .addMetric("scratch_ratio", 'line', false)
        .setGraphLabel(`Device - Scratch Ratio (Last ${interval})`)
        .generateSingleGraph(interval),

      new GraphBuilder(ClassKey.BACKUP, HwTypeKey.IBMTSM, "library")
        .addItems(libraries.map(library => library.item_id))
        .setAggregated()
        .setLabel('Library')
        .setParent(total ? {
          label: 'Device',
          subsystem: 'device'
        } : undefined)
        .addMetric("scratch_ratio", 'line', false)
        .setGraphLabel(`Library - Scratch Ratio (Last ${interval})`)
        .generateSingleGraph(interval),

      new GraphBuilder(ClassKey.BACKUP, HwTypeKey.IBMTSM, "node")
        .addItems(nodes.map(node => node.item_id))
        .setAggregated()
        .setLabel('Node')
        .setParent(total ? {
          label: 'Device',
          subsystem: 'device'
        } : undefined)
        .addMetric("files_count", 'area', true)
        .setGraphLabel(`Node - Files (Last ${interval})`)
        .generateSingleGraph(interval),

      new GraphBuilder(ClassKey.BACKUP, HwTypeKey.IBMTSM, "device")
        .addItems(deviceIds)
        .setAggregated()
        .setLabel('Device')
        .addMetric("nodes_count_locked", 'area', true)
        .setGraphLabel(`Device - Locked Nodes (Last ${interval})`)
        .generateSingleGraph(interval),

      new GraphBuilder(ClassKey.BACKUP, HwTypeKey.IBMTSM, "device")
        .addItems(deviceIds)
        .setAggregated()
        .setLabel('Device')
        .addMetric("scratch", 'area', true)
        .setGraphLabel(`Device - Scratched volumes (Last ${interval})`)
        .generateSingleGraph(interval),
    ]
  } as MultiGraphBox<GraphBaseInterval>;
}



async function getJSONTableBox(IPRepo, itemId, subsystem, tableDefinitions) {
  const confDefinitions = MetricsWrapper.getConfiguration(ClassKey.BACKUP, HWTYPE, subsystem);
  let tableBoxes: Box[] = [];

  for (const tableName of Object.keys(tableDefinitions)) {
    let table = new Table();
    let jsonBody = await IPRepo.findOneBy({ item_id: itemId, table_name: tableName });
    if (!jsonBody || !('table_contents' in jsonBody)) {
      tableBoxes.push(...[]);
      continue;
    }
    let body = await getTableInfoFromJSON(JSON.parse(jsonBody.table_contents), tableDefinitions[tableName], confDefinitions);
    table.fillTableAtOnce(body?.header, body?.rows);
    tableBoxes.push(table.generateBox());
  }

  return tableBoxes;
}
