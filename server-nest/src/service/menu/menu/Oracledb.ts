import { BOX_TYPE, CHART_TYPE, GRAPH_INTERVAL, METRIC_AGGREGATE } from '@const/pageResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@dto/menuResponse.dto';
import { Box, ChartType, FourGraphBox, GraphBaseInterval, Metric, MultiGraphBox, Page, Tab } from '@dto/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemProperty } from '@entity/itemProperty.entity';
import { ItemRelation } from '@entity/itemRelation.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants'; import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { In, IsNull, Not } from 'typeorm';
import { HealthStatus } from './HealthStatus';
import { getTableInfoFromJSON, Table } from './Table';
import { Top } from './Top';
import { AbstractFolder, AbstractPage } from "./AbstractMenu";
import { Color } from '@const/color.constants';
import { MPDefault, TabFactory, TabOptions } from './TabFactory';
import { Summary } from './Summary';
import { getDatabaseAgent, LinuxServerPage } from './Linux';
import { Topology } from './Topology';
import { filterChildren } from "../utils";
import { ItemPropertiesWrapper } from "../../configuration/ItemPropertiesWrapper";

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
    menuItems.push(new MenuLink('Topology', this.hwType + '/topology', 'topology'));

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
    menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration?item_id=' + this.itemId, 'configuration',));
    menuItems.push(new MenuLink('Health Status', this.hwType + '/health-status-odb?item_id=' + this.itemId, 'health-status', this.itemId));
    menuItems.push(new MenuLink('Tablespace', this.hwType + '/tablespaces?item_id=' + this.itemId, 'tablespaces'));
    menuItems.push(new MenuLink('Datafile', this.hwType + '/datafiles?item_id=' + this.itemId, 'datafiles'));
    menuItems.push(new MenuLink('Topology', this.hwType + '/topology?item_id=' + this.itemId, 'topology'));

    const dataguards = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'dataguard',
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
    if (dataguards.length) {
      let dataguardPath = this.hwType + '/dataguards' + (this.itemId !== null ? '?ids=' + this.itemId : '');
      menuItems.push(new MenuFolder("Data Guard", dataguardPath, this.hwType, 'dataguard', this.itemId, OracledbDataguardsFolder));
    }

    const diskgroups = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'asmdiskgroup',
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
    if (true || diskgroups.length) {
      let asmPath = this.hwType + '/asmdiskgroups' + (this.itemId !== null ? '?ids=' + this.itemId : '');
      menuItems.push(new MenuFolder("ASM Diskgroup", asmPath, this.hwType, 'asmdiskgroup', this.itemId, OracledbAsmdiskgroupsFolder));

      const disks = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'asmdisk',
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
      if (true || disks.length) {
        let diskPath = this.hwType + '/asmdisks' + (this.itemId !== null ? '?ids=' + this.itemId : '');
        menuItems.push(new MenuFolder("ASM Disk", diskPath, this.hwType, 'asmdisk', this.itemId, OracledbAsmdisksFolder));
      }
    }

    const statements = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'sqlstat',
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
    //if (statements.length) {
    let sqlPath = this.hwType + '/sqlstats' + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("SQL Statement", sqlPath, this.hwType, 'sqlstat', this.itemId, OracledbSqlstatsFolder));
    //}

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
    menuItems.push(new MenuFolder("Datafile", datafilePath, this.hwType, 'datafile', this.itemId, OracledbDatafilesFolder));
    let tablespacePath = this.hwType + '/tablespaces' + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("Tablespace", tablespacePath, this.hwType, 'tablespace', this.itemId, OracledbTablespacesFolder));
    let servicePath = this.hwType + '/services' + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("Service", servicePath, this.hwType, 'service', this.itemId, OracledbServicesFolder));
    let waitclassPath = this.hwType + '/waitclasses' + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("Wait class", waitclassPath, this.hwType, 'waitclass', this.itemId, OracledbWaitclassesFolder));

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
    menuItems.push(new MenuFolder("Datafile", datafilePath, this.hwType, 'datafile', this.itemId, OracledbDatafilesFolder));
    let tablespacePath = this.hwType + '/tablespaces' + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("Tablespace", tablespacePath, this.hwType, 'tablespace', this.itemId, OracledbTablespacesFolder));
    let servicePath = this.hwType + '/services' + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("Service", servicePath, this.hwType, 'service', this.itemId, OracledbServicesFolder));
    let waitclassPath = this.hwType + '/waitclasses' + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("Wait class", waitclassPath, this.hwType, 'waitclass', this.itemId, OracledbWaitclassesFolder));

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
    ], { setAggregated: true });
    tabFactory.addTab('Block Change', [
      { metric: 'DBBlockChangesPerSec', color: Color.metric.primary, default: MPDefault.LINE },
    ], { setAggregated: true });
    tabFactory.addTab('Logical Read', [
      { metric: 'LogicalReadsPerSec', color: Color.metric.primary, default: MPDefault.LINE },
    ], { setAggregated: true });
    tabFactory.addTab('Used', [
      { metric: 'used', color: Color.metric.primary, default: MPDefault.LINE },
    ], { setAggregated: true });
    tabFactory.addTab('Free', [
      { metric: 'free', color: Color.metric.primary, default: MPDefault.LINE },
    ], { setAggregated: true });
    tabFactory.addTab('Log size', [
      { metric: 'log_capacity', color: Color.metric.primary, default: MPDefault.LINE },
    ], { setAggregated: true });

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

export class OracledbHealthstatusodbPage extends OracledbPage {
  title: string = 'Health Status';

