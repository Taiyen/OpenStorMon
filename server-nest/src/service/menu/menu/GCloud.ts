import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE, UNIT_PREFIX } from '@xormon/common/constants/pageResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@xormon/common/menuResponse.dto';
import { ChartType, FourGraphBox, GraphBaseInterval, Metric, MetricAggregate, MultiGraphBox, Page, Tab } from '@xormon/common/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants'; import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { Overview } from './Overview';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { Table } from './Table';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { Top } from './Top';
import { Heatmap } from './Heatmap';
import { URL } from './URL';
import { ConfigurationTable } from './ConfigurationTable';
import { In } from 'typeorm';
import { AbstractFolder, AbstractPage } from './AbstractMenu';
import { Color } from '@const/color.constants';
import { MPDefault, TabFactory } from './TabFactory';
import { filterChildren } from '../utils';
import { Summary } from './Summary';

interface GCOverview {
  [key: string]: GCProjectOverviewObj
}

interface GCProjectOverviewObj {
  [key: string]: {
    running: number,
    stopped: number,
    item: ObjectItem
  }
}

export class GcloudFolder extends AbstractFolder {
  hwType: string = 'gcloud';
}

export class GcloudRootFolder extends GcloudFolder {

  async _get() {
    let menuItems: MenuFolder[] = [];

    menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
    menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration', 'configuration'));
    menuItems.push(new MenuLink('Compute TOP', this.hwType + '/compute-top', 'compute-top'));
    menuItems.push(new MenuLink('Database TOP', this.hwType + '/database-top', 'database-top'));
    menuItems.push(new MenuLink('Instance Overview', this.hwType + '/overview', 'overview'));

    let projects = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'project'
      },
      relations: {
        children: true
      }
    });

    for (let project of projects) {
      if (project.children.length >= 1) {
        let path = this.hwType + '/project?ids=' + project.item_id;
        menuItems.push(new MenuFolder(project.label, path, this.hwType, 'project', project.item_id, GcloudProjectFolder));
      }
    }

    this.children = menuItems;

    return menuItems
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

export class GcloudPage extends AbstractPage {
  hwType: string = 'gcloud';
  rootFolder: Newable<AbstractFolder> = GcloudRootFolder;
}

export class GcloudSubsystemFolder extends GcloudFolder {
  subsystem: string;
  itemId: string;

  constructor(itemId?: string) {
    super();
    if (itemId !== null) {
      this.itemId = itemId;
    }
  }
}

export abstract class GcloudSingleItemPage extends GcloudPage {
  subsystem: string;
}

export class GcloudConfigurationPage extends GcloudPage {
  title: string = 'Configuration';

