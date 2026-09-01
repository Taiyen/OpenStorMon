import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE } from '@xormon/common/constants/pageResponse.constants';
import { SHORTCUT, UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { MenuItem, MenuLink } from '@xormon/common/menuResponse.dto';
import { ChartType, FourGraphBox, Metric, Page, Tab } from '@xormon/common/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { Color } from '@const/color.constants';
import { Heatmap } from './Heatmap';

// menu folders
export class RandomFolder {
  hwType: string = 'random';
  children?: Array<MenuItem>;

  objectItemsRepository = getDataSource().getRepository(ObjectItem);
  itemRelationsRepository = getDataSource().getRepository(ItemRelation);
}

export class RandomRootFolder extends RandomFolder {
  async getChildren() {
    let menuItems = [];

    let subsystem_cluster = 'data';

    menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
    menuItems.push(new MenuLink('Totals 100 line', this.hwType + '/totals100', 'data'));
    menuItems.push(new MenuLink('Totals 100 stacked', this.hwType + '/totals100stacked', 'data'));
    menuItems.push(new MenuLink('Totals 100 sum', this.hwType + '/totals100sum', 'data'));
    menuItems.push(new MenuLink('Totals 1000 line', this.hwType + '/totals1000', 'data'));
    menuItems.push(new MenuLink('Totals 1000 stacked', this.hwType + '/totals1000stacked', 'data'));
    menuItems.push(new MenuLink('Totals 1000 sum', this.hwType + '/totals1000sum', 'data'));
    menuItems.push(new MenuLink('Totals 5000 line', this.hwType + '/totals5000', 'data'));
    menuItems.push(new MenuLink('Totals 5000 stacked', this.hwType + '/totals5000stacked', 'data'));
    menuItems.push(new MenuLink('Totals 5000 sum', this.hwType + '/totals5000sum', 'data'));
    menuItems.push(new MenuLink('Totals all line', this.hwType + '/totals', 'data'));
    menuItems.push(new MenuLink('Totals all stacked', this.hwType + '/totalsstacked', 'data'));
    menuItems.push(new MenuLink('Totals all sum', this.hwType + '/totalssum', 'data'));

    let items = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: subsystem_cluster,
    });
    for (let item of items) {
      let path = this.hwType + '/data?item_id=' + item.item_id;
      menuItems.push(new MenuLink(item.label, path, 'data', item.item_id));
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class RandomPage {
  hwType: string = 'random';
  page: Page;

  objectItemsRepository = getDataSource().getRepository(ObjectItem);
  itemRelationsRepository = getDataSource().getRepository(ItemRelation);

  async getPath() {
    let root = new RandomRootFolder();
    let menuItems = await root.getChildren();
    return menuItems;
  }
}

export class RandomHeatmapPage extends RandomPage {
  title: string = 'Heatmap';

  async getPage() {
    let title = 'Heatmap';

    let tabs: Tab[] = [];
    tabs.push({
      title: 'VM',
      content: [
        await new Heatmap('random', 'data')
          .addMetric({
            label: 'CPU',
            metric: 'cpu',
          })
          .heatmapBox(),
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class RandomTotalsPage extends RandomPage {
  title: string = 'Totals';

  async getPage() {
    let item = await this.objectItemsRepository.find({
      where: {
        hw_type: 'random',
        subsystem: 'data',
      },
    });
    const items = item.map((obj) => {
      return obj.item_id;
    });

    let tabs: Tab[] = [];
    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [new RandomMetrics.CpuLineAggrMetric()],
          uuids: items,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }

  async getPath() {
    let menuItems = await super.getPath();
    return menuItems;
  }
}

export class RandomTotalsstackedPage extends RandomPage {
  title: string = 'Totals';

  async getPage() {
    let item = await this.objectItemsRepository.find({
      where: {
        hw_type: 'random',
        subsystem: 'data',
      },
    });
    const items = item.map((obj) => {
      return obj.item_id;
    });

    let tabs: Tab[] = [];
    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [new RandomMetrics.CpuStackedAggrMetric()],
          uuids: items,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }

  async getPath() {
    let menuItems = await super.getPath();
    return menuItems;
  }
}

export class RandomTotalssumPage extends RandomPage {
  title: string = 'Totals';

  async getPage() {
    let item = await this.objectItemsRepository.find({
      where: {
        hw_type: 'random',
        subsystem: 'data',
      },
    });
    const items = item.map((obj) => {
      return obj.item_id;
    });

    let tabs: Tab[] = [];
    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [new RandomMetrics.CpuSumAggrMetric()],
          uuids: items,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }

  async getPath() {
    let menuItems = await super.getPath();
    return menuItems;
  }
}

export class RandomTotals100Page extends RandomPage {
  title: string = 'Totals';

  async getPage() {
    let item = await this.objectItemsRepository.find({
      where: {
        hw_type: 'random',
        subsystem: 'data',
      },
      take: 100,
    });
    const items = item.map((obj) => {
      return obj.item_id;
    });

    let tabs: Tab[] = [];
    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [new RandomMetrics.CpuLineAggrMetric()],
          uuids: items,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }

  async getPath() {
    let menuItems = await super.getPath();
    return menuItems;
  }
}

export class RandomTotals100stackedPage extends RandomPage {
  title: string = 'Totals';

  async getPage() {
    let item = await this.objectItemsRepository.find({
      where: {
        hw_type: 'random',
        subsystem: 'data',
      },
      take: 100,
    });
    const items = item.map((obj) => {
      return obj.item_id;
    });

    let tabs: Tab[] = [];
    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [new RandomMetrics.CpuStackedAggrMetric()],
          uuids: items,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }

  async getPath() {
    let menuItems = await super.getPath();
    return menuItems;
  }
}

export class RandomTotals100sumPage extends RandomPage {
  title: string = 'Totals';

  async getPage() {
    let item = await this.objectItemsRepository.find({
      where: {
        hw_type: 'random',
        subsystem: 'data',
      },
      take: 100,
    });
    const items = item.map((obj) => {
      return obj.item_id;
    });

    let tabs: Tab[] = [];
    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [new RandomMetrics.CpuSumAggrMetric()],
          uuids: items,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }

  async getPath() {
    let menuItems = await super.getPath();
    return menuItems;
  }
}

export class RandomTotals1000Page extends RandomPage {
  title: string = 'Totals';

  async getPage() {
    let item = await this.objectItemsRepository.find({
      where: {
        hw_type: 'random',
        subsystem: 'data',
      },
      take: 1000,
    });
    const items = item.map((obj) => {
      return obj.item_id;
    });

    let tabs: Tab[] = [];
    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [new RandomMetrics.CpuLineAggrMetric()],
          uuids: items,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }

  async getPath() {
    let menuItems = await super.getPath();
    return menuItems;
  }
}

export class RandomTotals1000stackedPage extends RandomPage {
  title: string = 'Totals';

  async getPage() {
    let item = await this.objectItemsRepository.find({
      where: {
        hw_type: 'random',
        subsystem: 'data',
      },
      take: 1000,
    });
    const items = item.map((obj) => {
      return obj.item_id;
    });

    let tabs: Tab[] = [];
    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [new RandomMetrics.CpuStackedAggrMetric()],
          uuids: items,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }

  async getPath() {
    let menuItems = await super.getPath();
    return menuItems;
  }
}

export class RandomTotals1000sumPage extends RandomPage {
  title: string = 'Totals';

  async getPage() {
    let item = await this.objectItemsRepository.find({
      where: {
        hw_type: 'random',
        subsystem: 'data',
      },
      take: 1000,
    });
    const items = item.map((obj) => {
      return obj.item_id;
    });

    let tabs: Tab[] = [];
    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [new RandomMetrics.CpuSumAggrMetric()],
          uuids: items,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }

  async getPath() {
    let menuItems = await super.getPath();
    return menuItems;
  }
}

export class RandomTotals5000Page extends RandomPage {
  title: string = 'Totals';

  async getPage() {
    let item = await this.objectItemsRepository.find({
      where: {
        hw_type: 'random',
        subsystem: 'data',
      },
      take: 5000,
    });
    const items = item.map((obj) => {
      return obj.item_id;
    });

    let tabs: Tab[] = [];
    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [new RandomMetrics.CpuLineAggrMetric()],
          uuids: items,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }

  async getPath() {
    let menuItems = await super.getPath();
    return menuItems;
  }
}

export class RandomTotals5000stackedPage extends RandomPage {
  title: string = 'Totals';

  async getPage() {
    let item = await this.objectItemsRepository.find({
      where: {
        hw_type: 'random',
        subsystem: 'data',
      },
      take: 5000,
    });
    const items = item.map((obj) => {
      return obj.item_id;
    });

    let tabs: Tab[] = [];
    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [new RandomMetrics.CpuStackedAggrMetric()],
          uuids: items,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }

  async getPath() {
    let menuItems = await super.getPath();
    return menuItems;
  }
}

export class RandomTotals5000sumPage extends RandomPage {
  title: string = 'Totals';

  async getPage() {
    let item = await this.objectItemsRepository.find({
      where: {
        hw_type: 'random',
        subsystem: 'data',
      },
      take: 5000,
    });
    const items = item.map((obj) => {
      return obj.item_id;
    });

    let tabs: Tab[] = [];
    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [new RandomMetrics.CpuSumAggrMetric()],
          uuids: items,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }

  async getPath() {
    let menuItems = await super.getPath();
    return menuItems;
  }
}

export abstract class RandomSingleItemPage extends RandomPage {
  subsystem: string;
  itemId: string;

  constructor(itemId: string) {
    super();
    this.itemId = itemId;
  }

  async getPath() {
    let menuItems = await super.getPath();
    return menuItems;
  }
}

export class RandomDataPage extends RandomSingleItemPage {
  subsystem: string = 'data';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Data ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [];
    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [new RandomMetrics.CpuLineMetric()],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }

  async getPath() {
    let menuItems = await super.getPath();
    return menuItems;
  }
}

export class RandomMetrics {
  static Metric = class extends Metric {
    subsystem: string = 'data';
    unit = UNIT.percent;
    shortcut = SHORTCUT[UNIT.percent];
    label = 'CPU%';
  };

  static FakeMetric = class extends Metric {
    subsystem: string = 'data';
    unit = UNIT.cpu;
    shortcut = SHORTCUT[UNIT.cpu];
    label = 'CPU';
  };

  static CpuLineMetric = class extends RandomMetrics.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu';
    order: number = 0;
    color: string = Color.metric.primary;
  };

  static CpuLineAggrMetric = class extends RandomMetrics.Metric {
    aggregate = METRIC_AGGREGATE.items;
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu';
    order: number = 0;
  };

  static CpuStackedAggrMetric = class extends RandomMetrics.FakeMetric {
    aggregate = METRIC_AGGREGATE.items;
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'cpu';
    order: number = 0;
  };

  static CpuSumAggrMetric = class extends RandomMetrics.FakeMetric {
    aggregate = METRIC_AGGREGATE.sum;
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'cpu';
    order: number = 0;
  };
}