  async getPage() {

    let title = 'Health Status';
    let tabs = [];
    // hs per device
    let healthStatus = await new HealthStatus().setAcl(this.request).useDeviceAliasColumn(true).useClickableAlias(false).useLinkToItem(true).getStatusByParametersParent("instance", "database", "Database", "oracledb", this.itemId);
    tabs.push({
      title: 'Instances',
      content: [healthStatus],
    });

    let healthStatusServices = await new HealthStatus().setAcl(this.request).useDeviceAliasColumn(true).useClickableAlias(false).useLinkToItem(true).getStatusByParametersParent("service", "database", "Service", "oracledb", this.itemId);
    tabs.push({
      title: 'Services',
      content: [healthStatusServices],
    });

    let healthStatusDiskGroup = await new HealthStatus().setAcl(this.request).useDeviceAliasColumn(true).useClickableAlias(false).useLinkToItem(true).getStatusByParametersParent("asmdiskgroup", "database", "ASM DiskGroup", "oracledb", this.itemId);
    tabs.push({
      title: 'ASM Disk Groups',
      content: [healthStatusDiskGroup],
    });

    let healthStatusDisk = await new HealthStatus().setAcl(this.request).useDeviceAliasColumn(true).useClickableAlias(false).useLinkToItem(true).getStatusByParametersParent("asmdisk", "database", "ASM Disk", "oracledb", this.itemId);
    tabs.push({
      title: 'ASM Disks',
      content: [healthStatusDisk],
    });

    let healthStatusDataguard = await new HealthStatus().setAcl(this.request).useDeviceAliasColumn(true).useClickableAlias(false).useLinkToItem(true).getStatusByParametersParent("dataguard", "database", "Dataguard", "oracledb", this.itemId);
    tabs.push({
      title: 'Dataguard',
      content: [healthStatusDataguard],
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

    let healthStatusServices = await new HealthStatus().setAcl(this.request).useDeviceAliasColumn(true).useClickableAlias(false).useLinkToItem(true).getStatusByParameters("service", "database", "Service", "oracledb");
    tabs.push({
      title: 'Services',
      content: [healthStatusServices],
    });

    const alertHistory = await gen_table('Alert History', this.itemId, { 'CREATION_TIME': 'Creation time', 'MESSAGE_LEVEL': 'Message level', 'MESSAGE_TYPE': 'Messagetype', 'RESOLUTION': 'Resolution', 'REASON': 'Reason' });
    tabs.push({
      title: 'Alert History',
      content: [alertHistory.generateBox()],
    });

    let healthStatusDiskGroup = await new HealthStatus().setAcl(this.request).useDeviceAliasColumn(true).useClickableAlias(false).useLinkToItem(true).getStatusByParametersParent("asmdiskgroup", "database", "ASM DiskGroup", "oracledb");
    tabs.push({
      title: 'ASM Disk Groups',
      content: [healthStatusDiskGroup],
    });

    let healthStatusDisk = await new HealthStatus().setAcl(this.request).useDeviceAliasColumn(true).useClickableAlias(false).useLinkToItem(true).getStatusByParametersParent("asmdisk", "database", "ASM Disk", "oracledb");
    tabs.push({
      title: 'ASM Disks',
      content: [healthStatusDisk],
    });

    let healthStatusDataguard = await new HealthStatus().setAcl(this.request).useDeviceAliasColumn(true).useClickableAlias(false).useLinkToItem(true).getStatusByParametersParent("dataguard", "database", "Dataguard", "oracledb");
    tabs.push({
      title: 'Dataguard',
      content: [healthStatusDataguard],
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


    const interconnect = await itemsPropertiesRepository.findOneBy({ item_id: id, property_name: 'Interconnect info' });
    if (interconnect) {
      serverTable = await gen_table('Interconnect info', id, {
        'Instance': 'Instance',
        'Host name': 'Host name',
        'Status': 'Status',
        'Interface': 'Interface',
        'IP address': 'IP address',
        'Is public': 'Public',
      });

      tabs.push({
        title: 'Interconnect',
        content: [serverTable.generateBox()],
      });
    }

    const pdbInfo = await itemsPropertiesRepository.findOneBy({ item_id: id, property_name: 'PDB info' });
    if (pdbInfo) {
      serverTable = await gen_table('PDB info', id, {
        'PDB': 'PDB',
        'OPEN_MODE': 'Open mode',
        'RESTRICTED': 'Restricted',
        'PDB_TOTAL_SIZE_MB': 'Total size\n[MiB]',
        'BLOCK_SIZE': 'Block size',
        'APPLICATION_PDB': 'Application PDB',
        'DBID': 'DBID',
        'CON_UID': 'CON_UID',
      });

      tabs.push({
        title: 'PDBs',
        content: [serverTable.generateBox()],
      });
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OracledbDatafilesPage extends OracledbSingleItemPage {
  title: string = 'Datafile';
  subsystem: string = 'instance';

  async getPage() {
    let id = this.itemId;
    let title = 'Datafile';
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
      const body = await getTableInfoFromJSON(JSON.parse(jsonBody.property_value), tableDefinitions, confDefinitions);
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
    ], { label: "Datafile", parent: { label: "Tablespace", subsystem: "tablespace" }, setAggregated: true });
    tabFactory.addTab("Used", [
      { metric: 'capacity_used', default: MPDefault.AREA_STACKED },
    ], { setAggregated: true });
    tabFactory.addTab("Free", [
      { metric: 'capacity_free', default: MPDefault.AREA_STACKED },
    ], { label: "Datafile", parent: { label: "Tablespace", subsystem: "tablespace" }, setAggregated: true });
    tabFactory.addTab("Total IO", [
      { metric: 'read', default: MPDefault.AREA_STACKED },
      { metric: 'write', default: MPDefault.AREA_STACKED },
    ], { label: "Datafile", parent: { label: "Tablespace", subsystem: "tablespace" }, setAggregated: true });
    tabFactory.addTab("Read IO", [
      { metric: 'read', default: MPDefault.AREA_STACKED },
    ], { label: "Datafile", parent: { label: "Tablespace", subsystem: "tablespace" }, setAggregated: true });
    tabFactory.addTab("Write IO", [
      { metric: 'write', default: MPDefault.AREA_STACKED },
    ], { label: "Datafile", parent: { label: "Tablespace", subsystem: "tablespace" }, setAggregated: true });
    tabFactory.addTab("Total Latency", [
      { metric: 'latency_read', default: MPDefault.LINE },
      { metric: 'latency_write', default: MPDefault.LINE },
    ], { label: "Datafile", parent: { label: "Tablespace", subsystem: "tablespace" }, setAggregated: true });
    tabFactory.addTab("Read Latency", [
      { metric: 'latency_read', default: MPDefault.LINE },
    ], { label: "Datafile", parent: { label: "Tablespace", subsystem: "tablespace" }, setAggregated: true });
    tabFactory.addTab("Write Latency", [
      { metric: 'latency_write', default: MPDefault.LINE },
    ], { label: "Datafile", parent: { label: "Tablespace", subsystem: "tablespace" }, setAggregated: true });

    tabs.push(...tabFactory.getTabs());


    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OracledbTablespacesPage extends OracledbSingleItemPage {
  title: string = 'Tablespace';
  subsystem: string = 'instance';

  async getPage() {
    let id = this.itemId;
    let title = 'Tablespace';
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
    ], { setAggregated: true });
    tabFactory.addTab("Used", [
      { metric: 'capacity_used', default: MPDefault.AREA_STACKED },
    ], { setAggregated: true });
    tabFactory.addTab("Free", [
      { metric: 'capacity_free', default: MPDefault.AREA_STACKED },
    ], { setAggregated: true });
    tabFactory.addTab("Total IO", [
      { metric: 'read', default: MPDefault.AREA_STACKED },
      { metric: 'write', default: MPDefault.AREA_STACKED },
    ], { setAggregated: true });
    tabFactory.addTab("Read IO", [
      { metric: 'read', default: MPDefault.AREA_STACKED },
    ], { setAggregated: true });
    tabFactory.addTab("Write IO", [
      { metric: 'write', default: MPDefault.AREA_STACKED },
    ], { setAggregated: true });
    tabFactory.addTab("Total Latency", [
      { metric: 'latency_read', default: MPDefault.LINE },
      { metric: 'latency_write', default: MPDefault.LINE },
    ], { setAggregated: true });
    tabFactory.addTab("Read Latency", [
      { metric: 'latency_read', default: MPDefault.LINE },
    ], { setAggregated: true });
    tabFactory.addTab("Write Latency", [
      { metric: 'latency_write', default: MPDefault.LINE },
    ], { setAggregated: true });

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

    menuItems.push(new MenuLink('Datafile', this.hwType + '/datafiles?item_id=' + this.itemId, 'datafiles', this.itemId));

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

    menuItems.push(new MenuLink('Tablespace', this.hwType + '/tablespaces?item_id=' + this.itemId, 'tablespaces', this.itemId));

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
    ], { label: "Datafile", parent: { label: "Tablespace", subsystem: "tablespace" }, setAggregated: true });
    tabFactory.addTab("Used", [
      { metric: 'capacity_used', default: MPDefault.AREA_STACKED },
    ], { label: "Datafile", parent: { label: "Tablespace", subsystem: "tablespace" }, setAggregated: true });
    tabFactory.addTab("Free", [
      { metric: 'capacity_free', default: MPDefault.AREA_STACKED },
    ], { label: "Datafile", parent: { label: "Tablespace", subsystem: "tablespace" }, setAggregated: true });
    tabFactory.addTab("Total IO", [
      { metric: 'read', default: MPDefault.AREA_STACKED },
      { metric: 'write', default: MPDefault.AREA_STACKED },
    ], { label: "Datafile", parent: { label: "Tablespace", subsystem: "tablespace" }, setAggregated: true });
    tabFactory.addTab("Read IO", [
      { metric: 'read', default: MPDefault.AREA_STACKED },
    ], { label: "Datafile", parent: { label: "Tablespace", subsystem: "tablespace" }, setAggregated: true });
    tabFactory.addTab("Write IO", [
      { metric: 'write', default: MPDefault.AREA_STACKED },
    ], { label: "Datafile", parent: { label: "Tablespace", subsystem: "tablespace" }, setAggregated: true });
    tabFactory.addTab("Total Latency", [
      { metric: 'latency_read', default: MPDefault.LINE },
      { metric: 'latency_write', default: MPDefault.LINE },
    ], { label: "Datafile", parent: { label: "Tablespace", subsystem: "tablespace" }, setAggregated: true });
    tabFactory.addTab("Read Latency", [
      { metric: 'latency_read', default: MPDefault.LINE },
    ], { label: "Datafile", parent: { label: "Tablespace", subsystem: "tablespace" }, setAggregated: true });
    tabFactory.addTab("Write Latency", [
      { metric: 'latency_write', default: MPDefault.LINE },
    ], { label: "Datafile", parent: { label: "Tablespace", subsystem: "tablespace" }, setAggregated: true });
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
    ], { setAggregated: true });
    tabFactory.addTab("Used", [
      { metric: 'capacity_used', default: MPDefault.AREA_STACKED },
    ], { setAggregated: true });
    tabFactory.addTab("Free", [
      { metric: 'capacity_free', default: MPDefault.AREA_STACKED },
    ], { setAggregated: true });
    tabFactory.addTab("Total IO", [
      { metric: 'read', default: MPDefault.AREA_STACKED },
      { metric: 'write', default: MPDefault.AREA_STACKED },
    ], { setAggregated: true });
    tabFactory.addTab("Read IO", [
      { metric: 'read', default: MPDefault.AREA_STACKED },
    ], { setAggregated: true });
    tabFactory.addTab("Write IO", [
      { metric: 'write', default: MPDefault.AREA_STACKED },
    ], { setAggregated: true });
    tabFactory.addTab("Total Latency", [
      { metric: 'latency_read', default: MPDefault.LINE },
      { metric: 'latency_write', default: MPDefault.LINE },
    ], { setAggregated: true });
    tabFactory.addTab("Read Latency", [
      { metric: 'latency_read', default: MPDefault.LINE },
    ], { setAggregated: true });
    tabFactory.addTab("Write Latency", [
      { metric: 'latency_write', default: MPDefault.LINE },
    ], { setAggregated: true });
    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));