  async getPage() {
    let title = 'Configuration';
    let tabs: Tab[] = [];

    // Compute
    /*let computeTable = new Table()
      .addHeader({ value: 'Host', property: 'hostcfg_uuid' })
      .addHeader({ value: 'Name', property: 'name', url: '{{this}}' })
      .addHeader({ value: 'Region', property: 'region' })
      .addHeader({ value: 'State', property: 'status'})
      .addHeader({ value: 'CPU Platform', property: 'cpuPlatform' })
      .addHeader({ value: 'IP', property: 'ip' })
      .addHeader({ value: 'Instance Size', property: 'size' })
      .addHeader({ value: 'Disk Size [GB]', number: true, unit: UNIT.bytes, property: 'diskSize' })
      .addHeader({ value: 'Created', property: 'creationTimestamp' });*/

    let computes = await this.objectItemsRepository.findBy({ hw_type: 'gcloud', subsystem: 'compute' });
    let computeTable = new ConfigurationTable(computes.map(compute => compute.item_id), ["status", "cpuPlatform", "ip_address", "size", "diskSize", "creationTimestamp"], ['project', 'region']);
    computeTable.setItemLabel("Compute name");
    computeTable.setAcl(this.request);

    tabs.push({
      title: 'Compute Engine',
      content: [await computeTable.generate()],
    });


    // Database
    /*let databaseTable = new Table()
      .addHeader({ value: 'Host', property: 'hostcfg_uuid' })
      .addHeader({ value: 'Name', property: 'name', url: '{{this}}' })
      .addHeader({ value: 'Region', property: 'region' })
      .addHeader({ value: 'State', number: true, property: 'status'})
      .addHeader({ value: 'IP', property: 'ip' })
      .addHeader({ value: 'Database Version', property: 'databaseVersion' })
      .addHeader({ value: 'Instance Size', property: 'size' })
      .addHeader({ value: 'Disk Type', property: 'dataDiskType', })
      .addHeader({ value: 'Disk Size [GB]', unit: UNIT.bytes, number: true, property: 'dataDiskSizeGb' });*/

    let databases = await this.objectItemsRepository.findBy({ hw_type: 'gcloud', subsystem: 'database' });

    let databaseTable = new ConfigurationTable(databases.map(db => db.item_id), ["status", "ip_address", "databaseVersion", "size", "dataDiskType", "dataDiskSizeGb"], ['project', 'region']);
    databaseTable.setItemLabel("Database name");
    databaseTable.setAcl(this.request);

    tabs.push({
      title: 'Database Engine',
      content: [await databaseTable.generate()],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}


export class GcloudProjectFolder extends GcloudSubsystemFolder {

  subsystem: string = "project";

  async getChildren() {
    let menuItems = [];

    menuItems.push(
      new MenuLink(
        'Compute Totals',
        this.hwType + '/compute-totals' + '?item_id=' + this.itemId,
        'compute-totals',
        undefined,
        true
      )
    );

    menuItems.push(
      new MenuLink(
        'Database Totals',
        this.hwType + '/database-totals' + '?item_id=' + this.itemId,
        'database-totals',
        undefined,
        true
      )
    );

    menuItems.push(
      new MenuLink(
        'Instance Overview',
        this.hwType + '/project-instance-overview' + '?item_id=' + this.itemId,
        'instance-overview',
        undefined,
        true
      )
    );

    const children = await this.itemRelationsRepository.find({
      where: {
        parent: this.itemId.toString(),
        _child: {
          subsystem: 'region'
        }
      },
      relations: {
        _child: true
      }
    });

    const items = [];
    for (const child of children) {
      items.push(child._child);
    }

    for (let item of items) {
      let path = this.hwType + '/region?ids=' + item.item_id;
      menuItems.push(new MenuFolder(item.label, path, 'gcloud', 'region', item.item_id, GcloudRegionFolder));
    }

    this.children = menuItems;

    return menuItems;
  }

}

export class GcloudOverviewPage extends GcloudPage {
  title: string = 'Overview';

  async getPage() {
    let title = 'Overview';

    let tabs: Tab[] = [];

    let regions = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: "region",
      }
    });

    // ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, regions.map(item => item.item_id));
      regions = regions.filter(item => ids.includes(item.item_id));
    }

    const projectRegionsConf = await this.itemPropertiesRepository.find({
      where: {
        item_id: In(regions.map((region) => region.item_id)),
        property_name: In(["running", "stopped"])
      },
      relations: {
        _item: {
          parents: {
            _parent: true
          }
        }
      }
    });

    let projectObject: GCProjectOverviewObj = {};

    for (const row of projectRegionsConf) {
      if (!projectObject[row.item_id]) {
        projectObject[row.item_id] = {
          running: 0,
          stopped: 0,
          item: row._item
        }
        projectObject[row.item_id][row.property_name] = +row.property_value;
      }
    }

    let overviewTable = new Table()
      .addHeader({ value: 'Project' })
      .addHeader({ value: 'Region' })
      .addHeader({ value: 'Running' })
      .addHeader({ value: 'Stopped' });


