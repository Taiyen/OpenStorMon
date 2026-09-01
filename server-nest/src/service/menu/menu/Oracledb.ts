import { BOX_TYPE, CHART_TYPE, GRAPH_INTERVAL, METRIC_AGGREGATE } from '@xormon/common/constants/pageResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@xormon/common/menuResponse.dto';
import { Box, ChartType, FourGraphBox, GraphBaseInterval, Metric, MultiGraphBox, Page, Tab } from '@xormon/common/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants'; import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { In, IsNull, Not } from 'typeorm';
import { HealthStatus } from './HealthStatus';
import { getTableInfoFromJSON, Table } from './Table';
import { Top } from './Top';
import { AbstractFolder, AbstractPage } from "./AbstractMenu";
import { Color } from '@const/color.constants';
import { MPDefault, TabFactory } from './TabFactory';
import { Summary } from './Summary';
import { getDatabaseAgent, LinuxServerPage } from './Linux';
import { filterChildren } from "../utils";

// menu folders
export class OracledbFolder extends AbstractFolder {
  hwType: string = 'oracledb';
}

export class OracledbSubsystemFolder extends OracledbFolder {
  subsystem: string;
  itemId: string;

  constructor(itemId?: string) {
    super();
    if (itemId !== null) {
      this.itemId = itemId;
    }
  }
}

export class OracledbRootFolder extends OracledbFolder {
  async getChildrenAcl() {
    let menuItems = [];

    let items = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: "instance",
    });

    for (let item of items) {
      let path = this.hwType + '/' + "instance" + '?ids=' + item.item_id;
      const menuLink = new MenuLink(item.label, path, "instance", item.item_id);
      menuLink.subsystem = "instance";
      menuItems.push(menuLink);
    }

    return menuItems;
  }





  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Total', this.hwType + '/totalconfiguration', 'totalconfiguration'));
    menuItems.push(new MenuLink('Health Status', this.hwType + '/health-status', 'health-status'));
    menuItems.push(new MenuLink('DB TOP', this.hwType + '/top', 'top'));

    let path = this.hwType + '/hosts';
    menuItems.push(new MenuFolder("Hosts", path, this.hwType, "hosts", "true", OracledbHostsFolder));


    let menugroups = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: "menugroup",
    });
    menugroups.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    for (let item of menugroups) {
      let path = this.hwType + '/' + "group" + '?ids=' + item.item_id;
      menuItems.push(new MenuFolder(item.label, path, this.hwType, "group", item.item_id, OracledbGroupFolder));
    }

    //let subsystem_server = 'odbfolder';
    //let servers = await this.objectItemsRepository.findBy({
    //  hw_type: this.hwType,
    //  subsystem: subsystem_server,
    //});
    //
    //for (let item of servers) {
    //  let path = this.hwType + '/' + subsystem_server + '?ids=' + item.item_id;
    //  menuItems.push(new MenuFolder(item.label, path, this.hwType, subsystem_server, item.item_id));
    //}

    this.children = menuItems;

    return menuItems;
  }

}

export class OracledbHostsFolder extends OracledbSubsystemFolder {
  subsystem: string = 'odbfolder';

  async getChildren() {
    let menuItems = [];
    let subsystems = ['instance'];

    menuItems.push(new MenuLink('Total', this.hwType + '/hosttotal', 'total'));
    let path = this.hwType + '/hostitems';
    menuItems.push(new MenuFolder("Items", path, this.hwType, "hostitems", "true", OracledbHostitemsFolder));

    this.children = menuItems;

    return menuItems;
  }
}

export class OracledbHostitemsFolder extends OracledbSubsystemFolder {
  subsystem: string = 'odbfolder';

  async getChildren() {
    let menuItems = [];

    let hosts = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: "host",
    });
    for (const host of hosts) {
      menuItems.push(new MenuLink(host.label, this.hwType + '/host?item_id=' + host.item_id, 'host', host.item_id));
    }

    this.children = menuItems;

    return menuItems;
  }
}

export class OracledbGroupFolder extends OracledbSubsystemFolder {
  subsystem: string;

  async getChildren() {
    let menuItems = [];

    let objectItemsRepository = getDataSource().getRepository(ObjectItem);
    let items = await objectItemsRepository.find({
      where: {
        parents: {
          _parent: {
            item_id: this.itemId,
          },
        },
        subsystem: In(['odbfolder', 'submenugroup'])
      },
      relations: { parents: { _parent: true } }
    });
    for (const item of items) {
      if (item.subsystem === "odbfolder") {
        let path = this.hwType + '/' + "odbfolder" + '?ids=' + item.item_id;
        menuItems.push(new MenuFolder(item.label, path, this.hwType, "odbfolder", item.item_id, OracledbOdbfolderFolder));
      } else if (item.subsystem === "submenugroup") {
        let path = this.hwType + '/' + "submenugroup" + '?ids=' + item.item_id;
        menuItems.push(new MenuFolder(item.label, path, this.hwType, "submenugroup", item.item_id, OracledbSubmenugroupFolder));
      }
    }

    this.children = menuItems;

    return menuItems;
  }
}

export class OracledbSubmenugroupFolder extends OracledbSubsystemFolder {
  subsystem: string;

  async getChildren() {
    let menuItems = [];

    let objectItemsRepository = getDataSource().getRepository(ObjectItem);

    let items = await objectItemsRepository.find({
      where: {
        parents: {
          _parent: {
            item_id: this.itemId,
          }
        },
        subsystem: 'odbfolder'
      },
      relations: { parents: { _parent: true } }
    });
    for (const item of items) {
      if (item.subsystem === "odbfolder") {
        let path = this.hwType + '/' + "odbfolder" + '?ids=' + item.item_id;
        menuItems.push(new MenuFolder(item.label, path, this.hwType, "odbfolder", item.item_id, OracledbOdbfolderFolder));
      }
    }

    this.children = menuItems;

    return menuItems;
  }
}

export class OracledbOdbfolderFolder extends OracledbSubsystemFolder {
  subsystem: string = 'odbfolder';