    return this.page;
  }
}

export class OracledbServicesFolder extends OracledbSubsystemFolder {
  subsystem: string = 'service';
  itemId: string;

  // pages: items
  async _get() {
    let menuItems = [];

    menuItems.push(new MenuLink('Service', this.hwType + '/services?item_id=' + this.itemId, 'services', this.itemId));

    let path = this.hwType + `/${this.subsystem}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, OracledbServiceitemsFolder));

    this.children = menuItems;

    return menuItems;
  }

  async getChildren() {
    let menuItems = [];
    menuItems.push(...(await this._get()));

    return menuItems;
  }

  async getChildrenAcl() {
    return await filterChildren(this, OracledbServiceitemsFolder);
  }
}

export class OracledbServiceitemsFolder extends OracledbItemsFolder {
  subsystem: string = 'service';
}

export class OracledbWaitclassesFolder extends OracledbSubsystemFolder {
  subsystem: string = 'waitclass';
  itemId: string;

  // pages: items
  async _get() {
    let menuItems = [];

    menuItems.push(new MenuLink('Wait class', this.hwType + '/wait-class?item_id=' + this.itemId, 'wait-class', this.itemId));

    let path = this.hwType + `/${this.subsystem}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, OracledbWaitclassitemsFolder));

    this.children = menuItems;

    return menuItems;
  }

  async getChildren() {
    let menuItems = [];
    menuItems.push(...(await this._get()));

    return menuItems;
  }

  async getChildrenAcl() {
    return await filterChildren(this, OracledbWaitclassitemsFolder);
  }
}

export class OracledbWaitclassitemsFolder extends OracledbItemsFolder {
  subsystem: string = 'waitclass';
}

function addWaitclassTabs(tabFactory: TabFactory, label?: string) {
  const options: TabOptions = { label, parent: { label: "Instance", subsystem: "instance" }, setAggregated: true };
  tabFactory.addTab("Wait Time", [
    { metric: 'wait_time', default: MPDefault.AREA_STACKED },
  ], options);
  tabFactory.addTab("Wait Time (foreground)", [
    { metric: 'wait_time_fg', default: MPDefault.AREA_STACKED },
  ], options);
  tabFactory.addTab("Wait", [
    { metric: 'waits', default: MPDefault.AREA_STACKED },
  ], options);
  tabFactory.addTab("Avg Wait", [
    { metric: 'avg_wait_ms', default: MPDefault.LINE },
    { metric: 'avg_wait_ms_fg', default: MPDefault.LINE },
  ], options);
}

export class OracledbWaitclassPage extends OracledbSingleItemPage {
  title: string = 'Wait class';
  subsystem: string = 'instance';

  async getPage() {
    let title = 'Wait class';
    let tabs = [];

    const classes = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.ORACLEDB,
        subsystem: "waitclass",
        parents: {
          _parent: {
            item_id: this.itemId,
          },
        },
      },
      relations: { parents: { _parent: true } }
    });

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, 'waitclass', classes.map(i => i.item_id));
    addWaitclassTabs(tabFactory, "Wait class");

    tabs.push(...tabFactory.getTabs());

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OracledbWaitclassitemPage extends OracledbSingleItemPage {
  subsystem = 'waitclass';
  title: string = 'Wait class';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const classes = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.ORACLEDB,
        subsystem: "waitclass",
        item_id: this.itemId,
      },
      relations: { parents: { _parent: true } }
    });

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, 'waitclass', classes.map(i => i.item_id));
    addWaitclassTabs(tabFactory);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));

    return this.page;
  }
}

export class OracledbDataguardsFolder extends OracledbSubsystemFolder {
  subsystem: string = 'dataguard';
  itemId: string;

