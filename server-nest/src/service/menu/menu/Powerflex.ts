import { BOX_TYPE, CHART_TYPE } from '@xormon/common/constants/pageResponse.constants';
import { MenuLink } from '@xormon/common/menuResponse.dto';
import { ChartType, FourGraphBox, Metric, Page, Tab } from '@xormon/common/pageResponse.dto';
import { Color } from '@const/color.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { StorPage, StorSubsystemFolder } from './Stor';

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

    let tabs: Tab[] = [];
    if (this.itemId) {

      tabs.push({
        title: 'Total',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'read_io')
                .getGraph(CHART_TYPE.line, false, 1, Color.metric.iops.read),
              new PowerflexMetrics.Metric('system', 'write_io')
                .getGraph(CHART_TYPE.line, false, -1, Color.metric.iops.write)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });

      tabs.push({
        title: 'Read',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'read_io')
                .getGraph(CHART_TYPE.area, false, 0, Color.metric.primary)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });

      tabs.push({
        title: 'Write',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'write_io')
                .getGraph(CHART_TYPE.area, false, 0, Color.metric.primary)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });
    }

    this.page = new Page(title, tabs);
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

    let tabs: Tab[] = [];
    if (this.itemId) {

      tabs.push({
        title: 'Total',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'read')
                .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.throughput.read),
              new PowerflexMetrics.Metric('system', 'write')
                .getGraph(CHART_TYPE.line, false, -1, Color.metric.data.throughput.write)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });

      tabs.push({
        title: 'Read',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'read')
                .getGraph(CHART_TYPE.area, false, 0, Color.metric.primary)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });

      tabs.push({
        title: 'Write',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'write')
                .getGraph(CHART_TYPE.area, false, 0, Color.metric.primary)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });
    }

    this.page = new Page(title, tabs);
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

    let tabs: Tab[] = [];
    if (this.itemId) {

      tabs.push({
        title: 'Total',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'resp_t_r')
                .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.latency.read),
              new PowerflexMetrics.Metric('system', 'resp_t_w')
                .getGraph(CHART_TYPE.line, false, -1, Color.metric.data.latency.write)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });

      tabs.push({
        title: 'Read',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'resp_t_r')
                .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });

      tabs.push({
        title: 'Write',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'resp_t_w')
                .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });
    }

    this.page = new Page(title, tabs);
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

    let tabs: Tab[] = [];
    if (this.itemId) {

      tabs.push({
        title: 'Cache Read hit',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'r_cache_hit')
                .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });
    }

    this.page = new Page(title, tabs);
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

    let tabs: Tab[] = [];
    if (this.itemId) {


      tabs.push({
        title: 'Total',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'replication_in')
                .getGraph(CHART_TYPE.line, false, 0, Color.metric.read),
              new PowerflexMetrics.Metric('system', 'replication_out')
                .getGraph(CHART_TYPE.line, false, 1, Color.metric.write)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });


      tabs.push({
        title: 'RX',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'replication_in')
                .getGraph(CHART_TYPE.area, false, 0, Color.metric.primary)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });

      tabs.push({
        title: 'TX',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'replication_out')
                .getGraph(CHART_TYPE.area, false, 0, Color.metric.primary)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });

      tabs.push({
        title: 'Apply latency',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'replication_app_resp_t')
                .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });

      tabs.push({
        title: 'RX latency',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'replication_in_resp_t')
                .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });

      tabs.push({
        title: 'TX latency',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'replication_out_resp_t')
                .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });


      tabs.push({
        title: 'Journal capacity',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'replication_journal_used')
                .getGraph(CHART_TYPE.area, false, 1, Color.metric.primary),
              new PowerflexMetrics.Metric('system', 'replication_journal_total')
                .getGraph(CHART_TYPE.line, false, 1, Color.metric.total),
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });

    }

    this.page = new Page(title, tabs);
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

    let tabs: Tab[] = [];
    if (this.itemId) {

      tabs.push({
        title: 'LAN used',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'capacity_used')
                .getGraph(CHART_TYPE.area, false, 0, Color.metric.used)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });


      tabs.push({
        title: 'LAN capacity',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'capacity_used')
                .getGraph(CHART_TYPE.area, true, 0, Color.metric.used),
              new PowerflexMetrics.Metric('system', 'capacity_free')
                .getGraph(CHART_TYPE.area, true, 1, Color.metric.free)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });


      tabs.push({
        title: 'Net used %',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'capacity_used_percent')
                .getGraph(CHART_TYPE.line, false, 0, Color.metric.used)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });


      tabs.push({
        title: 'Raw used',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'raw_capacity_used')
                .getGraph(CHART_TYPE.area, false, 0, Color.metric.used)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });


      tabs.push({
        title: 'Raw capacity',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'raw_capacity_used')
                .getGraph(CHART_TYPE.area, true, 0, Color.metric.used),
              new PowerflexMetrics.Metric('system', 'raw_capacity_free')
                .getGraph(CHART_TYPE.area, true, 1, Color.metric.free)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });



    }

    this.page = new Page(title, tabs);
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

    let tabs: Tab[] = [];
    if (this.itemId) {

      tabs.push({
        title: 'Rebuild rate',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'rebuild_rate')
                .getGraph(CHART_TYPE.area, false, 0, Color.metric.primary)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });

      tabs.push({
        title: 'Rebuild pending',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'rebuild_pending')
                .getGraph(CHART_TYPE.area, false, 0, Color.metric.primary)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });

    }

    this.page = new Page(title, tabs);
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

    let tabs: Tab[] = [];
    if (this.itemId) {

      tabs.push({
        title: 'Rebalance rate',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'rebalance_rate')
                .getGraph(CHART_TYPE.area, false, 0, Color.metric.primary)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });


      tabs.push({
        title: 'Rebalance pending',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new PowerflexMetrics.Metric('system', 'rebalance_pending')
                .getGraph(CHART_TYPE.area, false, 0, Color.metric.primary)
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox
        ],
      });

    }

    this.page = new Page(title, tabs);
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

export class PowerflexMetrics {
  static Metric = class extends Metric {
    constructor(subsystem: string, metric: string) {
      super();
      this.metric = metric;
      const definition = MetricsWrapper.getMetric(ClassKey.STORAGE, HwTypeKey.POWERFLEX, subsystem, metric);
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
  };
}