    for (const itemId in projectObject) {
      const parent = projectObject[itemId].item.parents.find(parent => parent._parent.subsystem === 'project');
      overviewTable.addRow([
        { order: 0, value: parent && parent._parent ? parent._parent.label : "unknown" },
        { order: 1, value: projectObject[itemId].item.label },
        { order: 2, value: projectObject[itemId].running },
        { order: 3, value: projectObject[itemId].stopped }
      ]);
    }

    overviewTable.sortByIndex(2);

    tabs.push({
      title: "Compute Overview",
      content: [
        overviewTable.generateBox()
      ]
    })

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class GcloudProjectinstanceoverviewPage extends GcloudPage {
  title: string = 'Overview';
  withItemId: boolean = true;

  async getPage() {
    let title = 'Overview';

    let tabs: Tab[] = [];

    let regions = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: "region",
        parents: {
          parent: this.itemId
        }
      }
    });

    // ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, regions.map(item => item.item_id));
      regions = regions.filter(item => ids.includes(item.item_id));
    }

    const projectRegionsConf = await this.itemPropertiesRepository.find({
      where: {
        item_id: In(regions.map((region) => region.item_id)),
        property_name: In(["running", "stopped"])
      },
      relations: {
        _item: true
      }
    });

    let projectObject: GCProjectOverviewObj = {};

    for (const row of projectRegionsConf) {
      if (!projectObject[row.item_id]) {
        projectObject[row.item_id] = {
          running: 0,
          stopped: 0,
          item: row._item
        }
        projectObject[row.item_id][row.property_name] = +row.property_value;
      }
    }

    let overviewTable = new Table()
      .addHeader({ value: 'Region' })
      .addHeader({ value: 'Running' })
      .addHeader({ value: 'Stopped' })


    for (const itemId in projectObject) {
      overviewTable.addRow([
        { order: 0, value: projectObject[itemId].item.label },
        { order: 1, value: projectObject[itemId].running },
        { order: 2, value: projectObject[itemId].stopped }
      ])
    }

    tabs.push({
      title: "Compute Overview",
      content: [
        overviewTable.generateBox()
      ]
    })

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class GcloudRegionFolder extends GcloudSubsystemFolder {
  isParentId: boolean = true;
  async getChildren() {
    let menuItems = [];

    const computes = await this.itemRelationsRepository.find({
      where: {
        parent: this.itemId.toString(),
        _child: {
          subsystem: 'compute'
        }
      }
    });

    const databases = await this.itemRelationsRepository.find({
      where: {
        parent: this.itemId.toString(),
        _child: {
          subsystem: 'database'
        }
      }
    });

    const subsystems = [{
      "label": "Google Cloud Compute",
      "subsystem": "compute"
    }, {
      "label": "Google Cloud Database",
      "subsystem": "database"
    },
    ]

    const menuLinks: MenuLink[] = [];
    const menuFolders: MenuFolder[] = [];

    for (const subsystemIndex in subsystems) {
      if (subsystems[subsystemIndex].subsystem === "compute") {
        let path = this.hwType + '/' + subsystems[subsystemIndex].subsystem + '?ids=' + this.itemId.toString();
        menuLinks.push(new MenuLink('Compute Totals', this.hwType + '/region-compute-totals?item_id=' + this.itemId, 'region-totals', undefined, true));
        if (computes.length >= 1) {
          menuFolders.push(new MenuFolder(subsystems[subsystemIndex].label, path, this.hwType, subsystems[subsystemIndex].subsystem, this.itemId.toString(), GcloudComputeFolder));
        }
      }
      if (subsystems[subsystemIndex].subsystem === "database" && databases.length >= 1) {
        let path = this.hwType + '/' + subsystems[subsystemIndex].subsystem + '?ids=' + this.itemId.toString();
        menuLinks.push(new MenuLink('Database Totals', this.hwType + '/region-database-totals?item_id=' + this.itemId, 'region-totals', undefined, true));
        menuFolders.push(new MenuFolder(subsystems[subsystemIndex].label, path, this.hwType, subsystems[subsystemIndex].subsystem, this.itemId.toString(), GcloudDatabaseFolder));
      }
    }

    menuItems.push(...menuLinks);
    menuItems.push(...menuFolders);

    return menuItems;
  }

  async getChildrenAcl() {
    return await filterChildren(this, GcloudComputeFolder);
  }
}