  async _get() {
    let menuItems = [];

    menuItems.push(new MenuLink('Data Guard', this.hwType + '/dataguards?item_id=' + this.itemId, 'dataguards', this.itemId));

    let path = this.hwType + `/${this.subsystem}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, OracledbDataguarditemsFolder));

    this.children = menuItems;

    return menuItems;
  }

  async getChildren() {
    let menuItems = [];
    menuItems.push(...(await this._get()));

    return menuItems;
  }

  async getChildrenAcl() {
    return await filterChildren(this, OracledbDataguarditemsFolder);
  }
}

export class OracledbDataguarditemsFolder extends OracledbItemsFolder {
  subsystem: string = 'dataguard';
}

function addDataguardTabs(tabFactory: TabFactory, label?: string) {
  const options: TabOptions = { label, setAggregated: true };
  tabFactory.addTab("Apply Lag", [
    { metric: 'apply_lag', default: MPDefault.LINE },
  ], options);
  // transport = redo the standby has not received, apply = received but not applied yet
  tabFactory.addTab("Gap", [
    { metric: 'transport_gap', default: MPDefault.LINE },
    { metric: 'apply_gap', default: MPDefault.LINE },
  ], options);
}

export class OracledbDataguardsPage extends OracledbSingleItemPage {
  title: string = 'Data Guard';
  subsystem: string = 'odbfolder';

  async getPage() {
    let title = 'Data Guard';
    let tabs = [];

    const itemsPropertiesRepository = getDataSource().getRepository(ItemProperty);

    tabs.push({
      title: 'Configuration',
      content: await getJSONTableBox(itemsPropertiesRepository, this.itemId, this.subsystem, {
        'Data Guard': ['Role', 'Protection mode', 'Protection level', 'Switchover status', 'Open mode', 'Force logging', 'Flashback'],
      })
    });

    tabs.push({
      title: 'Destinations',
      content: await getJSONTableBox(itemsPropertiesRepository, this.itemId, this.subsystem, {
        'Data Guard destinations': ['db_unique_name', 'dest_id', 'status', 'gap_status', 'recovery_mode', 'archived_seq', 'applied_seq', 'error'],
      })
    });

    const destinations = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.ORACLEDB,
        subsystem: "dataguard",
        parents: {
          _parent: {
            item_id: this.itemId,
          },
        },
      },
      relations: { parents: { _parent: true } }
    });

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, 'dataguard', destinations.map(i => i.item_id));
    addDataguardTabs(tabFactory, "Standby");

    tabs.push(...tabFactory.getTabs());

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OracledbDataguarditemPage extends OracledbSingleItemPage {
  subsystem = 'dataguard';
  title: string = 'Standby';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const destinations = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.ORACLEDB,
        subsystem: "dataguard",
        item_id: this.itemId,
      },
      relations: { parents: { _parent: true } }
    });

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, 'dataguard', destinations.map(i => i.item_id));
    addDataguardTabs(tabFactory);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));

    return this.page;
  }
}

function addServiceTabs(tabFactory: TabFactory, label?: string) {
  const options: TabOptions = { label, parent: { label: "Instance", subsystem: "instance" }, setAggregated: true };
  tabFactory.addTab("Session", [
    { metric: 'sessions', default: MPDefault.AREA_STACKED },
  ], options);
  tabFactory.addTab("Active/Blocked", [
    { metric: 'sessions_active', default: MPDefault.LINE },
    { metric: 'sessions_blocked', default: MPDefault.LINE },
  ], options);
  tabFactory.addTab("User Call", [
    { metric: 'calls', default: MPDefault.AREA_STACKED },
  ], options);
  tabFactory.addTab("Transaction", [
    { metric: 'commits', default: MPDefault.AREA_STACKED },
    { metric: 'rollbacks', default: MPDefault.AREA_STACKED },
  ], options);
  tabFactory.addTab("Execution", [
    { metric: 'executions', default: MPDefault.AREA_STACKED },
  ], options);
  tabFactory.addTab("Cursor", [
    { metric: 'cursors', default: MPDefault.LINE },
  ], options);
  tabFactory.addTab("Logical Read", [
    { metric: 'logical_reads', default: MPDefault.AREA_STACKED },
  ], options);
  tabFactory.addTab("Physical IO", [
    { metric: 'read', default: MPDefault.AREA_STACKED },
    { metric: 'write', default: MPDefault.AREA_STACKED },
  ], options);
  tabFactory.addTab("Redo", [
    { metric: 'redo_size', default: MPDefault.AREA_STACKED },
  ], options);
  tabFactory.addTab("DB Time (AAS)", [
    { metric: 'db_time', default: MPDefault.AREA_STACKED },
  ], options);
  tabFactory.addTab("AAS By Wait Class", [
    { metric: 'db_cpu', default: MPDefault.AREA_STACKED },
    { metric: 'wait_user_io', default: MPDefault.AREA_STACKED },
    { metric: 'wait_concurrency', default: MPDefault.AREA_STACKED },
    { metric: 'wait_cluster', default: MPDefault.AREA_STACKED },
    { metric: 'wait_application', default: MPDefault.AREA_STACKED },
  ], options);
}

export class OracledbServicesPage extends OracledbSingleItemPage {
  title: string = 'Service';
  subsystem: string = 'instance';

  async getPage() {
    let title = 'Service';
    let tabs = [];

    const services = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.ORACLEDB,
        subsystem: "service",
        parents: {
          _parent: {
            item_id: this.itemId,
          },
        },
      },
      relations: { parents: { _parent: true } }
    });

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, 'service', services.map(i => i.item_id));
    addServiceTabs(tabFactory, "Service");

    tabs.push(...tabFactory.getTabs());

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OracledbServiceitemPage extends OracledbSingleItemPage {
  subsystem = 'service';
  title: string = 'Service';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const services = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.ORACLEDB,
        subsystem: "service",
        item_id: this.itemId,
      },
      relations: { parents: { _parent: true } }
    });

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, 'service', services.map(i => i.item_id));
    addServiceTabs(tabFactory);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));

    return this.page;
  }
}

export class OracledbSqlstatsFolder extends OracledbSubsystemFolder {
  subsystem: string = 'sqlstat';
  itemId: string;

  async _get() {
    let menuItems = [];

    menuItems.push(new MenuLink('SQL Statement', this.hwType + '/sqlstats?item_id=' + this.itemId, 'sqlstats', this.itemId));

    let path = this.hwType + `/${this.subsystem}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, OracledbSqlstatitemsFolder));

    this.children = menuItems;

    return menuItems;
  }

  async getChildren() {
    let menuItems = [];
    menuItems.push(...(await this._get()));

    return menuItems;
  }

  async getChildrenAcl() {
    return await filterChildren(this, OracledbSqlstatitemsFolder);
  }
}

export class OracledbSqlstatitemsFolder extends OracledbItemsFolder {
  subsystem: string = 'sqlstat';
}