  async isStandalone() {
    const manager = getDataSource();

    let tableRes = await manager.query(
      "SELECT * FROM hostcfg hcfg INNER JOIN hostcfg_relations cr on hcfg.hostcfg_id = cr.hostcfg_id WHERE cr.item_id ='" + this.itemId + "' ORDER BY hcfg.hostcfg_id DESC LIMIT 1;"
    );

    //console.log(tableRes);
    if (tableRes && 'data' in tableRes && tableRes.data.type.toLowerCase() === 'standalone') {
      return true;
    } else {
      return false;
    }
  }
  async getChildren() {
    let menuItems = [];
    let subsystems = ['instance'];

    let tableRes = await getDataSource()
      .createQueryBuilder()
      .select('*')
      .from('hostcfg', 'hcfg')
      .innerJoin('hostcfg_relations', 'cr', 'hcfg.hostcfg_id = cr.hostcfg_id')
      .where('cr.item_id = :item_id', { item_id: this.itemId })
      .getRawOne();

    menuItems.push(new MenuLink('Summary', this.hwType + '/summary?item_id=' + this.itemId, 'summary'));
    menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration?item_id=' + this.itemId, 'configuration'));
    //menuItems.push(new MenuLink('Health Status', this.hwType + '/health-status', 'health-status'));
    menuItems.push(new MenuLink('Tablespaces', this.hwType + '/tablespaces?item_id=' + this.itemId, 'tablespaces'));
    menuItems.push(new MenuLink('Datafiles', this.hwType + '/datafiles?item_id=' + this.itemId, 'datafiles'));
    for (let childSubsystem of subsystems) {
      let childSubsystemItems = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: childSubsystem,
          parents: {
            _parent: {
              item_id: this.itemId
            }
          }
        },
        relations: {
          parents: {
            _parent: true
          }
        }
      });

      if (childSubsystemItems !== null) {
        let path = '';
        if (tableRes && 'data' in tableRes && tableRes.data.type !== 'Standalone') {
          path = this.hwType + '/totals' + (this.itemId !== null ? '?ids=' + this.itemId : '');
          menuItems.push(new MenuFolder('Total', path, this.hwType, childSubsystem, this.itemId, OracledbTotalsFolder));
        }

        if (tableRes && 'data' in tableRes && tableRes.data.type.includes('RAC')) {
          path = this.hwType + '/Globalcache' + (this.itemId !== null ? '?ids=' + this.itemId : '');
          menuItems.push(new MenuFolder('Global Cache', path, this.hwType, childSubsystem, this.itemId, OracledbGlobalcacheFolder));
        }

        if (tableRes && 'data' in tableRes && tableRes.data.type.includes('Multitenant')) {
          path = this.hwType + '/MultitenantInstances' + (this.itemId !== null ? '?ids=' + this.itemId : '');
          menuItems.push(new MenuFolder('Instances', path, this.hwType, childSubsystem, this.itemId, OracledbMultitenantInstancesFolder));
        } else {
          path = this.hwType + '/instances' + (this.itemId !== null ? '?ids=' + this.itemId : '');
          menuItems.push(new MenuFolder('Instances', path, this.hwType, childSubsystem, this.itemId, OracledbInstancesFolder));
        }
      }
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class OracledbChildSubsystemFolder extends OracledbSubsystemFolder {
  subsystem: string;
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
          let path = this.hwType + '/' + this.subsystem + '?item_id=' + item.item_id;
          menuItems.push(new MenuLink(item.label, path, this.subsystem, item.item_id));
        }
      }
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class OracledbInstancesFolder extends OracledbSubsystemFolder {
  subsystem: string = 'instance';
  itemId: string;

  // pages: items
  async getChildren() {
    let menuItems = [];
    if (this.itemId) {
      let items = await this.objectItemsRepository.find({ where: { hw_type: this.hwType, subsystem: this.subsystem, parents: { _parent: { item_id: this.itemId } } }, relations: { parents: { _parent: true } } });
      //console.log("PARENTS for " + this.itemId + "(" + typeof(this.itemId ) + ") are " + parentChildren);
      for (let item of items) {
        let path = this.hwType + '/' + this.subsystem + '?ids=' + item.item_id;
        menuItems.push(new MenuFolder(item.label, path, this.hwType, this.subsystem, item.item_id, OracledbInstanceFolder));
      }
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class OracledbMultitenantInstancesFolder extends OracledbSubsystemFolder {
  subsystem: string = 'instance';
  itemId: string;

  // pages: items
  async getChildren() {
    let menuItems = [];

    if (this.itemId) {
      let items = await this.objectItemsRepository.find({ where: { hw_type: this.hwType, subsystem: this.subsystem, parents: { _parent: { item_id: this.itemId } } }, relations: { parents: { _parent: true }, children: true } });

      for (let item of items) {
        if (item.children.length) {
          let path = this.hwType + '/MultitenantInstance' + '?ids=' + item.item_id;
          menuItems.push(new MenuFolder(item.label, path, this.hwType, this.subsystem, item.item_id, OracledbMultitenantInstanceFolder));
        }
      }
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class OracledbTotalsFolder extends OracledbSubsystemFolder {
  subsystem: string = 'instance';
  itemId: string;

  // pages: items
  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('CPU', this.hwType + '/cputotal?item_id=' + this.itemId, 'cputotal'));
    menuItems.push(new MenuLink('IO', this.hwType + '/iototal?item_id=' + this.itemId, 'iototal'));
    menuItems.push(new MenuLink('Data', this.hwType + '/datatotal?item_id=' + this.itemId, 'datatotal'));
    menuItems.push(new MenuLink('SGA data', this.hwType + '/sga-datatotal?item_id=' + this.itemId, 'sga-datatotal'));
    menuItems.push(new MenuLink('Session', this.hwType + '/sessiontotal?item_id=' + this.itemId, 'sessiontotal'));
    menuItems.push(new MenuLink('SQL query', this.hwType + '/sql-querytotal?item_id=' + this.itemId, 'sql-querytotal'));
    menuItems.push(new MenuLink('Network', this.hwType + '/networktotal?item_id=' + this.itemId, 'networktotal'));
    menuItems.push(new MenuLink('Ratio', this.hwType + '/ratiototal?item_id=' + this.itemId, 'ratiototal'));
    menuItems.push(new MenuLink('Latency', this.hwType + '/latencytotal?item_id=' + this.itemId, 'latencytotal'));
    //menuItems.push(new MenuLink('Wait class', this.hwType + '/wait-classtotal?item_id=' + this.itemId, 'wait-classtotal'));

    return menuItems;
  }
}

export class OracledbPdbsFolder extends OracledbSubsystemFolder {
  subsystem: string = 'instance';
  itemId: string;
  skipId: string;
  // pages: items
  async getChildren() {
    let menuItems = [];

    if (this.itemId) {
      let items = await this.objectItemsRepository.find({ where: { hw_type: this.hwType, subsystem: this.subsystem, parents: { parent: this.itemId } } });
      for (let item of items) {
        let path = item.hw_type + '/instance' + '?ids=' + item.item_id;
        menuItems.push(new MenuFolder(item.label, path, item.hw_type, item.subsystem, item.item_id, OracledbInstanceFolder));
      }
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class OracledbGlobalcacheFolder extends OracledbSubsystemFolder {
  subsystem: string = 'instance';

  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Global cache', this.hwType + '/global-cache?item_id=' + this.itemId, 'global-cache'));
    menuItems.push(new MenuLink('View one', this.hwType + '/viewone?item_id=' + this.itemId, 'viewone'));
    menuItems.push(new MenuLink('View two', this.hwType + '/viewtwo?item_id=' + this.itemId, 'viewtwo'));
    menuItems.push(new MenuLink('View three', this.hwType + '/viewthree?item_id=' + this.itemId, 'viewthree'));
    menuItems.push(new MenuLink('View four', this.hwType + '/viewfour?item_id=' + this.itemId, 'viewfour'));
    menuItems.push(new MenuLink('View five', this.hwType + '/viewfive?item_id=' + this.itemId, 'viewfive'));

    this.children = menuItems;
    return menuItems;
  }
}

export class OracledbInstanceFolder extends OracledbSubsystemFolder {
  subsystem: string = 'instance';

  async getChildren() {
    let menuItems = [];
    let subsystems = ['instance'];

    menuItems.push(new MenuLink('Summary', this.hwType + '/summary?item_id=' + this.itemId, 'summary'));
    if (await getDatabaseAgent(this.itemId)) {
      menuItems.push(new MenuLink('OS Agent', this.hwType + '/os-agent?item_id=' + this.itemId, 'os-agent', this.itemId));
    }


    menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration?item_id=' + this.itemId, 'configuration'));
    menuItems.push(new MenuLink('Capacity', this.hwType + '/capacity?item_id=' + this.itemId, 'capacity'));
    menuItems.push(new MenuLink('CPU', this.hwType + '/cpu?item_id=' + this.itemId, 'cpu', this.itemId));
    menuItems.push(new MenuLink('IO', this.hwType + '/io?item_id=' + this.itemId, 'io'));
    menuItems.push(new MenuLink('Data', this.hwType + '/data?item_id=' + this.itemId, 'data'));
    menuItems.push(new MenuLink('SGA data', this.hwType + '/sga-data?item_id=' + this.itemId, 'sga-data'));
    menuItems.push(new MenuLink('Session', this.hwType + '/session?item_id=' + this.itemId, 'session'));
    menuItems.push(new MenuLink('SQL query', this.hwType + '/sql-query?item_id=' + this.itemId, 'sql-query'));
    menuItems.push(new MenuLink('Network', this.hwType + '/network?item_id=' + this.itemId, 'network'));
    menuItems.push(new MenuLink('Ratio', this.hwType + '/ratio?item_id=' + this.itemId, 'ratio'));
    menuItems.push(new MenuLink('Latency', this.hwType + '/latency?item_id=' + this.itemId, 'latency'));

    let datafilePath = this.hwType + '/datafiles' + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("Datafiles", datafilePath, this.hwType, 'datafile', this.itemId, OracledbDatafilesFolder));
    let tablespacePath = this.hwType + '/tablespaces' + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("Tablespaces", tablespacePath, this.hwType, 'tablespace', this.itemId, OracledbTablespacesFolder));
    //menuItems.push(new MenuLink('Wait class', this.hwType + '/wait-class?item_id=' + this.itemId, 'wait-class'));

    this.children = menuItems;
    return menuItems;
  }
}

export class OracledbMultitenantInstanceFolder extends OracledbSubsystemFolder {
  subsystem: string = 'instance';

  async getChildren() {
    let menuItems = [];
    let subsystems = ['instance'];

    menuItems.push(new MenuLink('Summary', this.hwType + '/summary?item_id=' + this.itemId, 'summary'));

    menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration?item_id=' + this.itemId, 'configuration'));
    menuItems.push(new MenuLink('Capacity', this.hwType + '/capacity?item_id=' + this.itemId, 'capacity'));
    menuItems.push(new MenuLink('CPU', this.hwType + '/cpu?item_id=' + this.itemId, 'cpu', this.itemId));
    menuItems.push(new MenuLink('IO', this.hwType + '/io?item_id=' + this.itemId, 'io'));
    menuItems.push(new MenuLink('Data', this.hwType + '/data?item_id=' + this.itemId, 'data'));
    menuItems.push(new MenuLink('SGA data', this.hwType + '/sga-data?item_id=' + this.itemId, 'sga-data'));
    menuItems.push(new MenuLink('Session', this.hwType + '/session?item_id=' + this.itemId, 'session'));
    menuItems.push(new MenuLink('SQL query', this.hwType + '/sql-query?item_id=' + this.itemId, 'sql-query'));
    menuItems.push(new MenuLink('Network', this.hwType + '/network?item_id=' + this.itemId, 'network'));
    menuItems.push(new MenuLink('Ratio', this.hwType + '/ratio?item_id=' + this.itemId, 'ratio'));
    menuItems.push(new MenuLink('Latency', this.hwType + '/latency?item_id=' + this.itemId, 'latency'));
    let datafilePath = this.hwType + '/datafiles' + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("Datafiles", datafilePath, this.hwType, 'datafile', this.itemId, OracledbDatafilesFolder));
    let tablespacePath = this.hwType + '/tablespaces' + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("Tablespaces", tablespacePath, this.hwType, 'tablespace', this.itemId, OracledbTablespacesFolder));
    //menuItems.push(new MenuLink('Wait class', this.hwType + '/wait-class?item_id=' + this.itemId, 'wait-class'));

    for (let childSubsystem of subsystems) {

      let path = '';

      path = this.hwType + '/pdbs' + (this.itemId !== null ? '?ids=' + this.itemId : '');
      menuItems.push(new MenuFolder('PDBs', path, this.hwType, childSubsystem, this.itemId, OracledbPdbsFolder));
    }

    this.children = menuItems;
    return menuItems;
  }
}

export class OracledbPage extends AbstractPage {
  hwType: string = 'oracledb';
  rootFolder: Newable<AbstractFolder> = OracledbRootFolder;
  withItemId: boolean = true;
}

export abstract class OracledbSingleItemPage extends OracledbPage {
  withItemId: boolean;
  subsystem: string;
  itemId: string;
  parentSubsystem: string = 'odbfolder';
  parentId: string;
}

export class OracledbTopPage extends OracledbPage {
  title: string = 'DB TOP';

  async getPage() {
    const top = new Top();
    top.setSubsystem('oracledb', 'instance');
    top.setParentSubsystem('odbfolder');
    top.setAcl(this.request);

    const tabs = await top.genTabs();
    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export class OracledbTotalconfigurationPage extends OracledbPage {
  subsystem = 'instance';
  title: string = 'Configuration';


  async getPage() {
    let title = 'Configuration';
    let tabs = [];
    let uuids = await getAllDbs(this.subsystem, this.hwType, 'all');
    let content = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, "instance", uuids);

    tabFactory.addTab('CPU', [
      { metric: 'CPUUsagePerSec', color: Color.metric.primary, default: MPDefault.AREA_STACKED },
    ], undefined, undefined, true);
    tabFactory.addTab('Block Changes', [
      { metric: 'DBBlockChangesPerSec', color: Color.metric.primary, default: MPDefault.LINE },
    ], undefined, undefined, true);
    tabFactory.addTab('Logical Read', [
      { metric: 'LogicalReadsPerSec', color: Color.metric.primary, default: MPDefault.LINE },
    ], undefined, undefined, true);
    tabFactory.addTab('Used', [
      { metric: 'used', color: Color.metric.primary, default: MPDefault.LINE },
    ], undefined, undefined, true);
    tabFactory.addTab('Free', [
      { metric: 'free', color: Color.metric.primary, default: MPDefault.LINE },
    ], undefined, undefined, true);
    tabFactory.addTab('Log size', [
      { metric: 'log_capacity', color: Color.metric.primary, default: MPDefault.LINE },
    ], undefined, undefined, true);

    let serverTable = await gen_table('Main info', uuids[0], {
      'DB name': 'DB name',
      'Unique name': 'Unique name',
      'Instance name': 'Instance name',
      'Version': 'Version',
      'Host name': 'Host name',
      'Status': 'Status',
      'Open mode': 'Open mode',
      'Startup': 'Startup',
      'Archive mode': 'Archive mode',
      'Flashback activate': 'Flashback activate',
      'Logins': 'Logins',
      'Force logging': 'Force logging',
      'Instance role': 'Instance role',
      'RAM_GB': 'Memory total\n[GiB]',
      'CPUS': 'CPUs',
      'CDB': 'CDB',
      'Edition': 'Edition',
      'Platform': 'Platform',
      'DBID': 'DBID',
    });
    if (serverTable) {
      content.push(serverTable.generateBox());
    }

    tabs.push(...tabFactory.getTabs(), {
      title: 'Main',
      content: content,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OracledbHealthstatusPage extends OracledbPage {
  title: string = 'Health Status';

  async getPage() {
    let title = 'Health Status';
    let tabs = [];
    // hs per device
    let healthStatus = await new HealthStatus().setAcl(this.request).useDeviceAliasColumn(true).useClickableAlias(false).useLinkToItem(true).getHsTableBoxByParameters("instance", "database", "Database", "oracledb");
    tabs.push({
      title: 'Health Status',
      content: [healthStatus],
    });

    const alertHistory = await gen_table('Alert History', this.itemId, { 'CREATION_TIME': 'Creation time', 'MESSAGE_LEVEL': 'Message level', 'MESSAGE_TYPE': 'Messagetype', 'RESOLUTION': 'Resolution', 'REASON': 'Reason' });
    tabs.push({
      title: 'Alert History',
      content: [alertHistory.generateBox()],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OracledbConfigurationPage extends OracledbSingleItemPage {
  subsystem = 'instance';
  title: string = 'Configuration';

  async getPage() {
    let id = this.itemId;
    let title = 'Configuration';
    let tabs = [];

    const itemsPropertiesRepository = getDataSource().getRepository(ItemProperty);


    let serverTable = await gen_table('Main info', id, {
      'DB name': 'DB name',
      'Unique name': 'Unique name',
      'Instance name': 'Instance name',
      'Version': 'Version',
      'Host name': 'Host name',
      'Status': 'Status',
      'Open mode': 'Open mode',
      'Startup': 'Startup',
      'Archive mode': 'Archive mode',
      'Flashback activate': 'Flashback activate',
      'Logins': 'Logins',
      'Force logging': 'Force logging',
      'Instance role': 'Instance role',
      'RAM_GB': 'Memory total\n[GiB]',
      'CPUS': 'CPUs',
      'CDB': 'CDB',
      'Edition': 'Edition',
      'Platform': 'Platform',
      'DBID': 'DBID',
    });

    tabs.push({
      title: 'Main',
      content: [serverTable.generateBox()],
    });

    serverTable = await gen_table('SGA info', id, {
      'Instance': 'Instance',
      'Pool name': 'Pool name',
      'Pool size MB': 'Pool size\n[MiB]'
    });

    tabs.push({
      title: 'SGA',
      content: [serverTable.generateBox()],
    });

    let tableDefinitions = {
      'Tablespace info': [
        'name',
        'size',
        'allocated_size',
        'max_size',
        'used_percentage',
      ],
    };

    tabs.push({
      title: 'Tablespace info',
      content: await getJSONTableBox(itemsPropertiesRepository, id, this.subsystem, {
        'Tablespace info': tableDefinitions['Tablespace info']
      })
    });

    serverTable = await gen_table('Installed DB components', id, { 'Component': 'Component', 'DATE': 'Date', 'VERSION': 'Version', 'STATUS': 'Status' });

    tabs.push({
      title: 'Installed DB components',
      content: [serverTable.generateBox()],
    });

    serverTable = await gen_table('Upgrade, Downgrade info', id, { 'ID': 'ID', 'COMMENTS': 'Comments', 'NAMESPACE': 'Namespace', 'ACTION': 'Action', 'VERSION': 'Version' });

    tabs.push({
      title: 'Upgrade, Downgrade info',
      content: [serverTable.generateBox()],
    });

    serverTable = await gen_table('PSU, patches info', id, { 'ID': 'ID', 'DATE': 'Date', 'VERSION': 'Version', 'STATUS': 'Status' });

    tabs.push({
      title: 'PSU, patches info',
      content: [serverTable.generateBox()],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OracledbDatafilesPage extends OracledbSingleItemPage {
  title: string = 'Datafiles';
  subsystem: string = 'instance';

  async getPage() {
    let id = this.itemId;
    let title = 'Datafiles';
    let tabs = [];

    const itemsPropertiesRepository = getDataSource().getRepository(ItemProperty);
    const confDefinitions = MetricsWrapper.getConfiguration(ClassKey.DATABASE, HwTypeKey.ORACLEDB, this.subsystem);

    let tableDefinitions = [
      'Datafile',
      'Physical Reads',
      'Physical Writes',
      'Avg write wait ms',
      'Avg read wait ms',
      'Read/Write %',
    ];

    const jsonBody = await itemsPropertiesRepository.findOneBy({ item_id: id, property_name: In(['IO Read Write per datafile']) });

    let table = new Table();
    if (jsonBody || 'property_value' in jsonBody) {
      const body = getTableInfoFromJSON(JSON.parse(jsonBody.property_value), tableDefinitions, confDefinitions);
      table.fillTableAtOnce(body?.header, body?.rows);
    }

    tabs.push({
      title: 'Datafiles',
      content: [table.generateBox()],
    });


    const datafiles = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.ORACLEDB,
        subsystem: "datafile",
        parents: {
          _parent: {
            item_id: this.itemId,
          },
        },
      },
      relations: { parents: { _parent: true } }
    });

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, 'datafile', datafiles.map(i => i.item_id));
    tabFactory.addTab("Used %", [
      { metric: 'capacity_percent', default: MPDefault.LINE },
    ], "Datafile", { label: "Tablespace", subsystem: "tablespace" }, true);
    tabFactory.addTab("Used", [
      { metric: 'capacity_used', default: MPDefault.AREA_STACKED },
    ], undefined, undefined, true);
    tabFactory.addTab("Free", [
      { metric: 'capacity_free', default: MPDefault.AREA_STACKED },
    ], "Datafile", { label: "Tablespace", subsystem: "tablespace" }, true);
    tabFactory.addTab("Total IO", [
      { metric: 'read', default: MPDefault.AREA_STACKED },
      { metric: 'write', default: MPDefault.AREA_STACKED },
    ], "Datafile", { label: "Tablespace", subsystem: "tablespace" }, true);
    tabFactory.addTab("Read IO", [
      { metric: 'read', default: MPDefault.AREA_STACKED },
    ], "Datafile", { label: "Tablespace", subsystem: "tablespace" }, true);
    tabFactory.addTab("Write IO", [
      { metric: 'write', default: MPDefault.AREA_STACKED },
    ], "Datafile", { label: "Tablespace", subsystem: "tablespace" }, true);
    tabFactory.addTab("Total Latency", [
      { metric: 'latency_read', default: MPDefault.LINE },
      { metric: 'latency_write', default: MPDefault.LINE },
    ], "Datafile", { label: "Tablespace", subsystem: "tablespace" }, true);
    tabFactory.addTab("Read Latency", [
      { metric: 'latency_read', default: MPDefault.LINE },
    ], "Datafile", { label: "Tablespace", subsystem: "tablespace" }, true);
    tabFactory.addTab("Write Latency", [
      { metric: 'latency_write', default: MPDefault.LINE },
    ], "Datafile", { label: "Tablespace", subsystem: "tablespace" }, true);

    tabs.push(...tabFactory.getTabs());


    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OracledbTablespacesPage extends OracledbSingleItemPage {
  title: string = 'Tablespaces';
  subsystem: string = 'instance';

  async getPage() {
    let id = this.itemId;
    let title = 'Tablespaces';
    let tabs = [];

    const itemsPropertiesRepository = getDataSource().getRepository(ItemProperty);

    let tableDefinitions = {
      'Tablespace info': [
        'name',
        'size',
        'allocated_size',
        'max_size',
        'used_percentage',
      ],
    };

    tabs.push({
      title: 'Tablespace info',
      content: await getJSONTableBox(itemsPropertiesRepository, id, this.subsystem, {
        'Tablespace info': tableDefinitions['Tablespace info']
      })
    });

    const datafiles = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.ORACLEDB,
        subsystem: "tablespace",
        parents: {
          _parent: {
            item_id: this.itemId,
          },
        },
      },
      relations: { parents: { _parent: true } }
    });

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, 'tablespace', datafiles.map(i => i.item_id));
    tabFactory.addTab("Used %", [
      { metric: 'capacity_percent', default: MPDefault.LINE },
    ], undefined, undefined, true);
    tabFactory.addTab("Used", [
      { metric: 'capacity_used', default: MPDefault.AREA_STACKED },
    ], undefined, undefined, true);
    tabFactory.addTab("Free", [
      { metric: 'capacity_free', default: MPDefault.AREA_STACKED },
    ], undefined, undefined, true);
    tabFactory.addTab("Total IO", [
      { metric: 'read', default: MPDefault.AREA_STACKED },
      { metric: 'write', default: MPDefault.AREA_STACKED },
    ], undefined, undefined, true);
    tabFactory.addTab("Read IO", [
      { metric: 'read', default: MPDefault.AREA_STACKED },
    ], undefined, undefined, true);
    tabFactory.addTab("Write IO", [
      { metric: 'write', default: MPDefault.AREA_STACKED },
    ], undefined, undefined, true);
    tabFactory.addTab("Total Latency", [
      { metric: 'latency_read', default: MPDefault.LINE },
      { metric: 'latency_write', default: MPDefault.LINE },
    ], undefined, undefined, true);
    tabFactory.addTab("Read Latency", [
      { metric: 'latency_read', default: MPDefault.LINE },
    ], undefined, undefined, true);
    tabFactory.addTab("Write Latency", [
      { metric: 'latency_write', default: MPDefault.LINE },
    ], undefined, undefined, true);

    tabs.push(...tabFactory.getTabs());


    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OracledbDatafilesFolder extends OracledbSubsystemFolder {
  subsystem: string = 'datafile';
  itemId: string;

  // pages: items
  async _get() {
    let menuItems = [];

    menuItems.push(new MenuLink('Datafiles', this.hwType + '/datafiles?item_id=' + this.itemId, 'datafiles', this.itemId));

    let path = this.hwType + `/${this.subsystem}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, OracledbDatafileitemsFolder));

    this.children = menuItems;

    return menuItems;
  }

  async getChildren() {
    let menuItems = [];
    menuItems.push(...(await this._get()));

    return menuItems;
  }

  async getChildrenAcl() {
    return await filterChildren(this, OracledbDatafileitemsFolder);
  }
}

export class OracledbTablespacesFolder extends OracledbSubsystemFolder {
  subsystem: string = 'tablespace';
  itemId: string;

  // pages: items
  async _get() {
    let menuItems = [];

    menuItems.push(new MenuLink('Tablespaces', this.hwType + '/tablespaces?item_id=' + this.itemId, 'tablespaces', this.itemId));

    let path = this.hwType + `/${this.subsystem}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, OracledbTablespaceitemsFolder));

    this.children = menuItems;

    return menuItems;
  }

  async getChildren() {
    let menuItems = [];
    menuItems.push(...(await this._get()));

    return menuItems;
  }

  async getChildrenAcl() {
    return await filterChildren(this, OracledbTablespaceitemsFolder);
  }
}

export class OracledbItemsFolder extends OracledbSubsystemFolder {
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


export class OracledbDatafileitemsFolder extends OracledbItemsFolder {
  subsystem: string = 'datafile';
}

export class OracledbTablespaceitemsFolder extends OracledbItemsFolder {
  subsystem: string = 'tablespace';
}

export class OracledbDatafileitemPage extends OracledbSingleItemPage {
  subsystem = 'datafile';
  title: string = 'IO';
  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const datafiles = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.ORACLEDB,
        subsystem: "datafile",
        item_id: this.itemId,
      },
      relations: { parents: { _parent: true } }
    });

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, 'datafile', datafiles.map(i => i.item_id));
    tabFactory.addTab("Used %", [
      { metric: 'capacity_percent', default: MPDefault.LINE },
    ], "Datafile", { label: "Tablespace", subsystem: "tablespace" }, true);
    tabFactory.addTab("Used", [
      { metric: 'capacity_used', default: MPDefault.AREA_STACKED },
    ], "Datafile", { label: "Tablespace", subsystem: "tablespace" }, true);
    tabFactory.addTab("Free", [
      { metric: 'capacity_free', default: MPDefault.AREA_STACKED },
    ], "Datafile", { label: "Tablespace", subsystem: "tablespace" }, true);
    tabFactory.addTab("Total IO", [
      { metric: 'read', default: MPDefault.AREA_STACKED },
      { metric: 'write', default: MPDefault.AREA_STACKED },
    ], "Datafile", { label: "Tablespace", subsystem: "tablespace" }, true);
    tabFactory.addTab("Read IO", [
      { metric: 'read', default: MPDefault.AREA_STACKED },
    ], "Datafile", { label: "Tablespace", subsystem: "tablespace" }, true);
    tabFactory.addTab("Write IO", [
      { metric: 'write', default: MPDefault.AREA_STACKED },
    ], "Datafile", { label: "Tablespace", subsystem: "tablespace" }, true);
    tabFactory.addTab("Total Latency", [
      { metric: 'latency_read', default: MPDefault.LINE },
      { metric: 'latency_write', default: MPDefault.LINE },
    ], "Datafile", { label: "Tablespace", subsystem: "tablespace" }, true);
    tabFactory.addTab("Read Latency", [
      { metric: 'latency_read', default: MPDefault.LINE },
    ], "Datafile", { label: "Tablespace", subsystem: "tablespace" }, true);
    tabFactory.addTab("Write Latency", [
      { metric: 'latency_write', default: MPDefault.LINE },
    ], "Datafile", { label: "Tablespace", subsystem: "tablespace" }, true);
    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));

    return this.page;
  }
}

export class OracledbTablespaceitemPage extends OracledbSingleItemPage {
  subsystem = 'tablespace';
  title: string = 'IO';
  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const datafiles = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.ORACLEDB,
        subsystem: "tablespace",
        item_id: this.itemId,
      },
      relations: { parents: { _parent: true } }
    });

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, 'tablespace', datafiles.map(i => i.item_id));
    tabFactory.addTab("Used %", [
      { metric: 'capacity_percent', default: MPDefault.LINE },
    ], undefined, undefined, true);
    tabFactory.addTab("Used", [
      { metric: 'capacity_used', default: MPDefault.AREA_STACKED },
    ], undefined, undefined, true);
    tabFactory.addTab("Free", [
      { metric: 'capacity_free', default: MPDefault.AREA_STACKED },
    ], undefined, undefined, true);
    tabFactory.addTab("Total IO", [
      { metric: 'read', default: MPDefault.AREA_STACKED },
      { metric: 'write', default: MPDefault.AREA_STACKED },
    ], undefined, undefined, true);
    tabFactory.addTab("Read IO", [
      { metric: 'read', default: MPDefault.AREA_STACKED },
    ], undefined, undefined, true);
    tabFactory.addTab("Write IO", [
      { metric: 'write', default: MPDefault.AREA_STACKED },
    ], undefined, undefined, true);
    tabFactory.addTab("Total Latency", [
      { metric: 'latency_read', default: MPDefault.LINE },
      { metric: 'latency_write', default: MPDefault.LINE },
    ], undefined, undefined, true);
    tabFactory.addTab("Read Latency", [
      { metric: 'latency_read', default: MPDefault.LINE },
    ], undefined, undefined, true);
    tabFactory.addTab("Write Latency", [
      { metric: 'latency_write', default: MPDefault.LINE },
    ], undefined, undefined, true);
    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));

    return this.page;
  }
}

