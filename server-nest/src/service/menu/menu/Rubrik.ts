import { BOX_TYPE, CHART_TYPE } from '@xormon/common/constants/pageResponse.constants';
import { MenuLink } from '@xormon/common/menuResponse.dto';
import { ChartType, FourGraphBox, Metric, Page, Tab } from '@xormon/common/pageResponse.dto';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { StorPage, StorSubsystemFolder } from './Stor';
import { Color } from '@const/color.constants';


export class RubrikPoolcapacityPage extends StorPage {
  title: string = 'Pool Capacity';
  itemId: string;

  constructor(itemId: string) {
    //console.log(itemId);
    super('rubrik');
    this.itemId = itemId;
  }

  async getPage() {
    let title = 'Pool Capacity';

    let tabs: Tab[] = [];
    if (this.itemId) {

      const itemIds = (await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: this.itemId.toString()
          },
          hw_type: 'rubrik',
          subsystem: 'sla_domain'
        }
      })).map(item => item.item_id)

      tabs.push({
        title: 'SLA',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new RubrikMetrics.Metric('sla_domain', 'capacity_used')
                .getGraph(CHART_TYPE.area, true, 0, Color.metric.primary),
            ],
            uuids: itemIds,
            aggregated: true,
          } as FourGraphBox
        ],
      });


    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class RubrikPoolFolder extends StorSubsystemFolder {
  constructor(itemId: string) {
    super('rubrik', 'pool', itemId);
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
        'Block size',
        this.hwType + '/' + this.subsystem + '-block-size?item_id=' + this.itemId,
        'block-size'
      )
    );


    menuItems.push(
      new MenuLink(
        'Archive',
        this.hwType + '/' + this.subsystem + '-archive?item_id=' + this.itemId,
        'archive'
      )
    );


    menuItems.push(
      new MenuLink(
        'Ingest',
        this.hwType + '/' + this.subsystem + '-ingest?item_id=' + this.itemId,
        'ingest'
      )
    );

    return menuItems;
  }
}

export class RubrikMetrics {
  static Metric = class extends Metric {
    constructor(subsystem: string, metric: string) {
      super();
      this.metric = metric;
      const definition = MetricsWrapper.getMetric(ClassKey.STORAGE, HwTypeKey.RUBRIK, subsystem, metric);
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
