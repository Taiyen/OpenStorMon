import { CHART_TYPE } from '@const/pageResponse.constants';
import { MenuLink } from '@dto/menuResponse.dto';
import { Page, Tab } from '@dto/pageResponse.dto';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants';
import { StorPage, StorSubsystemFolder } from './Stor';
import { Color } from '@const/color.constants';
import { TabFactory } from './TabFactory';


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

      const tabFactory = new TabFactory(ClassKey.STORAGE, HwTypeKey.RUBRIK, 'sla_domain', itemIds);
      tabFactory.addTab(
        'SLA',
        { metric: 'capacity_used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.primary },
        { setAggregated: true }
      );
      tabs.push(...tabFactory.getTabs());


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
