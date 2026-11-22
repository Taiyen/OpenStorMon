import { CHART_TYPE } from '@const/pageResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@dto/menuResponse.dto';
import { Page, Tab } from '@dto/pageResponse.dto';
import { TabFactory } from './TabFactory';
import { Heatmap } from './Heatmap';
import { Table } from './Table';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { URL } from './URL';
import { Top } from './Top';
import { ConfigurationTable } from './ConfigurationTable';
import { AbstractFolder, AbstractPage } from "./AbstractMenu";
import { Color } from '@const/color.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants';
import { filterChildren } from '../utils';
import { Summary } from './Summary';
import { createLazyContentURL } from './MenuDefinitions';
import { ObjectItem } from '@entity/objectItem.entity';
import { ItemProperty } from '@entity/itemProperty.entity';
import { AwsEc2 } from '@entity/metrics/aws/awsEc2.entity'

// menu folders
export class AwsFolder extends AbstractFolder {
  hwType: string = 'aws';
}

export class AwsSubsystemFolder extends AwsFolder {
  subsystem: string;
  itemId: string;

  constructor(itemId?: string) {
    super();
    if (itemId !== null) {
      this.itemId = itemId;
    }
  }
}

export class AwsRootFolder extends AwsFolder {
  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
    menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration', 'configuration'));
    //menuItems.push(new MenuLink('Status', this.hwType + '/status', 'status'));
    menuItems.push(new MenuLink('VM TOP', this.hwType + '/top', 'top'));
    //menuItems.push(new MenuLink('Instance Overview', this.hwType + '/instance-overview', 'instance-overview'));

