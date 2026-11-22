import { MenuLink } from '@dto/menuResponse.dto';
import { Page } from '@dto/pageResponse.dto';
import { Color } from '@const/color.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants';
import { StorPage, StorSubsystemFolder } from './Stor';
import { MPDefault, TabFactory } from './TabFactory';

export class PowerflexSystemioPage extends StorPage {
  title: string = 'System IO';
  itemId: string;

  constructor(itemId: string) {
    //console.log(itemId);
    super('powerflex');
    this.itemId = itemId;
  }

  async getPage() {
    let title = 'System IO';

    const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.POWERFLEX, 'system', [this.itemId]);
    if (this.itemId) {

      tabFactory.addTab('Total', [
        { metric: 'read_io', color: Color.metric.iops.read, order: 1, default: MPDefault.LINE },
        { metric: 'write_io', color: Color.metric.iops.write, order: -1, default: MPDefault.LINE },
      ]);

      tabFactory.addTab('Read', [
        { metric: 'read_io', color: Color.metric.primary, default: MPDefault.AREA },
      ]);

      tabFactory.addTab('Write', [
        { metric: 'write_io', color: Color.metric.primary, default: MPDefault.AREA },
      ]);
    }

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class PowerflexSystemdataPage extends StorPage {
  title: string = 'System Data';
  itemId: string;

  constructor(itemId: string) {
    //console.log(itemId);
    super('powerflex');
    this.itemId = itemId;
  }

  async getPage() {
    let title = 'System Data';

    const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.POWERFLEX, 'system', [this.itemId]);
    if (this.itemId) {

      tabFactory.addTab('Total', [
        { metric: 'read', color: Color.metric.data.throughput.read, order: 1, default: MPDefault.LINE },
        { metric: 'write', color: Color.metric.data.throughput.write, order: -1, default: MPDefault.LINE },
      ]);

      tabFactory.addTab('Read', [
        { metric: 'read', color: Color.metric.primary, default: MPDefault.AREA },
      ]);

      tabFactory.addTab('Write', [
        { metric: 'write', color: Color.metric.primary, default: MPDefault.AREA },
      ]);
    }

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class PowerflexSystemlatencyPage extends StorPage {
  title: string = 'System Latency';
  itemId: string;

  constructor(itemId: string) {
    //console.log(itemId);
    super('powerflex');
    this.itemId = itemId;
  }

  async getPage() {
    let title = 'System Latency';

    const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.POWERFLEX, 'system', [this.itemId]);
    if (this.itemId) {

      tabFactory.addTab('Total', [
        { metric: 'resp_t_r', color: Color.metric.data.latency.read, order: 1, default: MPDefault.LINE },
        { metric: 'resp_t_w', color: Color.metric.data.latency.write, order: -1, default: MPDefault.LINE },
      ]);

      tabFactory.addTab('Read', [
        { metric: 'resp_t_r', color: Color.metric.primary, default: MPDefault.LINE },
      ]);

      tabFactory.addTab('Write', [
        { metric: 'resp_t_w', color: Color.metric.primary, default: MPDefault.LINE },
      ]);
    }

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class PowerflexSystemcachePage extends StorPage {
  title: string = 'System Cache';
  itemId: string;

  constructor(itemId: string) {
    //console.log(itemId);
    super('powerflex');
    this.itemId = itemId;
  }

  async getPage() {
    let title = 'System Cache';

    const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.POWERFLEX, 'system', [this.itemId]);
    if (this.itemId) {

      tabFactory.addTab('Cache Read hit', [
        { metric: 'r_cache_hit', color: Color.metric.primary, default: MPDefault.LINE },
      ]);
    }

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class PowerflexSystemreplicationPage extends StorPage {
  title: string = 'System Replication';
  itemId: string;

  constructor(itemId: string) {
    //console.log(itemId);
    super('powerflex');
    this.itemId = itemId;
  }

  async getPage() {
    let title = 'System Replication';

    const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.POWERFLEX, 'system', [this.itemId]);
    if (this.itemId) {

      tabFactory.addTab('Total', [
        { metric: 'replication_in', color: Color.metric.read, default: MPDefault.LINE },
        { metric: 'replication_out', color: Color.metric.write, order: 1, default: MPDefault.LINE },
      ]);

      tabFactory.addTab('RX', [
        { metric: 'replication_in', color: Color.metric.primary, default: MPDefault.AREA },
      ]);

      tabFactory.addTab('TX', [
        { metric: 'replication_out', color: Color.metric.primary, default: MPDefault.AREA },
      ]);

      tabFactory.addTab('Apply latency', [
        { metric: 'replication_app_resp_t', color: Color.metric.primary, default: MPDefault.LINE },
      ]);

      tabFactory.addTab('RX latency', [
        { metric: 'replication_in_resp_t', color: Color.metric.primary, default: MPDefault.LINE },
      ]);

      tabFactory.addTab('TX latency', [
        { metric: 'replication_out_resp_t', color: Color.metric.primary, default: MPDefault.LINE },
      ]);

      tabFactory.addTab('Journal capacity', [
        { metric: 'replication_journal_used', color: Color.metric.primary, order: 1, default: MPDefault.AREA },
        { metric: 'replication_journal_total', color: Color.metric.total, order: 1, default: MPDefault.LINE },
      ]);

    }

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}


export class PowerflexSystemcapacityPage extends StorPage {
  title: string = 'System Capacity';
  itemId: string;

  constructor(itemId: string) {
    //console.log(itemId);
    super('powerflex');
    this.itemId = itemId;
  }

  async getPage() {
    let title = 'System Capacity';

    const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.POWERFLEX, 'system', [this.itemId]);
    if (this.itemId) {

      tabFactory.addTab('LAN used', [
        { metric: 'capacity_used', color: Color.metric.used, default: MPDefault.AREA },
      ]);

      tabFactory.addTab('LAN capacity', [
        { metric: 'capacity_used', color: Color.metric.used, order: 0, stacked: true, default: MPDefault.AREA },
        { metric: 'capacity_free', color: Color.metric.free, order: 1, stacked: true, default: MPDefault.AREA },
      ]);

      tabFactory.addTab('Net used %', [
        { metric: 'capacity_used_percent', color: Color.metric.used, default: MPDefault.LINE },
      ]);

      tabFactory.addTab('Raw used', [
        { metric: 'raw_capacity_used', color: Color.metric.used, default: MPDefault.AREA },
      ]);

      tabFactory.addTab('Raw capacity', [
        { metric: 'raw_capacity_used', color: Color.metric.used, order: 0, stacked: true, default: MPDefault.AREA },
        { metric: 'raw_capacity_free', color: Color.metric.free, order: 1, stacked: true, default: MPDefault.AREA },
      ]);

    }

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}




export class PowerflexSystemrebuildPage extends StorPage {
  title: string = 'System Rebuild';
  itemId: string;

  constructor(itemId: string) {
    //console.log(itemId);
    super('powerflex');
    this.itemId = itemId;
  }

  async getPage() {
    let title = 'System Rebuild';

    const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.POWERFLEX, 'system', [this.itemId]);
    if (this.itemId) {

      tabFactory.addTab('Rebuild rate', [
        { metric: 'rebuild_rate', color: Color.metric.primary, default: MPDefault.AREA },
      ]);

      tabFactory.addTab('Rebuild pending', [
        { metric: 'rebuild_pending', color: Color.metric.primary, default: MPDefault.AREA },
      ]);

    }

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class PowerflexSystemrebalancePage extends StorPage {
  title: string = 'System Rebalance';
  itemId: string;

  constructor(itemId: string) {
    //console.log(itemId);
    super('powerflex');
    this.itemId = itemId;
  }

  async getPage() {
    let title = 'System Rebalance';

    const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.POWERFLEX, 'system', [this.itemId]);
    if (this.itemId) {

      tabFactory.addTab('Rebalance rate', [
        { metric: 'rebalance_rate', color: Color.metric.primary, default: MPDefault.AREA },
      ]);

      tabFactory.addTab('Rebalance pending', [
        { metric: 'rebalance_pending', color: Color.metric.primary, default: MPDefault.AREA },
      ]);

    }

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}




export class PowerflexSystemFolder extends StorSubsystemFolder {
  constructor(itemId: string) {
    super('powerflex', 'system', itemId);
  }

  // pages: items
  async getChildren() {
    let menuItems = [];

    menuItems.push(
      new MenuLink(
        'IO',
        this.hwType + '/' + this.subsystem + '-io?item_id=' + this.itemId,
        'io'
      )
    );

    menuItems.push(
      new MenuLink(
        'Data',
        this.hwType + '/' + this.subsystem + '-data?item_id=' + this.itemId,
        'data'
      )
    );


    menuItems.push(
      new MenuLink(
        'Latency',
        this.hwType + '/' + this.subsystem + '-latency?item_id=' + this.itemId,
        'Latency'
      )
    );


    menuItems.push(
      new MenuLink(
        'Cache',
        this.hwType + '/' + this.subsystem + '-cache?item_id=' + this.itemId,
        'cache'
      )
    );


    menuItems.push(
      new MenuLink(
        'Replication',
        this.hwType + '/' + this.subsystem + '-replication?item_id=' + this.itemId,
        'replication'
      )
    );


    menuItems.push(
      new MenuLink(
        'Capacity',
        this.hwType + '/' + this.subsystem + '-capacity?item_id=' + this.itemId,
        'capacity'
      )
    );


    menuItems.push(
      new MenuLink(
        'Rebalance',
        this.hwType + '/' + this.subsystem + '-rebalance?item_id=' + this.itemId,
        'rebalance'
      )
    );


    menuItems.push(
      new MenuLink(
        'Rebuild',
        this.hwType + '/' + this.subsystem + '-rebuild?item_id=' + this.itemId,
        'rebuild'
      )
    );

    return menuItems;
  }
}