function addSqlstatTabs(tabFactory: TabFactory, label: string = undefined, snippet: any) {
  const options: TabOptions = { label, setAggregated: true, properties: [{ label: "Snippet", values: snippet }] };
  tabFactory.addTab("Avg per execution", [
    { metric: 'avg_elapsed_ms', default: MPDefault.LINE },
    { metric: 'avg_cpu_ms', default: MPDefault.LINE },
  ], options);
  tabFactory.addTab("Load", [
    { metric: 'elapsed_time', default: MPDefault.AREA_STACKED },
    { metric: 'cpu_time', default: MPDefault.AREA_STACKED },
  ], options);
  tabFactory.addTab("Executions", [
    { metric: 'executions', default: MPDefault.AREA_STACKED },
  ], options);
  tabFactory.addTab("IO", [
    { metric: 'buffer_gets', default: MPDefault.AREA_STACKED },
    { metric: 'disk_reads', default: MPDefault.AREA_STACKED },
  ], options);
  tabFactory.addTab("Rows", [
    { metric: 'rows_processed', default: MPDefault.AREA_STACKED },
  ], options);
}

export class OracledbSqlstatsPage extends OracledbSingleItemPage {
  title: string = 'SQL Statement';
  subsystem: string = 'odbfolder';

  async getPage() {
    let title = 'SQL Statement';
    let tabs = [];

    const itemsPropertiesRepository = getDataSource().getRepository(ItemProperty);

    tabs.push({
      title: 'Top SQL',
      content: await getJSONTableBox(itemsPropertiesRepository, this.itemId, this.subsystem, {
        'Top SQL': ['sql_id', 'sql_snippet', 'executions', 'elapsed_seconds', 'cpu_seconds', 'elapsed_per_exec',
          'buffer_gets', 'disk_reads', 'rows_processed', 'last_active'],
      })
    });

    const statements = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.ORACLEDB,
        subsystem: "sqlstat",
        parents: {
          _parent: {
            item_id: this.itemId,
          },
        },
      },
      relations: { parents: { _parent: true } }
    });

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, 'sqlstat', statements.map(i => i.item_id));

    const jobCommands = await ItemPropertiesWrapper.getProperty(statements.map(job => job.item_id), 'sql_snip');
    addSqlstatTabs(tabFactory, "Statement", jobCommands);

    tabs.push(...tabFactory.getTabs());

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OracledbSqlstatitemPage extends OracledbSingleItemPage {
  subsystem = 'sqlstat';
  title: string = 'Statement';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const itemsPropertiesRepository = getDataSource().getRepository(ItemProperty);

    tabs.push({
      title: 'SQL text',
      content: await getJSONTableBox(itemsPropertiesRepository, this.itemId, this.subsystem, {
        'sql_table': ['sql_id', 'sql_snippet', 'sql_text'],
      })
    });

    const statements = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.ORACLEDB,
        subsystem: "sqlstat",
        item_id: this.itemId,
      },
      relations: { parents: { _parent: true } }
    });

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, 'sqlstat', statements.map(i => i.item_id));


    const jobCommands = await ItemPropertiesWrapper.getProperty(statements.map(job => job.item_id), 'sql_snip');

    addSqlstatTabs(tabFactory, "Statement", jobCommands);

    tabs.push(...tabFactory.getTabs());

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OracledbAsmdiskgroupsFolder extends OracledbSubsystemFolder {
  subsystem: string = 'asmdiskgroup';
  itemId: string;

  async _get() {
    let menuItems = [];

    menuItems.push(new MenuLink('ASM Diskgroup', this.hwType + '/asmdiskgroups?item_id=' + this.itemId, 'asmdiskgroups', this.itemId));

    let path = this.hwType + `/${this.subsystem}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, OracledbAsmdiskgroupitemsFolder));

    this.children = menuItems;

    return menuItems;
  }

  async getChildren() {
    let menuItems = [];
    menuItems.push(...(await this._get()));

    return menuItems;
  }

  async getChildrenAcl() {
    return await filterChildren(this, OracledbAsmdiskgroupitemsFolder);
  }
}

export class OracledbAsmdiskgroupitemsFolder extends OracledbItemsFolder {
  subsystem: string = 'asmdiskgroup';
}

export class OracledbAsmdisksFolder extends OracledbSubsystemFolder {
  subsystem: string = 'asmdisk';
  itemId: string;

  async _get() {
    let menuItems = [];

    menuItems.push(new MenuLink('ASM Disk', this.hwType + '/asmdisks?item_id=' + this.itemId, 'asmdisks', this.itemId));

    let path = this.hwType + `/${this.subsystem}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
    menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, OracledbAsmdiskitemsFolder));

    this.children = menuItems;

    return menuItems;
  }

  async getChildren() {
    let menuItems = [];
    menuItems.push(...(await this._get()));

    return menuItems;
  }

  async getChildrenAcl() {
    return await filterChildren(this, OracledbAsmdiskitemsFolder);
  }
}

export class OracledbAsmdiskitemsFolder extends OracledbItemsFolder {
  subsystem: string = 'asmdisk';
}

function addAsmdiskgroupTabs(tabFactory: TabFactory, label?: string) {
  const options: TabOptions = { label, setAggregated: true };
  tabFactory.addSubtab("Capacity", "asmdiskgroup-capacity-percent", "Used %", [
    { metric: 'capacity_percent', default: MPDefault.LINE },
  ], options);
  tabFactory.addSubtab("Capacity", "asmdiskgroup-capacity-total", "Total", [
    { metric: 'capacity_total', default: MPDefault.LINE },
  ], options);
  tabFactory.addSubtab("Capacity", "asmdiskgroup-capacity-used", "Used", [
    { metric: 'capacity_used', default: MPDefault.AREA_STACKED },
  ], options);
  tabFactory.addSubtab("Capacity", "asmdiskgroup-capacity-free", "Free", [
    { metric: 'capacity_free', default: MPDefault.AREA_STACKED },
  ], options);
  tabFactory.addTab("Usable after a disk failure", [
    { metric: 'usable_file', default: MPDefault.LINE },
    { metric: 'required_mirror_free', default: MPDefault.LINE },
  ], options);
  tabFactory.addTab("Offline disks", [
    { metric: 'offline_disks', default: MPDefault.LINE },
  ], options);
}

export class OracledbAsmdiskgroupsPage extends OracledbSingleItemPage {
  title: string = 'ASM Diskgroup';
  subsystem: string = 'odbfolder';

  async getPage() {
    let title = 'ASM Diskgroup';
    let tabs = [];

    const itemsPropertiesRepository = getDataSource().getRepository(ItemProperty);

    // the column definitions live on the subsystem they describe, not on the folder the property
    // happens to be stored against -- this.subsystem is 'odbfolder' and knows nothing about them
    tabs.push({
      title: 'Diskgroups',
      content: await getJSONTableBox(itemsPropertiesRepository, this.itemId, 'asmdiskgroup', {
        'ASM diskgroups': ['name', 'state', 'type', 'offline_disks', 'capacity_total', 'capacity_used',
          'capacity_free', 'capacity_percent', 'usable_file', 'required_mirror_free'],
      })
    });

    const diskgroups = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.ORACLEDB,
        subsystem: "asmdiskgroup",
        parents: {
          _parent: {
            item_id: this.itemId,
          },
        },
      },
      relations: { parents: { _parent: true } }
    });

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, 'asmdiskgroup', diskgroups.map(i => i.item_id));
    addAsmdiskgroupTabs(tabFactory, "Diskgroup");

    tabs.push(...tabFactory.getTabs());

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OracledbAsmdiskgroupitemPage extends OracledbSingleItemPage {
  subsystem = 'asmdiskgroup';
  title: string = 'Diskgroup';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const diskgroups = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.ORACLEDB,
        subsystem: "asmdiskgroup",
        item_id: this.itemId,
      },
      relations: { parents: { _parent: true } }
    });

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, 'asmdiskgroup', diskgroups.map(i => i.item_id));
    addAsmdiskgroupTabs(tabFactory);

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));

    return this.page;
  }
}