export class GcloudComputetopPage extends GcloudPage {
  title: string = 'Compute TOP';

  async getPage() {
    const top = new Top();
    top.setSubsystem('gcloud', 'compute');
    top.setParentSubsystem('region');
    top.setAcl(this.request);

    const tabs = await top.genTabs();
    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export class GcloudDatabasetopPage extends GcloudPage {
  title: string = 'Database TOP';

  async getPage() {
    const top = new Top();
    top.setSubsystem('gcloud', 'database');
    top.setParentSubsystem('region');
    top.setAcl(this.request);

    const tabs = await top.genTabs();
    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export class GcloudHeatmapPage extends GcloudPage {
  title: string = 'Heatmap';

  async getPage() {
    let title = 'Heatmap';

    let tabs: Tab[] = [];

    // Compute heatmap
    tabs.push({
      title: 'Compute',
      content:
        Object.values(await new Heatmap('gcloud', 'compute', true)
          .computedHeatmapBox(ClassKey.CLOUD, this.request))
      ,
    });

    // Compute Table
    let computeTable = new Table()
      .addHeader({ value: "Project" })
      .addHeader({ value: 'Region' })
      .addHeader({ value: 'Compute' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' })

    let computes = await this.objectItemsRepository.find({
      where: {
        hw_type: 'gcloud',
        subsystem: 'compute',
        parents: {
          _parent: {
            subsystem: 'region'
          }
        }
      },
      relations: {
        heatmaps: true,
        parents: {
          _parent: true
        }
      }
    });

    // ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, computes.map(item => item.item_id));
      computes = computes.filter(item => ids.includes(item.item_id));
    }

    for (const compute of computes) {
      const region = compute.parents.find(parent => parent._parent.subsystem === 'region');
      const cpu = compute.heatmaps.find(heatmap => heatmap.metric === 'cpu_util');
      const project = compute.parents.find(parent => parent._parent.subsystem === 'region');
      computeTable.addRow([
        { order: 0, value: project && project._parent ? project._parent.label : null },
        { order: 1, value: region._parent.label },
        { order: 2, value: compute.label, url: URL.generate('gcloud', 'compute', compute.item_id) },
        { order: 3, value: cpu ? cpu.value : null },
      ]);
    }

    computeTable.sortByIndex(3);
    computeTable.setBoxExport("gcloud_heapmap_compute_table");

    tabs.push({
      title: 'Compute table',
      content: [computeTable.generateBox()],
    });

    // Database heatmap
    tabs.push({
      title: 'Database',
      content:
        Object.values(await new Heatmap('gcloud', 'database', true)
          .computedHeatmapBox(ClassKey.CLOUD, this.request))
      ,
    });

    // Database table
    let databaseTable = new Table()
      .addHeader({ value: 'Project' })
      .addHeader({ value: 'Region' })
      .addHeader({ value: 'Database' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' })

    let databases = await this.objectItemsRepository.find({
      where: {
        hw_type: 'gcloud',
        subsystem: 'database',
        parents: {
          _parent: {
            subsystem: 'region'
          }
        }
      },
      relations: {
        heatmaps: true,
        parents: {
          _parent: true
        }
      }
    });

    // ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, databases.map(item => item.item_id));
      databases = databases.filter(item => ids.includes(item.item_id));
    }

    for (const database of databases) {
      const cpu = database.heatmaps.find(heatmap => heatmap.metric === 'cpu_util');
      const region = database.parents.find(parent => parent._parent.subsystem === 'region');
      const project = database.parents.find(parent => parent._parent.subsystem === 'project');
      databaseTable.addRow([
        { order: 0, value: project && project._parent ? project._parent.label : null },
        { order: 1, value: region._parent.label },
        { order: 2, value: database.label ? database.label : null, url: database ? URL.generate('gcloud', 'database', database.item_id) : undefined },
        { order: 3, value: cpu ? cpu.value : null },
      ]);
    }
    databaseTable.sortByIndex(3);
    tabs.push({
      title: 'Database table',
      content: [databaseTable.generateBox()],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

const getComputeTotalsTabs = (computes: string[], subsystem: string) => {
  const tabFactory = new TabFactory(ClassKey.CLOUD, HwTypeKey.GCLOUD, subsystem, computes);
  tabFactory.addTab("CPU", { metric: "cpu_util", default: MPDefault.LINE_AGGR }, undefined, undefined, true);
  tabFactory.addTab("Disk", [
    { metric: "read_bytes", default: MPDefault.READ_LINE_AGGR },
    { metric: "write_bytes", default: MPDefault.WRITE_LINE_AGGR }
  ], undefined, undefined, true);
  tabFactory.addTab("LAN", [
    { metric: "received_bytes", default: MPDefault.READ_LINE_AGGR },
    { metric: "sent_bytes", default: MPDefault.WRITE_LINE_AGGR }
  ], undefined, undefined, true);
  tabFactory.addTab("IO", [
    { metric: "read_ops", default: MPDefault.READ_LINE_AGGR },
    { metric: "write_ops", default: MPDefault.WRITE_LINE_AGGR }
  ], undefined, undefined, true);
  return tabFactory.getTabs();
}
export class GcloudComputetotalsPage extends GcloudSingleItemPage {
  subsystem: string = 'project';
  withItemId: boolean = true;

  async getPage() {

    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });

    let regionIds = (await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: "region",
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    })).map((item) => item.item_id);

    let computes = (await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'compute',
        parents: {
          parent: In(regionIds)
        }
      },
      relations: {
        parents: true
      }
    })).map(item => item.item_id);

    let title = 'Region ' + (item !== null ? item.label : this.itemId);

    this.page = new Page(title, getComputeTotalsTabs(computes, "compute"));

    return this.page;
  }

}

export class GcloudRegioncomputetotalsPage extends GcloudSingleItemPage {
  subsystem: string = 'region';
  withItemId: boolean = true;

  async getPage() {

    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });

    let computes = (await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'compute',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    })).map(item => item.item_id);

