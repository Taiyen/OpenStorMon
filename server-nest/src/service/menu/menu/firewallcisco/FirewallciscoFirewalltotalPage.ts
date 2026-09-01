import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { Page, Tab } from '@xormon/common/pageResponse.dto';
import { MPDefault, TabFactory } from '../TabFactory';
import { LanSimplePage } from '../Lan';

export class FirewallciscoFirewalltotalPage extends LanSimplePage {
  async getPage() {
    const firewallItems = await this.objectItemsRepository.find({
      where: {
        subsystem: 'firewall',
        parents: { parent: this.itemId },
      },
    });
    const ids = firewallItems.map(d => d.item_id);
    const tabFactory = new TabFactory(ClassKey.LAN, HwTypeKey.FIREWALLCISCO, 'firewall', ids);

    const tabs: Tab[] = [];
    tabs.push(
      tabFactory.createTab('Active Connections', { metric: 'active_connections', default: MPDefault.LINE }, undefined, undefined, true, 'fw-active-connections'),
      tabFactory.createTab('Connection Rate',    { metric: 'connection_rate',    default: MPDefault.LINE }, undefined, undefined, true, 'fw-connection-rate'),
      tabFactory.createTab('Max Connections',    { metric: 'max_connections',    default: MPDefault.LINE }, undefined, undefined, true, 'fw-max-connections'),
      tabFactory.createTab('NAT Translations',   { metric: 'nat_translations',   default: MPDefault.LINE }, undefined, undefined, true, 'fw-nat-translations'),
      tabFactory.createTab('Packets Dropped',    { metric: 'packets_dropped',    default: MPDefault.LINE }, undefined, undefined, true, 'fw-packets-dropped'),
      tabFactory.createTab('Firewall Drops',     { metric: 'firewall_drops',     default: MPDefault.LINE }, undefined, undefined, true, 'fw-firewall-drops'),
    );

    this.page = new Page('Firewall Engine', tabs);
    return this.page;
  }
}