function addAsmdiskTabs(tabFactory: TabFactory, label?: string) {
  const parent = { label: "Diskgroup", subsystem: "asmdiskgroup" };
  const options: TabOptions = { label, parent, setAggregated: true };
  tabFactory.addSubtab("Capacity", "asmdisk-capacity-percent", "Used %", [
    { metric: 'capacity_percent', default: MPDefault.LINE },
  ], options);
  tabFactory.addSubtab("Capacity", "asmdisk-capacity-total", "Total", [
    { metric: 'capacity_total', default: MPDefault.LINE },
  ], options);
  tabFactory.addSubtab("Capacity", "asmdisk-capacity-used", "Used", [
    { metric: 'capacity_used', default: MPDefault.AREA_STACKED },
  ], options);
  tabFactory.addSubtab("Capacity", "asmdisk-capacity-free", "Free", [
    { metric: 'capacity_free', default: MPDefault.AREA_STACKED },
  ], options);
  tabFactory.addTab("Total IO", [
    { metric: 'read', default: MPDefault.AREA_STACKED },
    { metric: 'write', default: MPDefault.AREA_STACKED },
  ], options);
  tabFactory.addTab("Read IO", [
    { metric: 'read', default: MPDefault.AREA_STACKED },
  ], options);
  tabFactory.addTab("Write IO", [
    { metric: 'write', default: MPDefault.AREA_STACKED },
  ], options);
  tabFactory.addTab("Data", [
    { metric: 'bytes_read', default: MPDefault.AREA_STACKED },
    { metric: 'bytes_written', default: MPDefault.AREA_STACKED },
  ], options);
  tabFactory.addTab("Latency", [
    { metric: 'latency_read', default: MPDefault.LINE },
    { metric: 'latency_write', default: MPDefault.LINE },
  ], options);
  tabFactory.addTab("Hot/Cold IO", [
    { metric: 'hot_read', default: MPDefault.AREA_STACKED },
    { metric: 'hot_write', default: MPDefault.AREA_STACKED },
    { metric: 'cold_read', default: MPDefault.AREA_STACKED },
    { metric: 'cold_write', default: MPDefault.AREA_STACKED },
  ], options);
  tabFactory.addTab("Hot/Cold Data", [
    { metric: 'hot_bytes_read', default: MPDefault.AREA_STACKED },
    { metric: 'hot_bytes_written', default: MPDefault.AREA_STACKED },
    { metric: 'cold_bytes_read', default: MPDefault.AREA_STACKED },
    { metric: 'cold_bytes_written', default: MPDefault.AREA_STACKED },
  ], options);
  tabFactory.addTab("IO Errors", [
    { metric: 'read_errs', default: MPDefault.LINE },
    { metric: 'write_errs', default: MPDefault.LINE },
  ], options);
}

export class OracledbAsmdisksPage extends OracledbSingleItemPage {
  title: string = 'ASM Disk';
  subsystem: string = 'odbfolder';

  async getPage() {
    let title = 'ASM Disk';
    let tabs = [];

    const itemsPropertiesRepository = getDataSource().getRepository(ItemProperty);

    // as above: the definitions belong to 'asmdisk', not to the folder this.subsystem names
    tabs.push({
      title: 'Disks',
      content: await getJSONTableBox(itemsPropertiesRepository, this.itemId, 'asmdisk', {
        'ASM disks': ['name', 'diskgroup', 'path', 'failgroup', 'mode_status', 'state', 'header_status',
          'redundancy', 'capacity_total', 'capacity_used', 'capacity_free', 'capacity_percent',
          'read_errs', 'write_errs'],
      })
    });

    const disks = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.ORACLEDB,
        subsystem: "asmdisk",
        parents: {
          _parent: {
            item_id: this.itemId,
          },
        },
      },
      relations: { parents: { _parent: true } }
    });

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, 'asmdisk', disks.map(i => i.item_id));
    addAsmdiskTabs(tabFactory, "Disk");

    tabs.push(...tabFactory.getTabs());

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class OracledbAsmdiskitemPage extends OracledbSingleItemPage {
  subsystem = 'asmdisk';
  title: string = 'Disk';

  async getPage() {
    let title = this.title;
    let tabs: Tab[] = [];

    const disks = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.ORACLEDB,
        subsystem: "asmdisk",
        item_id: this.itemId,
      },
      relations: { parents: { _parent: true } }
    });

    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, 'asmdisk', disks.map(i => i.item_id));
    addAsmdiskTabs(tabFactory);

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

export class OracledbTopologyPage extends OracledbSingleItemPage {
  title: string = 'Topology';

  async getPage() {
    const item = this.itemId
      ? await this.objectItemsRepository.findOneBy({ item_id: this.itemId })
      : undefined;

    this.page = new Page(this.title, [
      await Topology.getTopologyRequestTab(this.hwType, item?.subsystem, this.itemId),
    ]);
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
    // Reached only from the Global Cache folder, which hangs off the odbfolder
    // (:353) — so this.itemId is the DATABASE, not an instance. An odbfolder
    // item owns no metrics table (PerformanceBuilder derives the table name
    // from object_items.subsystem), so the charts have to run on its instance
    // children. getAllDbs falls back to [item_id] when there are none.
    const uuids = await getAllDbs(this.subsystem, this.hwType, this.itemId);
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, "instance", uuids);