    let title = 'Region ' + (item !== null ? item.label : this.itemId);

    this.page = new Page(title, getComputeTotalsTabs(computes, "compute"));

    return this.page;
  }

}

const getDatabaseTotalsTabs = (databases: string[], subsystem: string) => {
  const tabFactory = new TabFactory(ClassKey.CLOUD, HwTypeKey.GCLOUD, subsystem, databases);
  tabFactory.addTab("CPU", { metric: "cpu_util", default: MPDefault.LINE_AGGR }, undefined, undefined, true);
  tabFactory.addTab("IO", [
    { metric: "read_ops", default: MPDefault.READ_LINE_AGGR },
    { metric: "write_ops", default: MPDefault.WRITE_LINE_AGGR }
  ], undefined, undefined, true);
  tabFactory.addTab("LAN", [
    { metric: "received_bytes", default: MPDefault.READ_LINE_AGGR },
    { metric: "sent_bytes", default: MPDefault.WRITE_LINE_AGGR }
  ], undefined, undefined, true);
  tabFactory.addTab("Connections", { metric: "connections", default: MPDefault.LINE_AGGR }, undefined, undefined, true);
  tabFactory.addTab("Queries", { metric: "queries", default: MPDefault.LINE_AGGR }, undefined, undefined, true);
  tabFactory.addTab("Questions", { metric: "questions", default: MPDefault.LINE_AGGR }, undefined, undefined, true);
  tabFactory.addTab("Transactions", { metric: "transaction_count", default: MPDefault.LINE_AGGR }, undefined, undefined, true);
  tabFactory.addTab("InnoDB IO", [
    { metric: "innodb_read", default: MPDefault.READ_LINE_AGGR },
    { metric: "innodb_write", default: MPDefault.WRITE_LINE_AGGR }
  ], undefined, undefined, true);
  tabFactory.addTab("InnoDB buffer", [
    { metric: "innodb_buffer_free", default: MPDefault.LINE_AGGR },
    { metric: "innodb_buffer_total", default: MPDefault.LINE_AGGR }
  ], undefined, undefined, true);
  tabFactory.addTab("InnoDB Fsyncs", [
    { metric: "innodb_data_fsyncs", default: MPDefault.READ_LINE_AGGR },
    { metric: "innodb_os_fsyncs", default: MPDefault.WRITE_LINE_AGGR }
  ], undefined, undefined, true);

  return tabFactory.getTabs();
}
export class GcloudDatabasetotalsPage extends GcloudSingleItemPage {
  subsystem: string = 'project';
  withItemId: boolean = true;

