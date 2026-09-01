import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { Page, Tab } from '@xormon/common/pageResponse.dto';
import { MPDefault, TabFactory } from '../TabFactory';
import { LanSimplePage } from '../Lan';

export class FirewallciscoSystemPage extends LanSimplePage {
  async getPage() {
    const cpuItems = await this.objectItemsRepository.find({
      where: {
        subsystem: 'cpu',
        hw_type: HwTypeKey.FIREWALLCISCO,
        parents: { parent: this.itemId },
      },
    });
    const cpuIds = cpuItems.map(d => d.item_id);
    const tabFactory = new TabFactory(ClassKey.LAN, HwTypeKey.FIREWALLCISCO, 'cpu', cpuIds);

    const tabs: Tab[] = [];
    if (cpuIds.length) {
      tabs.push(
        tabFactory.createTab('CPU', { metric: 'cpu_usage', default: MPDefault.LINE }, undefined, { label: 'Firewall', subsystem: 'device' }, true, 'firewallcisco-cpu-usage'),
      );
    }

    const memItems = await this.objectItemsRepository.find({
      where: {
        subsystem: 'memory',
        parents: { parent: this.itemId },
      },
    });
    const memIds = memItems.map(d => d.item_id);
    if (memIds.length) {
      tabFactory.setItems(memIds);
      tabFactory.setSubsystem('memory');
      tabs.push(
        tabFactory.createTab('Memory', { metric: 'memory_used_percent', default: MPDefault.LINE }, undefined, { label: 'Firewall', subsystem: 'device' }, true, 'firewallcisco-memory-used-percent'),
      );
    }

    this.page = new Page('System', tabs);
    return this.page;
  }
}