    let regions = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'region',
      }, order: {
        label: "ASC",
      },
    });
    for (let region of regions) {
      let oneChild = await this.itemRelationsRepository.findOne({
        where: {
          parent: region.item_id.toString()
        }
      });
      if (oneChild) {
        let path = this.hwType + '/region?ids=' + region.item_id;
        menuItems.push(new MenuFolder(region.label, path, this.hwType, 'region', region.item_id, AwsRegionFolder));
      }
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class AwsRegionFolder extends AwsSubsystemFolder {
  isParentId: boolean = true;
  async getChildren() {
    let menuItems = [];

    const subsystems = [{
      "label": "Elastic Compute Cloud",
      "subsystem": "ec2",
      "total": "EC2 Totals",
      "folder": AwsEc2Folder
    }, {
      "label": "Elastic Block Store",
      "subsystem": "ebs",
      "total": "EBS Totals",
      "folder": AwsEbsFolder
    }, {
      "label": "Lambda",
      "subsystem": "lambda",
      "total": "Lambda Totals",
      "folder": AwsLambdaFolder
    },
    {
      "label": "Relational Database Service",
      "subsystem": "rds",
      "total": "RDS Totals",
      "folder": AwsRdsFolder
    },
    {
      "label": "Api Gateway",
      "subsystem": "api",
      "total": "API Totals",
      "folder": AwsApiFolder
    },
    ];

    const folders: MenuFolder[] = [];
    for (const subsystem of subsystems) {
      if (await this.objectItemsRepository.findOneBy({
        hw_type: HwTypeKey.AWS,
        subsystem: subsystem.subsystem,
        parents: {
          parent: this.itemId.toString()
        }
      })) {
        // add total
        menuItems.push(new MenuLink(subsystem.total, this.hwType + '/' + subsystem.subsystem + '-total?item_id=' + this.itemId, 'ec2'));

        // add folder
        let path = this.hwType + '/' + subsystem.subsystem + '?ids=' + this.itemId.toString();
        folders.push(new MenuFolder(subsystem.label, path, this.hwType, subsystem.subsystem, this.itemId.toString(), subsystem.folder));
      }
    }

    menuItems = menuItems.concat(folders);

    return menuItems;
  }

  async getChildrenAcl() {
    return await filterChildren(this, AwsEc2Folder);
  }
}

export class AwsEc2Folder extends AwsSubsystemFolder {
  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuFolder('Running', this.hwType + '/ec2-running?ids=' + this.itemId, this.hwType, 'ec2', this.itemId, AwsEc2runningFolder));
    menuItems.push(new MenuFolder('Stopped', this.hwType + '/ec2-stopped?ids=' + this.itemId, this.hwType, 'ec2', this.itemId, AwsEc2stoppedFolder));

    this.children = menuItems;

    return menuItems;
  }

  async getChildrenAcl() {
    let menuItems = [];

    let children = await this.itemRelationsRepository.find({
      relations: {
        _child: true
      },
      where: {
        parent: this.itemId.toString(),
        _child: {
          subsystem: 'ec2'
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
      let path = this.hwType + '/ec2?item_id=' + item.item_id;
      menuItems.push(new MenuLink(item.label, path, 'ec2', item.item_id));
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class AwsEbsFolder extends AwsSubsystemFolder {
  async getChildren() {
    let menuItems = [];

    let children = await this.itemRelationsRepository.find({
      relations: {
        _child: true
      },
      where: {
        parent: this.itemId.toString(),
        _child: {
          subsystem: 'ebs'
        }
      }
    });

    const items = [];
    for (const child of children) {
      items.push(child._child);
    }

    for (let item of items) {
      let path = this.hwType + '/ebs?item_id=' + item.item_id;
      menuItems.push(new MenuLink(item.label, path, 'ebs', item.item_id));
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class AwsEc2runningFolder extends AwsSubsystemFolder {
  async getChildren() {
    let menuItems = [];
    const children = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'ec2',
        properties: {
          property_name: "State",
          property_value: "running"
        },
        parents: {
          parent: this.itemId.toString()
        }
      },
      order: {
        label: "ASC"
      }
    });

    for (const child of children) {
      menuItems.push(new MenuLink(child.label, this.hwType + '/ec2?item_id=' + child.item_id, 'ec2', child.item_id));
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class AwsEc2stoppedFolder extends AwsSubsystemFolder {
  async getChildren() {
    let menuItems = [];
    const children = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'ec2',
        properties: {
          property_name: "State",
          property_value: "stopped"
        },
        parents: {
          parent: this.itemId.toString()
        }
      },
      order: {
        label: "ASC"
      }
    });

    for (const child of children) {
      menuItems.push(new MenuLink(child.label, this.hwType + '/ec2?item_id=' + child.item_id, 'ec2', child.item_id));
    }
    this.children = menuItems;

    return menuItems;
  }
}


export class AwsLambdaFolder extends AwsSubsystemFolder {
  async getChildren() {
    let menuItems = [];

    let children = await this.itemRelationsRepository.find({
      relations: {
        _child: true
      },
      where: {
        parent: this.itemId.toString(),
        _child: {
          subsystem: 'lambda'
        }
      }
    });

    const items = [];
    for (const child of children) {
      items.push(child._child);
    }

    for (let item of items) {
      let path = this.hwType + '/lambda?item_id=' + item.item_id;
      menuItems.push(new MenuLink(item.label, path, 'lambda', item.item_id));
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class AwsRdsFolder extends AwsSubsystemFolder {
  async getChildren() {
    let menuItems = [];

    let children = await this.itemRelationsRepository.find({
      relations: {
        _child: true
      },
      where: {
        parent: this.itemId.toString(),
        _child: {
          subsystem: 'rds'
        }
      }
    });

    const items = [];
    for (const child of children) {
      items.push(child._child);
    }

    for (let item of items) {
      let path = this.hwType + '/rds?item_id=' + item.item_id;
      menuItems.push(new MenuLink(item.label, path, 'rds', item.item_id));
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class AwsApiFolder extends AwsSubsystemFolder {
  async getChildren() {
    let menuItems = [];

    let children = await this.itemRelationsRepository.find({
      relations: {
        _child: true
      },
      where: {
        parent: this.itemId.toString(),
        _child: {
          subsystem: 'api'
        }
      }
    });

    const items = [];
    for (const child of children) {
      items.push(child._child);
    }

    for (let item of items) {
      let path = this.hwType + '/api?item_id=' + item.item_id;
      menuItems.push(new MenuLink(item.label, path, 'api', item.item_id));
    }
    this.children = menuItems;

    return menuItems;
  }
}



export class AwsPage extends AbstractPage {
  hwType: string = 'aws';
  rootFolder: Newable<AbstractFolder> = AwsRootFolder;
}

export abstract class AwsItemPage extends AwsPage {
  subsystem: string;
}


export class AwsEc2Page extends AwsItemPage {
  subsystem: string = 'ec2';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'EC2 ' + (item ? item.label : this.itemId);

    let tabs: Tab[] = [];

    const summary = await (new Summary(this.itemId, this.request)).gen();

    if (summary) {
      tabs.push(summary);
    }

    const tabFactory = new TabFactory(ClassKey.CLOUD, HwTypeKey.AWS, this.subsystem, [this.itemId]);

    tabFactory.addTab('CPU', [
      { metric: 'CpuCount', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.cpu.available },
      { metric: 'CpuCoresUtilization', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.cpu.used },
    ]);

    tabFactory.addTab('CPU%', { metric: 'CPUUtilization', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

    tabFactory.addTab('Data', [
      { metric: 'DiskReadBytes', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.data.throughput.read },
      { metric: 'DiskWriteBytes', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.data.throughput.write },
    ]);

    tabFactory.addTab('IO', [
      { metric: 'DiskReadOps', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.iops.read },
      { metric: 'DiskWriteOps', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.iops.write },
    ]);

    tabFactory.addTab('LAN', [
      { metric: 'NetworkIn', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.network.throughput.read },
      { metric: 'NetworkOut', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.network.throughput.write },
    ]);

    tabs.push(...tabFactory.getTabs());

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class AwsEbsPage extends AwsItemPage {
  subsystem: string = 'ebs';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'EBS ' + (item ? item.label : this.itemId);

    const tabFactory = new TabFactory(ClassKey.CLOUD, HwTypeKey.AWS, this.subsystem, [this.itemId]);

    tabFactory.addTab('Data', [
      { metric: 'VolumeReadBytes', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.data.throughput.read },
      { metric: 'VolumeWriteBytes', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.data.throughput.write },
    ]);

    tabFactory.addTab('IO', [
      { metric: 'VolumeReadOps', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.iops.read },
      { metric: 'VolumeWriteOps', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.iops.write },
    ]);

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class AwsLambdaPage extends AwsItemPage {
  subsystem: string = 'lambda';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Lambda ' + (item ? item.label : this.itemId);

    const tabFactory = new TabFactory(ClassKey.CLOUD, HwTypeKey.AWS, this.subsystem, [this.itemId]);

    tabFactory.addTab('Invocations', { metric: 'Invocations', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });
    tabFactory.addTab('Errors', { metric: 'Errors', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });
    tabFactory.addTab('Throttles', { metric: 'Throttles', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });
    tabFactory.addTab('Duration', { metric: 'Duration', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });
    tabFactory.addTab('ConcurrentExecutions', { metric: 'ConcurrentExecutions', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class AwsRdsPage extends AwsItemPage {
  subsystem: string = 'rds';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Rds ' + (item ? item.label : this.itemId);

    const tabFactory = new TabFactory(ClassKey.CLOUD, HwTypeKey.AWS, this.subsystem, [this.itemId]);

    tabFactory.addTab('CPU %', { metric: 'CPUUtilization', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });
    tabFactory.addTab('Burst Balance', { metric: 'BurstBalance', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });
    tabFactory.addTab('Database Connections', { metric: 'DatabaseConnections', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });
    tabFactory.addTab('Free memory', { metric: 'FreeableMemory', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });
    tabFactory.addTab('Free storage', { metric: 'FreeStorageSpace', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

    tabFactory.addTab('Data', [
      { metric: 'ReadThroughput', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.data.throughput.read },
      { metric: 'WriteThroughput', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.data.throughput.write },
    ]);
    tabFactory.addTab('IO', [
      { metric: 'ReadIOPS', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.iops.read },
      { metric: 'WriteIOPS', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.iops.write },
    ]);
    tabFactory.addTab('LAN', [
      { metric: 'NetworkReceiveThroughput', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.network.throughput.read },
      { metric: 'NetworkTransmitThroughput', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.network.throughput.write },
    ]);
    tabFactory.addTab('Latency', [
      { metric: 'ReadLatency', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.data.latency.read },
      { metric: 'WriteLatency', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.data.latency.write },
    ]);

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class AwsApiPage extends AwsItemPage {
  subsystem: string = 'api';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'API ' + (item ? item.label : this.itemId);

    const tabFactory = new TabFactory(ClassKey.CLOUD, HwTypeKey.AWS, this.subsystem, [this.itemId]);

    tabFactory.addTab('API Request', { metric: 'Count', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });
    tabFactory.addTab('Latency', { metric: 'Latency', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });
    tabFactory.addTab('Integration Latency', { metric: 'IntegrationLatency', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });
    tabFactory.addTab('5XX Error', { metric: '5XXError', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });
    tabFactory.addTab('4XX Error', { metric: '4XXError', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class AwsEc2totalPage extends AwsItemPage {
  subsystem: string = 'ec2';
  withItemId = true;

  async getPage() {
    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });
    let title = 'EC2 Total';

    const tabFactory = new TabFactory(ClassKey.CLOUD, HwTypeKey.AWS, this.subsystem, items.map(item => item.item_id));
    const options = { setAggregated: true };

    tabFactory.addTab('CPU', { metric: 'CpuCoresUtilization', type: CHART_TYPE.line, stacked: false, order: 0 }, options);
    tabFactory.addTab('CPU%', { metric: 'CPUUtilization', type: CHART_TYPE.line, stacked: false, order: 0 }, options);

    tabFactory.addTab('Data', [
      { metric: 'DiskReadBytes', type: CHART_TYPE.area, stacked: true, order: -1 },
      { metric: 'DiskWriteBytes', type: CHART_TYPE.area, stacked: true, order: 0 },
    ], options);

    tabFactory.addTab('IO', [
      { metric: 'DiskReadOps', type: CHART_TYPE.area, stacked: true, order: -1 },
      { metric: 'DiskWriteOps', type: CHART_TYPE.area, stacked: true, order: 0 },
    ], options);

    tabFactory.addTab('LAN', [
      { metric: 'NetworkIn', type: CHART_TYPE.area, stacked: true, order: -1 },
      { metric: 'NetworkOut', type: CHART_TYPE.area, stacked: true, order: 0 },
    ], options);

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class AwsEbstotalPage extends AwsItemPage {
  subsystem: string = 'ebs';
  withItemId = true;

  async getPage() {
    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });
    let title = 'EBS Total';

    const tabFactory = new TabFactory(ClassKey.CLOUD, HwTypeKey.AWS, this.subsystem, items.map(item => item.item_id));
    const options = { setAggregated: true };

    tabFactory.addTab('Data', [
      { metric: 'VolumeReadBytes', type: CHART_TYPE.area, stacked: true, order: -1 },
      { metric: 'VolumeWriteBytes', type: CHART_TYPE.area, stacked: true, order: 0 },
    ], options);

    tabFactory.addTab('IO', [
      { metric: 'VolumeReadOps', type: CHART_TYPE.area, stacked: true, order: -1 },
      { metric: 'VolumeWriteOps', type: CHART_TYPE.area, stacked: true, order: 0 },
    ], options);

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class AwsLambdatotalPage extends AwsItemPage {
  subsystem: string = 'lambda';
  withItemId = true;

  async getPage() {
    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });
    let title = 'Lambda Total';

    const tabFactory = new TabFactory(ClassKey.CLOUD, HwTypeKey.AWS, this.subsystem, items.map(item => item.item_id));
    const options = { setAggregated: true };

    tabFactory.addTab('Invocations', { metric: 'Invocations', type: CHART_TYPE.line, stacked: false, order: 0 }, options);
    tabFactory.addTab('Errors', { metric: 'Errors', type: CHART_TYPE.line, stacked: false, order: 0 }, options);
    tabFactory.addTab('Throttles', { metric: 'Throttles', type: CHART_TYPE.line, stacked: false, order: 0 }, options);
    tabFactory.addTab('Duration', { metric: 'Duration', type: CHART_TYPE.line, stacked: false, order: 0 }, options);
    tabFactory.addTab('ConcurrentExecutions', { metric: 'ConcurrentExecutions', type: CHART_TYPE.line, stacked: false, order: 0 }, options);

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}
export class AwsRdstotalPage extends AwsItemPage {
  subsystem: string = 'rds';
  withItemId = true;

  async getPage() {
    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });
    let title = 'RDS Total';

    const tabFactory = new TabFactory(ClassKey.CLOUD, HwTypeKey.AWS, this.subsystem, items.map(item => item.item_id));
    const options = { setAggregated: true };

    tabFactory.addTab('CPU %', { metric: 'CPUUtilization', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary }, options);
    tabFactory.addTab('Burst Balance', { metric: 'BurstBalance', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary }, options);
    tabFactory.addTab('Database Connections', { metric: 'DatabaseConnections', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary }, options);
    tabFactory.addTab('Free memory', { metric: 'FreeableMemory', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary }, options);
    tabFactory.addTab('Free storage', { metric: 'FreeStorageSpace', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary }, options);

    tabFactory.addTab('Data', [
      { metric: 'ReadThroughput', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.data.throughput.read },
      { metric: 'WriteThroughput', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.data.throughput.write },
    ], options);
    tabFactory.addTab('IO', [
      { metric: 'ReadIOPS', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.iops.read },
      { metric: 'WriteIOPS', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.iops.write },
    ], options);
    tabFactory.addTab('LAN', [
      { metric: 'NetworkReceiveThroughput', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.network.throughput.read },
      { metric: 'NetworkTransmitThroughput', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.network.throughput.write },
    ], options);
    tabFactory.addTab('Latency', [
      { metric: 'ReadLatency', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
      { metric: 'WriteLatency', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
    ], options);

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class AwsApitotalPage extends AwsItemPage {
  subsystem: string = 'api';
  withItemId = true;

  async getPage() {
    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });
    let title = 'API Total';

    const tabFactory = new TabFactory(ClassKey.CLOUD, HwTypeKey.AWS, this.subsystem, items.map(item => item.item_id));
    const options = { setAggregated: true };

    tabFactory.addTab('API Request', { metric: 'Count', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary }, options);
    tabFactory.addTab('Latency', { metric: 'Latency', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary }, options);
    tabFactory.addTab('Integration Latency', { metric: 'IntegrationLatency', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary }, options);
    tabFactory.addTab('5XX Error', { metric: '5XXError', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary }, options);
    tabFactory.addTab('4XX Error', { metric: '4XXError', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary }, options);

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class AwsHeatmapPage extends AwsPage {
  title: string = 'Heatmap';

  async getPage() {
    let title = 'Heatmap';

    let tabs: Tab[] = [];

    tabs.push({
      title: 'EC2',
      content:
        Object.values(await new Heatmap('aws', 'ec2', true)
          .computedHeatmapBox(ClassKey.CLOUD, this.request))
      ,
    });

    let table = new Table()
      .addHeader({ value: 'Region' })
      .addHeader({ value: 'Elastic Compute Cloud' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true });

    let ec2s = await this.objectItemsRepository.find({
      where: {
        hw_type: 'aws',
        subsystem: 'ec2'
      },
      relations: {
        heatmaps: true,
        parents: true
      }
    });

    const parents = await this.objectItemsRepository.find({
      where: {
        hw_type: 'aws',
        subsystem: 'region'
      }
    });
    const parentsMap: { [itemId: string]: ObjectItem; } = {};
    for (const parent of parents) {
      parentsMap[parent.item_id] = parent;
    }
    for (const ec2 of ec2s) {
      for (const parent of ec2.parents) {
        if (parent.parent in parentsMap) {
          parent._parent = parentsMap[parent.parent];
        }
      }
    }

    // ACL filter
    ec2s = await ACLCheck.filterObjectItemsWithRequest(this.request, ec2s);

    for (const ec2 of ec2s) {
      const region = ec2.parents.find(parent => parent._parent.subsystem === 'region');
      const cpu = ec2.heatmaps.find(heatmap => heatmap.metric === 'CPUUtilization');
      table.addRow([
        { order: 0, value: region ? region._parent.label : 'undefined' },
        { order: 1, value: ec2.label, url: URL.generate('aws', 'ec2', ec2.item_id) },
        { order: 2, value: cpu ? cpu.value : null }
      ]);
    }

    table.sortByIndex(2);

    tabs.push({
      title: 'Table',
      content: [table.generateBox()],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class AwsTopPage extends AwsPage {
  title: string = 'EC2 TOP';

  async getPage() {
    const top = new Top();
    top.setSubsystem('aws', 'ec2');
    top.setParentSubsystem('region');
    top.setAcl(this.request);

    const tabs = await top.genTabs();
    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export class AwsConfigurationPage extends AwsPage {
  title: string = 'Configuration';

  async getPage() {
    let title = 'Configuration';

    let tabs: Tab[] = [];


    let ec2s = await this.objectItemsRepository.find({
      where: {
        hw_type: 'aws',
        subsystem: 'ec2'
      }
    });

    const configurationTableEC2 = new ConfigurationTable(ec2s.map(ec2 => ec2.item_id), ['ip_address', "State", 'PublicDnsName', 'InstanceType', 'VirtualizationType', 'VCpus', 'MemoryBytes', 'LaunchTime'], ['region']);
    configurationTableEC2.setItemLabel("Elastic Compute Cloud");
    configurationTableEC2.setAcl(this.request);

    tabs.push({
      title: 'EC2',
      content: [await configurationTableEC2.generate()],
    });

    tabs.push({
      title: 'EBS',
      lazyContent: createLazyContentURL('aws', 'configuration', 'ebs')
    });

    tabs.push({
      title: 'RDS',
      lazyContent: createLazyContentURL('aws', 'configuration', 'rds')
    });

    tabs.push({
      title: 'API',
      lazyContent: createLazyContentURL('aws', 'configuration', 'api')
    });

    tabs.push({
      title: 'LAMBDA',
      lazyContent: createLazyContentURL('aws', 'configuration', 'lambda')
    });



    this.page = new Page(title, tabs);
    return this.page;
  }

  getTab(tab: string): Promise<Tab> {
    const subsystemMap: { [subsystem: string]: { confKeys: string[], itemLabel: string; }; } = {
      'ebs': { confKeys: ['zone', 'Size', 'State', 'VolumeType'], itemLabel: "Elastic Block Store" },
      'rds': { confKeys: ['zone', 'instance_id', 'engine', 'class', 'storageType', 'storage', 'status'], itemLabel: "Relational Database Service" },
      'api': { confKeys: ['region', 'sourceKey', 'description'], itemLabel: "API Gateway" },
      'lambda': { confKeys: ['region', 'lambda_id', 'handler', 'runtime', 'memory'], itemLabel: "Lambda" },
    };
    if (tab in subsystemMap) {
      return new Promise(async (resolve) => {
        let items = await this.objectItemsRepository.find({
          where: {
            hw_type: 'aws',
            subsystem: tab
          }
        });
        const configurationTable = new ConfigurationTable(items.map(item => item.item_id), subsystemMap[tab].confKeys);
        configurationTable.setItemLabel(subsystemMap[tab].itemLabel);
        configurationTable.setAcl(this.request);
        resolve({
          title: tab.toUpperCase(),
          content: [await configurationTable.generate()],
        });
      });
    }
    return Promise.reject('Tab not found');
  }

}
