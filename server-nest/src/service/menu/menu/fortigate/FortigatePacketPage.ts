import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { LanPacketPage } from '../Lan';
import { isFortigateGraphTrafficPort } from './FortigateSummarySupport';

export class FortigatePacketPage extends LanPacketPage {
  async getPage() {
    const page = await super.getPage();
    page.title = 'Uplink Packet';
    return page;
  }

  protected filterPhysicalPortsForTotals(_parent: ObjectItem | null, ports: ObjectItem[]): ObjectItem[] {
    return ports.filter((port) => isFortigateGraphTrafficPort(port));
  }
}