    tabFactory.addTab('Avg Get Time', [
      { metric: 'GlobalCacheAverageCRGetTime', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'GlobalCacheAverageCurrentGetTime', color: Color.metric.tertiary, default: MPDefault.LINE },
    ], { label: "Instance", setAggregated: true });
    tabFactory.addTab('Blocks Recieved', [
      { metric: 'GCCRBlockReceivedPerSecond', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'GCCurrentBlockReceivedPerSecond', color: Color.metric.tertiary, default: MPDefault.LINE },
    ], { label: "Instance", setAggregated: true });

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class OracledbViewonePage extends OracledbSingleItemPage {
  subsystem = 'instance';
  title: string = 'View One';

  async getPage() {
    let title = 'View One';
    let tabs = [];
    // Reached only from the Global Cache folder, which hangs off the odbfolder
    // (:353) — so this.itemId is the DATABASE, not an instance. An odbfolder
    // item owns no metrics table (PerformanceBuilder derives the table name
    // from object_items.subsystem), so the charts have to run on its instance
    // children. getAllDbs falls back to [item_id] when there are none.
    const uuids = await getAllDbs(this.subsystem, this.hwType, this.itemId);
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, "instance", uuids);

    tabFactory.addTab('View One', [
      { metric: 'gccrblock2way', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'gccurrentblock2way', color: Color.metric.secondary, default: MPDefault.LINE },
      { metric: 'gccrblock3way', color: Color.metric.tertiary, default: MPDefault.LINE },
      { metric: 'gccurrentblock3way', color: Color.metric.extended.first, default: MPDefault.LINE },
    ], { label: "Instance", setAggregated: true });

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class OracledbViewtwoPage extends OracledbSingleItemPage {
  subsystem = 'instance';
  title: string = 'View Two';

  async getPage() {
    let title = 'View Two';
    let tabs = [];
    // Reached only from the Global Cache folder, which hangs off the odbfolder
    // (:353) — so this.itemId is the DATABASE, not an instance. An odbfolder
    // item owns no metrics table (PerformanceBuilder derives the table name
    // from object_items.subsystem), so the charts have to run on its instance
    // children. getAllDbs falls back to [item_id] when there are none.
    const uuids = await getAllDbs(this.subsystem, this.hwType, this.itemId);
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, "instance", uuids);

    tabFactory.addTab('View Two', [
      { metric: 'gccrblockbusy', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'gccrblockcongested', color: Color.metric.tertiary, default: MPDefault.LINE },
      { metric: 'gccrgrant2way', color: Color.metric.secondary, default: MPDefault.LINE },
      { metric: 'gccrgrantcongested', color: Color.metric.extended.first, default: MPDefault.LINE },
      { metric: 'gccurrentblockbusy', color: Color.metric.extended.second, default: MPDefault.LINE },
      { metric: 'gccurrentblockcongested', color: Color.metric.extended.third, default: MPDefault.LINE },
      { metric: 'gccurrentgrant2way', color: Color.metric.extended.fourth, default: MPDefault.LINE },
      { metric: 'gccurrentgrantcongested', color: Color.metric.extended.fifth, default: MPDefault.LINE },
    ], { label: "Instance", setAggregated: true });

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class OracledbViewthreePage extends OracledbSingleItemPage {
  subsystem = 'instance';
  title: string = 'View Three';

  async getPage() {
    let title = 'View Three';
    let tabs = [];
    // Reached only from the Global Cache folder, which hangs off the odbfolder
    // (:353) — so this.itemId is the DATABASE, not an instance. An odbfolder
    // item owns no metrics table (PerformanceBuilder derives the table name
    // from object_items.subsystem), so the charts have to run on its instance
    // children. getAllDbs falls back to [item_id] when there are none.
    const uuids = await getAllDbs(this.subsystem, this.hwType, this.itemId);
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, "instance", uuids);

    tabFactory.addTab('View Three', [
      { metric: 'gccrblocklost', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'gccurrentblocklost', color: Color.metric.tertiary, default: MPDefault.LINE },
      { metric: 'GlobalCacheBlocksLost', color: Color.metric.secondary, default: MPDefault.LINE },
      { metric: 'GlobalCacheBlocksCorrupted', color: Color.metric.extended.first, default: MPDefault.LINE },
      { metric: 'gccrfailure', color: Color.metric.extended.second, default: MPDefault.LINE },
      { metric: 'gccurrentretry', color: Color.metric.extended.third, default: MPDefault.LINE },
    ], { label: "Instance", setAggregated: true });

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class OracledbViewfourPage extends OracledbSingleItemPage {
  subsystem = 'instance';
  title: string = 'View Four';

  async getPage() {
    let title = 'View Four';
    let tabs = [];
    // Reached only from the Global Cache folder, which hangs off the odbfolder
    // (:353) — so this.itemId is the DATABASE, not an instance. An odbfolder
    // item owns no metrics table (PerformanceBuilder derives the table name
    // from object_items.subsystem), so the charts have to run on its instance
    // children. getAllDbs falls back to [item_id] when there are none.
    const uuids = await getAllDbs(this.subsystem, this.hwType, this.itemId);
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, "instance", uuids);

    tabFactory.addTab('View Four', [
      { metric: 'gccurrentsplit', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'gccurrentmultiblockrequest', color: Color.metric.tertiary, default: MPDefault.LINE },
      { metric: 'gccurrentgrantbusy', color: Color.metric.secondary, default: MPDefault.LINE },
      { metric: 'gccrdiskread', color: Color.metric.extended.first, default: MPDefault.LINE },
      { metric: 'gccrmultiblockrequest', color: Color.metric.extended.second, default: MPDefault.LINE },
      { metric: 'gcbufferbusyacquire', color: Color.metric.extended.third, default: MPDefault.LINE },
      { metric: 'gcbufferbusyrelease', color: Color.metric.extended.fourth, default: MPDefault.LINE },
    ], { label: "Instance", setAggregated: true });

    this.page = new Page(title, tabs.concat(...tabFactory.getTabs()));
    return this.page;
  }
}

export class OracledbViewfivePage extends OracledbSingleItemPage {
  subsystem = 'instance';
  title: string = 'View Five';

  async getPage() {
    let title = 'View Five';
    let tabs = [];
    // Reached only from the Global Cache folder, which hangs off the odbfolder
    // (:353) — so this.itemId is the DATABASE, not an instance. An odbfolder
    // item owns no metrics table (PerformanceBuilder derives the table name
    // from object_items.subsystem), so the charts have to run on its instance
    // children. getAllDbs falls back to [item_id] when there are none.
    const uuids = await getAllDbs(this.subsystem, this.hwType, this.itemId);
    const tabFactory = new TabFactory(ClassKey.DATABASE, HwTypeKey.ORACLEDB, "instance", uuids);

    tabFactory.addTab('View Five', [
      { metric: 'gcremaster', color: Color.metric.primary, default: MPDefault.LINE },
    ], { label: "Instance", setAggregated: true });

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

    tabFactory.addTab('Total', [
      { metric: 'used', color: Color.metric.primary, default: MPDefault.AREA_STACKED },
      { metric: 'free', color: Color.metric.extended.second, default: MPDefault.AREA_STACKED },
      { metric: 'temp_files', color: Color.metric.tertiary, default: MPDefault.AREA_STACKED },
      { metric: 'log_capacity', color: Color.metric.secondary, default: MPDefault.AREA_STACKED },
      { metric: 'control_files', color: Color.metric.extended.first, default: MPDefault.AREA_STACKED },
      { metric: 'recoveryused', color: Color.metric.extended.third, default: MPDefault.AREA_STACKED },
      { metric: 'recoverysize', color: Color.metric.extended.fifth, default: MPDefault.LINE },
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

    this.page = new Page(title, [].concat(...tabFactory.getTabs(), ...tabs));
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
    ], { label: "Instance", parent: { label: 'Host', subsystem: 'host' }, setAggregated: aggregated });

    tabFactory.addTab('CPU', [
      { metric: 'CPUUsagePerSec', color: Color.metric.primary, default: MPDefault.AREA_STACKED },
    ], { label: "Instance", parent: { label: 'Host', subsystem: 'host' }, setAggregated: aggregated });

    tabFactory.addTab('Block changes', [
      { metric: 'DBBlockChangesPerSec', color: Color.metric.primary, default: MPDefault.LINE },
    ], { label: "Instance", parent: { label: 'Host', subsystem: 'host' }, setAggregated: aggregated });

    tabFactory.addTab('LogicalReadsPerSec', [
      { metric: 'LogicalReadsPerSec', color: Color.metric.primary, default: MPDefault.LINE },
    ], { label: "Instance", parent: { label: 'Host', subsystem: 'host' }, setAggregated: aggregated });

    tabFactory.addTab('Used', [
      { metric: 'used', color: Color.metric.primary, default: MPDefault.LINE },
    ], { label: "Instance", parent: { label: 'Host', subsystem: 'host' }, setAggregated: aggregated });

    tabFactory.addTab('Free', [
      { metric: 'free', color: Color.metric.primary, default: MPDefault.LINE },
    ], { label: "Instance", parent: { label: 'Host', subsystem: 'host' }, setAggregated: aggregated });

    tabFactory.addTab('Log size', [
      { metric: 'log_capacity', color: Color.metric.primary, default: MPDefault.LINE },
    ], { label: "Instance", parent: { label: 'Host', subsystem: 'host' }, setAggregated: aggregated });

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
    ], { setAggregated: aggregated });
    tabFactory.addTab('CPU', [
      { metric: 'CPUUsagePerSec', color: Color.metric.primary, default: this.total ? MPDefault.AREA_STACKED : MPDefault.LINE },
    ], { setAggregated: aggregated });
    tabFactory.addTab('CPU Usage/Txn', [
      { metric: 'CPUUsagePerTxn', color: Color.metric.primary, default: MPDefault.LINE },
    ], { setAggregated: aggregated });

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
    ], { setAggregated: aggregated });
    tabFactory.addTab('Physical', [
      { metric: 'PhysicalReadsPerSec', color: Color.metric.iops.read, default: MPDefault.LINE },
      { metric: 'PhysicalWritesPerSec', color: Color.metric.iops.write, default: MPDefault.LINE }
    ], { setAggregated: aggregated });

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
    ], { setAggregated: aggregated });
    tabFactory.addTab('Redo', [
      { metric: 'RedoGeneratedPerSec', color: Color.metric.primary, default: MPDefault.LINE },
    ], { setAggregated: aggregated });
    tabFactory.addTab('Physical Data', [
      { metric: 'PhysicalReadBytesPerSec', color: Color.metric.data.throughput.read, default: MPDefault.LINE },
      { metric: 'PhysicalWriteBytesPerSec', color: Color.metric.data.throughput.write, default: MPDefault.LINE }
    ], { setAggregated: aggregated });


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
    tabFactory.addTab('Block Change', [
      { metric: 'DBBlockChangesPerSec', color: Color.metric.primary, default: MPDefault.LINE },
    ], { setAggregated: aggregated });
    tabFactory.addTab('Logical Read', [
      { metric: 'LogicalReadsPerSec', color: Color.metric.primary, default: MPDefault.LINE },
    ], { setAggregated: aggregated });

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
    ], { setAggregated: aggregated });

    tabFactory.addTab('Blocking', [
      { metric: 'sessions_blocked', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'blocked_seconds_max', color: Color.metric.secondary, default: MPDefault.LINE },
    ], { setAggregated: aggregated });

    tabFactory.addTab('Long running', [
      { metric: 'active_seconds_max', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'transaction_seconds_max', color: Color.metric.secondary, default: MPDefault.LINE },
    ], { setAggregated: aggregated });

    if (this.total !== true) {
      const itemsPropertiesRepository = getDataSource().getRepository(ItemProperty);

      tabs.push({
        title: 'Blocking session',
        content: await getJSONTableBox(itemsPropertiesRepository, this.itemId, this.subsystem, {
          'Blocking sessions': ['waiter_sid', 'waiter_user', 'waiter_sql_id', 'event', 'seconds_blocked',
            'blocker', 'blocker_user', 'blocker_sql_id', 'blocker_status'],
        })
      });

    }

    this.page = new Page(title, [].concat(...tabFactory.getTabs(), ...tabs));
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
    ], { setAggregated: aggregated });
    tabFactory.addTab('Cursor', [
      { metric: 'OpenCursorsPerSec', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'CurrentOpenCursorsCount', color: Color.metric.secondary, default: MPDefault.LINE }
    ], { setAggregated: aggregated });
    tabFactory.addTab('Hard parse', [
      { metric: 'HardParseCountPerSec', color: Color.metric.primary, default: MPDefault.LINE },
    ], { setAggregated: aggregated });
    tabFactory.addTab('Execution', [
      { metric: 'ExecutionsPerSec', color: Color.metric.primary, default: MPDefault.LINE },
    ], { setAggregated: aggregated });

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
    ], { setAggregated: aggregated });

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
    ], { setAggregated: aggregated });
    tabFactory.addTab('PGA Cache Hit', [
      { metric: 'PGACacheHit', color: Color.metric.primary, default: MPDefault.LINE },
    ], { setAggregated: aggregated });
    tabFactory.addTab('Memory Sort', [
      { metric: 'MemorySortsRatio', color: Color.metric.primary, default: MPDefault.LINE },
    ], { setAggregated: aggregated });
    tabFactory.addTab('Soft Parse', [
      { metric: 'SoftParseRatio', color: Color.metric.primary, default: MPDefault.LINE },
    ], { setAggregated: aggregated });
    tabFactory.addTab('CPU Time', [
      { metric: 'DatabaseCPUTimeRatio', color: Color.metric.primary, default: MPDefault.LINE },
    ], { setAggregated: aggregated });
    tabFactory.addTab('Wait Time', [
      { metric: 'DatabaseWaitTimeRatio', color: Color.metric.primary, default: MPDefault.LINE },
    ], { setAggregated: aggregated });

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
    tabFactory.addTab('DB Files Read', [
      { metric: 'dbfilescatteredread', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'dbfilesequentialread', color: Color.metric.secondary, default: MPDefault.LINE }
    ], { setAggregated: aggregated });
    tabFactory.addTab('DB Files Write', [
      { metric: 'dbfilesinglewrite', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'dbfileparallelwrite', color: Color.metric.secondary, default: MPDefault.LINE }
    ], { setAggregated: aggregated });
    tabFactory.addTab('LOG Files Write', [
      { metric: 'logfilesync', color: Color.metric.primary, default: MPDefault.LINE },
      { metric: 'logfilesinglewrite', color: Color.metric.secondary, default: MPDefault.LINE },
      { metric: 'logfileparallelwrite', color: Color.metric.tertiary, default: MPDefault.LINE }
    ], { setAggregated: aggregated });
    tabFactory.addTab('Flashback Latency', [
      { metric: 'flashbacklogfilesync', color: Color.metric.primary, default: MPDefault.LINE },
    ], { setAggregated: aggregated });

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
    if (!jsonBody && !('property_value' in jsonBody)) {
      tableBoxes.push(...[]);
      continue;
    }
    let parsed;
    try {
      parsed = JSON.parse(jsonBody.property_value);
    } catch (e: any) {
      console.error(`[Oracledb] property '${tableName}' of item ${itemId} is not valid JSON: ${e.message}`);
      continue;
    }
    let body = await getTableInfoFromJSON(parsed, tableDefinitions[tableName], confDefinitions);
    table.fillTableAtOnce(body?.header, body?.rows);
    tableBoxes.push(table.generateBox());
  }

  return tableBoxes;
}