export class OracledbMetrics {
  static Metric = class extends Metric {
    subsystem: string;
    async init() {
      const metric = MetricsWrapper.getMetric(ClassKey.DATABASE, HwTypeKey.ORACLEDB, this.subsystem, this.metric);
      if (metric) {
        Object.assign(this, metric);
      }
      return this;
    }
  };

  // DB Read
  static BasicDbMetric = class extends OracledbMetrics.Metric {
    metric: string;
    type: ChartType;
    subsystem: string;
    stacked: boolean;
    order: number;
    color: string;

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
  static CheckpointMetric = class extends OracledbMetrics.Metric {
    subsystem: string = 'DB';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'buffers_checkpoint';
    order: number = 0;
    color: string;
  };
}

export class OracledbSummaryPage extends OracledbSingleItemPage {
  subsystem = 'instance';
  title: string = 'Summary';
  withItemId = true;

  async getPage() {
    let title = 'Summary';
    let tabs: Tab[] = [];
    let uuids = await getAllDbs(this.subsystem, this.hwType, this.itemId);
    if (uuids == undefined) {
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

export class OracledbOsagentPage extends OracledbSingleItemPage {
  async getPage() {
    const agent = await getDatabaseAgent(this.itemId);
    const agentPage = new LinuxServerPage(agent?.item_id ?? null, this.request);
    return agentPage.getPage();
  }
}

export class OracledbGlobalcachePage extends OracledbSingleItemPage {
  subsystem = 'instance';
  title: string = 'Global cache';

  async getPage() {
    let title = 'Global cache';
    let tabs = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, "instance", [this.itemId]);

    tabFactory.addTab('Avg get time', [
      { metric: 'GlobalCacheAverageCRGetTime', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'GlobalCacheAverageCurrentGetTime', color: Color.metric.tertiary, default: MPDefault.LINE },
    ]);
    tabFactory.addTab('Blocks recieved', [
      { metric: 'GCCRBlockReceivedPerSecond', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'GCCurrentBlockReceivedPerSecond', color: Color.metric.tertiary, default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class OracledbViewonePage extends OracledbSingleItemPage {
  subsystem = 'instance';
  title: string = 'View one';

  async getPage() {
    let title = 'View one';
    let tabs = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, "instance", [this.itemId]);

    tabFactory.addTab('View one', [
      { metric: 'gccrblock2way', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'gccurrentblock2way', color: Color.metric.secondary, default: MPDefault.LINE },
      { metric: 'gccrblock3way', color: Color.metric.tertiary, default: MPDefault.LINE },
      { metric: 'gccurrentblock3way', color: Color.metric.extended.first, default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class OracledbViewtwoPage extends OracledbSingleItemPage {
  subsystem = 'instance';
  title: string = 'View two';

  async getPage() {
    let title = 'View two';
    let tabs = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, "instance", [this.itemId]);

    tabFactory.addTab('View two', [
      { metric: 'gccrblockbusy', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'gccrblockcongested', color: Color.metric.tertiary, default: MPDefault.LINE },
      { metric: 'gccrgrant2way', color: Color.metric.secondary, default: MPDefault.LINE },
      { metric: 'gccrgrantcongested', color: Color.metric.extended.first, default: MPDefault.LINE },
      { metric: 'gccurrentblockbusy', color: Color.metric.extended.second, default: MPDefault.LINE },
      { metric: 'gccurrentblockcongested', color: Color.metric.extended.third, default: MPDefault.LINE },
      { metric: 'gccurrentgrant2way', color: Color.metric.extended.fourth, default: MPDefault.LINE },
      { metric: 'gccurrentgrantcongested', color: Color.metric.extended.fifth, default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class OracledbViewthreePage extends OracledbSingleItemPage {
  subsystem = 'instance';
  title: string = 'View three';

  async getPage() {
    let title = 'View three';
    let tabs = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, "instance", [this.itemId]);

    tabFactory.addTab('View three', [
      { metric: 'gccrblocklost', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'gccurrentblocklost', color: Color.metric.tertiary, default: MPDefault.LINE },
      { metric: 'GlobalCacheBlocksLost', color: Color.metric.secondary, default: MPDefault.LINE },
      { metric: 'GlobalCacheBlocksCorrupted', color: Color.metric.extended.first, default: MPDefault.LINE },
      { metric: 'gccrfailure', color: Color.metric.extended.second, default: MPDefault.LINE },
      { metric: 'gccurrentretry', color: Color.metric.extended.third, default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class OracledbViewfourPage extends OracledbSingleItemPage {
  subsystem = 'instance';
  title: string = 'View four';

  async getPage() {
    let title = 'View four';
    let tabs = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, "instance", [this.itemId]);

    tabFactory.addTab('View four', [
      { metric: 'gccurrentsplit', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'gccurrentmultiblockrequest', color: Color.metric.tertiary, default: MPDefault.LINE },
      { metric: 'gccurrentgrantbusy', color: Color.metric.secondary, default: MPDefault.LINE },
      { metric: 'gccrdiskread', color: Color.metric.extended.first, default: MPDefault.LINE },
      { metric: 'gccrmultiblockrequest', color: Color.metric.extended.second, default: MPDefault.LINE },
      { metric: 'gcbufferbusyacquire', color: Color.metric.extended.third, default: MPDefault.LINE },
      { metric: 'gcbufferbusyrelease', color: Color.metric.extended.fourth, default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class OracledbViewfivePage extends OracledbSingleItemPage {
  subsystem = 'instance';
  title: string = 'View five';

  async getPage() {
    let title = 'View five';
    let tabs = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, "instance", [this.itemId]);

    tabFactory.addTab('View five', [
      { metric: 'gcremaster', color: Color.metric.primary, default: MPDefault.LINE },
    ]);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class OracledbCapacityPage extends OracledbSingleItemPage {
  subsystem = 'instance';
  title: string = 'Capacity';

  async getPage() {
    let title = 'Capacity';
    let tabs = [];
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, "instance", [this.itemId]);

    tabFactory.addTab('Used', [
      { metric: 'used', color: Color.metric.primary, default: MPDefault.AREA },
      { metric: 'log_capacity', color: Color.metric.secondary, default: MPDefault.AREA },
      { metric: 'temp_files', color: Color.metric.tertiary, default: MPDefault.AREA },
      { metric: 'control_files', color: Color.metric.extended.first, default: MPDefault.AREA },
      { metric: 'free', color: Color.metric.extended.second, default: MPDefault.AREA },
    ]);
    tabFactory.addTab('Recovery file destination', [
      { metric: 'recoverysize', color: Color.metric.extended.fifth, default: MPDefault.LINE },
      { metric: 'recoveryused', color: Color.metric.tertiary, default: MPDefault.AREA },
    ]);

    let serverTable = await gen_table('Online Redo Logs', this.itemId, {
      'Group': 'Group',
      'Thread': 'Thread',
      'Group number': 'Group number',
      'Member': 'Member',
      'Size in MiB': 'Size in MiB',
      'Status': 'Status',
      'Archived': 'Archived',
      'Type': 'Type',
      'RDF': 'RDF',
      'Sequence': 'Sequence',
    });

    tabs.push({
      title: 'Online Redo Logs',
      content: [serverTable.generateBox()],
    });

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export abstract class OracledbHostPage extends OracledbSingleItemPage {
  subsystem = 'instance';
  total: boolean;

  async getPage() {
    let title = 'Summary';
    let tabs = [];
    let uuids = [this.itemId];
    let aggregated = this.total;
    if (this.total === true) {
      uuids = await getHosts(this.hwType, "host");
    } else {
      uuids = await getHosts(this.hwType, "host", this.itemId);
    }

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, "instance", uuids);

    tabFactory.addTab('CPU %', [
      { metric: 'HostCPUUtilization', color: Color.metric.primary, default: MPDefault.LINE },
    ], "Instance", { label: 'Host', subsystem: 'host' }, aggregated);

    tabFactory.addTab('CPU', [
      { metric: 'CPUUsagePerSec', color: Color.metric.primary, default: MPDefault.AREA_STACKED },
    ], "Instance", { label: 'Host', subsystem: 'host' }, aggregated);

    tabFactory.addTab('Block changes', [
      { metric: 'DBBlockChangesPerSec', color: Color.metric.primary, default: MPDefault.LINE },
    ], "Instance", { label: 'Host', subsystem: 'host' }, aggregated);

    tabFactory.addTab('LogicalReadsPerSec', [
      { metric: 'LogicalReadsPerSec', color: Color.metric.primary, default: MPDefault.LINE },
    ], "Instance", { label: 'Host', subsystem: 'host' }, aggregated);

    tabFactory.addTab('Used', [
      { metric: 'used', color: Color.metric.primary, default: MPDefault.LINE },
    ], "Instance", { label: 'Host', subsystem: 'host' }, aggregated);

    tabFactory.addTab('Free', [
      { metric: 'free', color: Color.metric.primary, default: MPDefault.LINE },
    ], "Instance", { label: 'Host', subsystem: 'host' }, aggregated);

    tabFactory.addTab('Log size', [
      { metric: 'log_capacity', color: Color.metric.primary, default: MPDefault.LINE },
    ], "Instance", { label: 'Host', subsystem: 'host' }, aggregated);

    this.page = new Page('Summary', tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export abstract class OracledbCpuPage extends OracledbSingleItemPage {
  subsystem = 'instance';
  total: boolean;

  async getPage() {
    let title = 'CPU';
    let tabs = [];
    let uuids = [this.itemId];
    let aggregated = this.total;
    if (this.total === true) {
      uuids = await getAllDbs(this.subsystem, this.hwType, this.itemId);
    }
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, "instance", uuids);
    tabFactory.addTab('CPU %', [
      { metric: 'HostCPUUtilization', color: Color.metric.primary, default: MPDefault.LINE },
    ], undefined, undefined, aggregated);
    tabFactory.addTab('CPU', [
      { metric: 'CPUUsagePerSec', color: Color.metric.primary, default: this.total ? MPDefault.AREA_STACKED : MPDefault.LINE },
    ], undefined, undefined, aggregated);
    tabFactory.addTab('CPU Usage/Txn', [
      { metric: 'CPUUsagePerTxn', color: Color.metric.primary, default: MPDefault.LINE },
    ], undefined, undefined, aggregated);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class OracledbIoPage extends OracledbSingleItemPage {
  subsystem = 'instance';
  title: string = 'IO';
  total: boolean;

  async getPage() {
    let title = 'IO';
    let tabs = [];
    let uuids = [this.itemId];
    let aggregated = this.total;
    if (this.total === true) {
      uuids = await getAllDbs(this.subsystem, this.hwType, this.itemId);
    }
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, "instance", uuids);
    tabFactory.addTab('Total', [
      { metric: 'IORequestsperSecond', color: Color.metric.primary, default: MPDefault.LINE },
    ], undefined, undefined, aggregated);
    tabFactory.addTab('Physical', [
      { metric: 'PhysicalReadsPerSec', color: Color.metric.iops.read, default: MPDefault.LINE },
      { metric: 'PhysicalWritesPerSec', color: Color.metric.iops.write, default: MPDefault.LINE }
    ], undefined, undefined, aggregated);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class OracledbDataPage extends OracledbSingleItemPage {
  subsystem = 'instance';
  title: string = 'Data';
  total: boolean;

  async getPage() {
    let title = 'Data';
    let tabs = [];
    let uuids = [this.itemId];
    let aggregated = this.total;
    if (this.total === true) {
      uuids = await getAllDbs(this.subsystem, this.hwType, this.itemId);
    }
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, "instance", uuids);
    tabFactory.addTab('Total', [
      { metric: 'IOMegabytesperSecond', color: Color.metric.primary, default: MPDefault.LINE },
    ], undefined, undefined, aggregated);
    tabFactory.addTab('Redo', [
      { metric: 'RedoGeneratedPerSec', color: Color.metric.primary, default: MPDefault.LINE },
    ], undefined, undefined, aggregated);
    tabFactory.addTab('Physical Data', [
      { metric: 'PhysicalReadBytesPerSec', color: Color.metric.data.throughput.read, default: MPDefault.LINE },
      { metric: 'PhysicalWriteBytesPerSec', color: Color.metric.data.throughput.write, default: MPDefault.LINE }
    ], undefined, undefined, aggregated);


    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class OracledbSgadataPage extends OracledbSingleItemPage {
  subsystem = 'instance';
  title: string = 'SGA data';
  total: boolean;

  async getPage() {
    let title = 'SGA data';
    let tabs = [];
    let uuids = [this.itemId];
    let aggregated = this.total;
    if (this.total === true) {
      uuids = await getAllDbs(this.subsystem, this.hwType, this.itemId);
    }
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, "instance", uuids);
    tabFactory.addTab('Block Changes', [
      { metric: 'DBBlockChangesPerSec', color: Color.metric.primary, default: MPDefault.LINE },
    ], undefined, undefined, aggregated);
    tabFactory.addTab('Logical Reads', [
      { metric: 'LogicalReadsPerSec', color: Color.metric.primary, default: MPDefault.LINE },
    ], undefined, undefined, aggregated);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class OracledbSessionPage extends OracledbSingleItemPage {
  subsystem = 'instance';
  title: string = 'Session';
  total: boolean;

  async getPage() {
    let title = 'Session';
    let tabs = [];
    let uuids = [this.itemId];
    let aggregated = this.total;
    //console.log(aggregated);
    if (this.total === true) {
      uuids = await getAllDbs(this.subsystem, this.hwType, this.itemId);
    }

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, "instance", uuids);
    tabFactory.addTab('Session', [
      { metric: 'CurrentLogonsCount', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'AverageActiveSessions', color: Color.metric.tertiary, default: MPDefault.LINE },
      { metric: 'ActiveSerialSessions', color: Color.metric.secondary, default: MPDefault.LINE },
      { metric: 'ActiveParallelSessions', color: Color.metric.extended.first, default: MPDefault.LINE },
      { metric: 'LogonsPerSec', color: Color.metric.extended.second, default: MPDefault.LINE },
    ], undefined, undefined, aggregated);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class OracledbSqlqueryPage extends OracledbSingleItemPage {
  subsystem = 'instance';
  title: string = 'SQL query';
  total: boolean;

  async getPage() {
    let title = 'SQL query';
    let tabs = [];
    let uuids = [this.itemId];
    let aggregated = this.total;
    if (this.total === true) {
      uuids = await getAllDbs(this.subsystem, this.hwType, this.itemId);
    }
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, "instance", uuids);
    tabFactory.addTab('User', [
      { metric: 'UserTransactionPerSec', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'UserCommitsPerSec', color: Color.metric.secondary, default: MPDefault.LINE }
    ], undefined, undefined, aggregated);
    tabFactory.addTab('Cursors', [
      { metric: 'OpenCursorsPerSec', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'CurrentOpenCursorsCount', color: Color.metric.secondary, default: MPDefault.LINE }
    ], undefined, undefined, aggregated);
    tabFactory.addTab('Hard parse', [
      { metric: 'HardParseCountPerSec', color: Color.metric.primary, default: MPDefault.LINE },
    ], undefined, undefined, aggregated);
    tabFactory.addTab('Executions', [
      { metric: 'ExecutionsPerSec', color: Color.metric.primary, default: MPDefault.LINE },
    ], undefined, undefined, aggregated);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class OracledbNetworkPage extends OracledbSingleItemPage {
  subsystem = 'instance';
  title: string = 'Network';
  total: boolean;

  async getPage() {
    let title = 'Network';
    let tabs = [];
    let uuids = [this.itemId];
    let aggregated = this.total;
    if (this.total === true) {
      uuids = await getAllDbs(this.subsystem, this.hwType, this.itemId);
    }
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, "instance", uuids);
    tabFactory.addTab('Network', [
      { metric: 'NetworkTrafficVolumePerSec', color: Color.metric.primary, default: MPDefault.LINE },
    ], undefined, undefined, aggregated);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class OracledbRatioPage extends OracledbSingleItemPage {
  subsystem = 'instance';
  title: string = 'Ratio';
  total: boolean;

  async getPage() {
    let title = 'Ratio';
    let tabs = [];
    let uuids = [this.itemId];
    let aggregated = this.total;
    if (this.total === true) {
      uuids = await getAllDbs(this.subsystem, this.hwType, this.itemId);
    }
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, "instance", uuids);
    tabFactory.addTab('Buffer Cache Hit', [
      { metric: 'BufferCacheHitRatio', color: Color.metric.primary, default: MPDefault.LINE },
    ], undefined, undefined, aggregated);
    tabFactory.addTab('PGA Cache Hit', [
      { metric: 'PGACacheHit', color: Color.metric.primary, default: MPDefault.LINE },
    ], undefined, undefined, aggregated);
    tabFactory.addTab('Memory Sorts', [
      { metric: 'MemorySortsRatio', color: Color.metric.primary, default: MPDefault.LINE },
    ], undefined, undefined, aggregated);
    tabFactory.addTab('Soft Parse', [
      { metric: 'SoftParseRatio', color: Color.metric.primary, default: MPDefault.LINE },
    ], undefined, undefined, aggregated);
    tabFactory.addTab('CPU Time', [
      { metric: 'DatabaseCPUTimeRatio', color: Color.metric.primary, default: MPDefault.LINE },
    ], undefined, undefined, aggregated);
    tabFactory.addTab('Wait Time', [
      { metric: 'DatabaseWaitTimeRatio', color: Color.metric.primary, default: MPDefault.LINE },
    ], undefined, undefined, aggregated);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class OracledbLatencyPage extends OracledbSingleItemPage {
  subsystem = 'instance';
  title: string = 'Latency';
  total: boolean;

  async getPage() {
    let title = 'Latency';
    let tabs = [];
    let uuids = [this.itemId];
    let aggregated = this.total;
    if (this.total === true) {
      uuids = await getAllDbs(this.subsystem, this.hwType, this.itemId);
    }
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, "instance", uuids);
    tabFactory.addTab('DB files read', [
      { metric: 'dbfilescatteredread', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'dbfilesequentialread', color: Color.metric.secondary, default: MPDefault.LINE }
    ], undefined, undefined, aggregated);
    tabFactory.addTab('DB files write', [
      { metric: 'dbfilesinglewrite', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'dbfileparallelwrite', color: Color.metric.secondary, default: MPDefault.LINE }
    ], undefined, undefined, aggregated);
    tabFactory.addTab('LOG files write', [
      { metric: 'logfilesync', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'logfilesinglewrite', color: Color.metric.secondary, default: MPDefault.LINE },
      { metric: 'logfileparallelwrite', color: Color.metric.tertiary, default: MPDefault.LINE }
    ], undefined, undefined, aggregated);
    tabFactory.addTab('Flashback latency', [
      { metric: 'flashbacklogfilesync', color: Color.metric.primary, default: MPDefault.LINE },
    ], undefined, undefined, aggregated);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export abstract class OracledbHosttotalPage extends OracledbHostPage {
  subsystem = 'instance';
  total = true;
  withItemId = true;
}
export abstract class OracledbCputotalPage extends OracledbCpuPage {
  subsystem = 'instance';
  total = true;
  withItemId = true;
}
export abstract class OracledbIototalPage extends OracledbIoPage {
  subsystem = 'instance';
  total = true;
  withItemId = true;
}
export abstract class OracledbDatatotalPage extends OracledbDataPage {
  subsystem = 'instance';
  total = true;
  withItemId = true;
}
export abstract class OracledbSgadatatotalPage extends OracledbSgadataPage {
  subsystem = 'instance';
  total = true;
  withItemId = true;
}
export abstract class OracledbSessiontotalPage extends OracledbSessionPage {
  subsystem = 'instance';
  total = true;
  withItemId = true;
}
export abstract class OracledbSqlquerytotalPage extends OracledbSqlqueryPage {
  subsystem = 'instance';
  total = true;
  withItemId = true;
}
export abstract class OracledbNetworktotalPage extends OracledbNetworkPage {
  subsystem = 'instance';
  total = true;
  withItemId = true;
}
export abstract class OracledbRatiototalPage extends OracledbRatioPage {
  subsystem = 'instance';
  total = true;
  withItemId = true;
}
export abstract class OracledbLatencytotalPage extends OracledbLatencyPage {
  subsystem = 'instance';
  total = true;
  withItemId = true;
}

async function genTable(tableType: string, id: string, dict: string[]) {
  const itemsPropertiesRepository = getDataSource().getRepository(ItemProperty);

  let skipFirstColumn = 0;
  if (tableType === 'Main info') {
    skipFirstColumn = 1;
  }

  // Server
  let serverTable = new Table();
  for (let i = skipFirstColumn; i < dict.length; i++) {
    let value = dict[i] !== "m_name" ? dict[i] : "";
    serverTable.addHeader({ value: value, property: value, number: isMetricNumber(value), trim: false });
  }

  let tableRes = await itemsPropertiesRepository.findOneBy({ item_id: id, property_name: tableType });
  if (tableRes) {
    for (const item of JSON.parse(tableRes.property_value)) {
      let row = [];

      for (const [key, value] of Object.entries(item)) {
        let orderI = (dict.findIndex((d) => d === key) - skipFirstColumn);
        if (orderI >= 0) {
          row.push({
            order: orderI,
            value: value,
          });
        }
      }

      row.sort((a, b) => a['order'] - b['order']);
      //console.log(row);
      serverTable.addRow(row);
    }
  }

  return serverTable;
}

function isMetricNumber(metric) {
  const numberMetrics = [
    'Physical Reads',
    'Physical Writes',
    'Avg write wait ms',
    'Avg read wait ms',
    'Read/Write %',
  ];

  return numberMetrics.includes(metric);
}

async function gen_table(tableType: string, id: string, dict) {
  const itemsPropertiesRepository = getDataSource().getRepository(ItemProperty);

  // Server
  let serverTable = new Table();
  for (const item in dict) {
    let value = dict[item];
    let properties = {};
    properties['trim'] = false;
    if (value.includes("[GiB]")) {
      value = value.replace('\n[GiB]', '');
      properties = {
        prefix: "Gi",
        unit: "bytes",
        shortcut: "GiB",
        number: true,
      };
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
        if (dict[rawHeader].includes("[GiB]")) {
          value = value * 1024 * 1024 * 1024;
        }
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

async function getAllDbs(subsystem: string, hw_type: string, item_id: string) {
  let itemsTotal = [];
  let child_vms = [];
  let objectItemsRepository = getDataSource().getRepository(ObjectItem);
  let itemRelationsRepository = getDataSource().getRepository(ItemRelation);
  let vms = await objectItemsRepository.findBy({ hw_type: hw_type, subsystem: subsystem });

  for (let vm of vms) {
    child_vms.push(vm.item_id);
  }
  if (item_id === 'all') {
    return child_vms;
  }
  let items = [];
  let itemRelations = await itemRelationsRepository.findBy({ parent: item_id, child: In(child_vms) });
  for (let relation of itemRelations) {
    items.push(relation.child);
  }
  if (!(items.length >= 1)) {
    items.push(item_id);
  }

  return items;
  //itemsTotal = items;
  //for (let item of items) {
  //  let itemRelationss = await itemRelationsRepository.findBy({ parent: item, child: In(child_vms) });
  //  for (let relation of itemRelationss) {
  //    itemsTotal.push(relation.child);
  //  }
  //}
  //  return itemsTotal;
}

async function getHosts(hw_type: string, subsystem: string, item_id: string = undefined) {
  let child_vms = [];
  let objectItemsRepository = getDataSource().getRepository(ObjectItem);
  let hosts = await objectItemsRepository.find({ where: { hw_type: hw_type, subsystem: subsystem, item_id: item_id }, relations: { children: true } });

  //console.log(JSON.stringify(hosts, null, 2));
  for (let host of hosts) {
    for (let child of host.children) {
      //  console.log(JSON.stringify(child, null, 2));
      child_vms.push(child.child);
    }
  }
  //console.log(child_vms);
  return child_vms;
}

async function summaryBody(interval: 'day' | 'week' | 'month' | 'year', uuids: string[], subsystem: string) {
  return {
    type: BOX_TYPE.MultiGraphBox,
    graphs: [
      {
        metrics: [await new OracledbMetrics.BasicDbMetric('CPUUsagePerSec', CHART_TYPE.area, subsystem, true, 0).init()],
        uuids: uuids,
        interval: interval,
        parent: {
          label: "Alias",
          subsystem: "odbfolder"
        },
        aggregated: true,
      },
      {
        type: BOX_TYPE.MultiGraphBox,
        metrics: [
          await new OracledbMetrics.BasicDbMetric('CurrentLogonsCount', CHART_TYPE.line, subsystem, false, 0).init(),
          await new OracledbMetrics.BasicDbMetric('LogonsPerSec', CHART_TYPE.line, subsystem, false, 0).init(),
          await new OracledbMetrics.BasicDbMetric('ActiveSerialSessions', CHART_TYPE.line, subsystem, false, 0).init(),
          await new OracledbMetrics.BasicDbMetric('AverageActiveSessions', CHART_TYPE.line, subsystem, false, 0).init(),
          await new OracledbMetrics.BasicDbMetric('ActiveParallelSessions', CHART_TYPE.line, subsystem, false, 0).init(),
        ],
        uuids: uuids,
        parent: {
          label: "Alias",
          subsystem: "odbfolder"
        },
        interval: interval,
        aggregated: true,
      },
      {
        type: BOX_TYPE.MultiGraphBox,
        metrics: [
          await new OracledbMetrics.BasicDbMetric('dbfilescatteredread', CHART_TYPE.line, subsystem, false, 0).init(),
          await new OracledbMetrics.BasicDbMetric('dbfilesequentialread', CHART_TYPE.line, subsystem, false, 0).init(),
        ],
        uuids: uuids,
        parent: {
          label: "Alias",
          subsystem: "odbfolder"
        },
        interval: interval,
        aggregated: true,
      },
      {
        type: BOX_TYPE.MultiGraphBox,
        metrics: [
          await new OracledbMetrics.BasicDbMetric('logfilesync', CHART_TYPE.line, 'instance', false, 0).init(),
          await new OracledbMetrics.BasicDbMetric('logfilesinglewrite', CHART_TYPE.line, 'instance', false, 0).init(),
          await new OracledbMetrics.BasicDbMetric('logfileparallelwrite', CHART_TYPE.line, 'instance', false, 0).init(),
        ],
        uuids: uuids,
        parent: {
          label: "Alias",
          subsystem: "odbfolder"
        },
        interval: interval,
        aggregated: true,
      },
      {
        type: BOX_TYPE.MultiGraphBox,
        metrics: [await new OracledbMetrics.BasicDbMetric('IORequestsperSecond', CHART_TYPE.line, subsystem, false, 0).init()],
        uuids: uuids,
        parent: {
          label: "Alias",
          subsystem: "odbfolder"
        },
        interval: interval,
        aggregated: true,
      },
      {
        type: BOX_TYPE.MultiGraphBox,
        metrics: [await new OracledbMetrics.BasicDbMetric('IOMegabytesperSecond', CHART_TYPE.line, subsystem, false, 0).init()],
        uuids: uuids,
        parent: {
          label: "Alias",
          subsystem: "odbfolder"
        },
        interval: interval,
        aggregated: true,
      },
    ],
  } as MultiGraphBox<GraphBaseInterval>;
}

async function getJSONTableBox(IPRepo, itemId, subsystem, tableDefinitions) {
  const confDefinitions = MetricsWrapper.getConfiguration(ClassKey.DATABASE, HwTypeKey.ORACLEDB, subsystem);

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