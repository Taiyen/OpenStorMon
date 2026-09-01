import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { LanDataPage } from '../Lan';
import { isFortigateGraphTrafficPort } from './FortigateSummarySupport';

export class FortigateDataPage extends LanDataPage {
  async getPage() {
    const page = await super.getPage();
    page.title = 'Uplink Data';
    for (const tab of page.tabs || []) {
      tab.title = tab.title?.replace('[%]', '%') || tab.title;
    }
    return page;
  }

  protected filterPhysicalPortsForTotals(_parent: ObjectItem | null, ports: ObjectItem[]): ObjectItem[] {
    return ports.filter((port) => isFortigateGraphTrafficPort(port));
  }
}