  async getPage() {

    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });

    let regionIds = (await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: "region",
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    })).map((item) => item.item_id);

    let databases = (await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'database',
        parents: {
          parent: In(regionIds)
        }
      },
      relations: {
        parents: true
      }
    })).map(item => item.item_id);

    let title = 'Region ' + (item !== null ? item.label : this.itemId);

    this.page = new Page(title, getDatabaseTotalsTabs(databases, "database"));

    return this.page;
  }

}

export class GcloudRegiondatabasetotalsPage extends GcloudSingleItemPage {
  subsystem: string = 'region';
  withItemId: boolean = true;

  async getPage() {

    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });

    let databases = (await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'database',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    })).map(item => item.item_id);

    let title = 'Region ' + (item !== null ? item.label : this.itemId);

    this.page = new Page(title, getDatabaseTotalsTabs(databases, "database"));

    return this.page;
  }

}

export class GcloudComputeFolder extends GcloudSubsystemFolder {
  async getChildren() {
    let menuItems = [];

    let children = await this.itemRelationsRepository.find({
      relations: {
        _child: true
      },
      where: {
        parent: this.itemId.toString(),
        _child: {
          subsystem: 'compute'
        }
      },
      order: {
        _child: {
          label: "ASC"
        }
      }
    });

    const items = [];
    for (const child of children) {
      items.push(child._child);
    }

    for (let item of items) {
      let path = this.hwType + '/compute?item_id=' + item.item_id;
      menuItems.push(new MenuLink(item.label, path, 'compute', item.item_id));
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class GcloudDatabaseFolder extends GcloudSubsystemFolder {

  async getChildren() {
    let menuItems = [];

    let children = await this.itemRelationsRepository.find({
      relations: {
        _child: true
      },
      where: {
        parent: this.itemId.toString(),
        _child: {
          subsystem: 'database'
        }
      }
    });

    const items = [];
    for (const child of children) {
      items.push(child._child);
    }

    for (let item of items) {
      let path = this.hwType + '/database?item_id=' + item.item_id;
      menuItems.push(new MenuLink(item.label, path, 'database', item.item_id));
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class GcloudComputePage extends GcloudSingleItemPage {
  subsystem: string = 'compute';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Compute ' + (item !== null ? item.label : this.itemId);

    const tabFactory = new TabFactory(ClassKey.CLOUD, HwTypeKey.GCLOUD, "compute", [this.itemId]);

    const summary = await (new Summary(this.itemId, this.request)).gen();

    tabFactory.addTab("CPU", { metric: "cpu_util", default: MPDefault.LINE });
    tabFactory.addTab("Disk", [
      { metric: "read_bytes", default: MPDefault.LINE },
      { metric: "write_bytes", default: MPDefault.LINE }
    ]);
    tabFactory.addTab("LAN", [
      { metric: "received_bytes", default: MPDefault.READ_LINE },
      { metric: "sent_bytes", default: MPDefault.WRITE_LINE }
    ]);
    tabFactory.addTab("IO", [
      { metric: "read_ops", default: MPDefault.READ_LINE },
      { metric: "write_ops", default: MPDefault.WRITE_LINE }
    ]);

    //this.page = new Page(title, tabFactory.getTabs());
    this.page = new Page(title, [summary, ...tabFactory.getTabs()])

    return this.page;
  }


}

export class GcloudDatabasePage extends GcloudSingleItemPage {
  subsystem: string = 'database';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Database ' + (item !== null ? item.label : this.itemId);

    const tabFactory = new TabFactory(ClassKey.CLOUD, HwTypeKey.GCLOUD, "database", [this.itemId]);
    tabFactory.addTab("CPU", { metric: "cpu_util", default: MPDefault.LINE });
    tabFactory.addTab("Disk Capacity", [
      { metric: "disk_used", color: Color.metric.data.capacity.used, default: MPDefault.AREA },
      { metric: "disk_quota", color: Color.metric.data.capacity.total, default: MPDefault.AREA }
    ]);
    tabFactory.addTab("IO", [
      { metric: "read_ops", default: MPDefault.READ_LINE },
      { metric: "write_ops", default: MPDefault.WRITE_LINE }
    ]);
    tabFactory.addTab("LAN", [
      { metric: "received_bytes", default: MPDefault.READ_LINE },
      { metric: "sent_bytes", default: MPDefault.WRITE_LINE }
    ]);
    tabFactory.addTab("Memory", [
      { metric: "mem_used", color: Color.metric.memory.used, default: MPDefault.AREA },
      { metric: "mem_total", color: Color.metric.memory.total, default: MPDefault.AREA }
    ]);
    tabFactory.addTab("Connections", { metric: "connections", color: Color.metric.primary, default: MPDefault.LINE });
    tabFactory.addTab("Queries", { metric: "queries", color: Color.metric.primary, default: MPDefault.LINE });
    tabFactory.addTab("Questions", { metric: "questions", color: Color.metric.primary, default: MPDefault.LINE });
    tabFactory.addTab("Transactions", { metric: "transaction_count", color: Color.metric.primary, default: MPDefault.LINE });
    tabFactory.addTab("InnoDB IO", [
      { metric: "innodb_read", default: MPDefault.READ_LINE },
      { metric: "innodb_write", default: MPDefault.WRITE_LINE }
    ]);
    tabFactory.addTab("InnoDB buffer", [
      { metric: "innodb_buffer_free", color: Color.metric.free, default: MPDefault.AREA },
      { metric: "innodb_buffer_total", color: Color.metric.total, default: MPDefault.AREA }
    ]);
    tabFactory.addTab("InnoDB Fsyncs", [
      { metric: "innodb_data_fsyncs", color: Color.metric.primary, default: MPDefault.LINE },
      { metric: "innodb_os_fsyncs", color: Color.metric.secondary, default: MPDefault.LINE }
    ]);

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}


export class GCloudOverviewPage extends GcloudPage {
  title: string = 'Overview';

  async getPage() {
    let title = 'Overview';
    let tabs: Tab[] = [];

    const overview = new Overview('gcloud');

    let computes = await this.objectItemsRepository.find({
      where: {
        hw_type: 'gcloud',
        subsystem: 'compute'
      }
    })

    // ACL filter
    computes = await ACLCheck.filterObjectItemsWithRequest(this.request, computes);

    overview.addCategory('Compute', computes.map(item => {
      return {
        label: item.label,
        item_id: item.item_id
      }
    }))

    tabs.push({
      title: 'Compute',
      content: [
        overview.form()
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
