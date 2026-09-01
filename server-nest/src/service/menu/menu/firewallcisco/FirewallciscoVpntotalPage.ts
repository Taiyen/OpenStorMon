import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { Page, Tab } from '@xormon/common/pageResponse.dto';
import { MPDefault, TabFactory } from '../TabFactory';
import { LanSimplePage } from '../Lan';

export class FirewallciscoVpntotalPage extends LanSimplePage {
  async getPage() {
    const vpnItems = await this.objectItemsRepository.find({
      where: {
        subsystem: 'vpn',
        parents: { parent: this.itemId },
      },
    });
    const ids = vpnItems.map(d => d.item_id);
    const tabFactory = new TabFactory(ClassKey.LAN, HwTypeKey.FIREWALLCISCO, 'vpn', ids);

    const tabs: Tab[] = [];
    tabs.push(
      tabFactory.createTab('IPsec Tunnels', { metric: 'ipsec_tunnels',  default: MPDefault.LINE },         undefined, undefined, true, 'vpn-ipsec-tunnels'),
      tabFactory.createTab('VPN Sessions',  { metric: 'vpn_sessions',   default: MPDefault.LINE },         undefined, undefined, true, 'vpn-sessions'),
      tabFactory.createTab('IPsec RX',      { metric: 'ipsec_rx_bits',  default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'vpn-ipsec-rx-bits'),
      tabFactory.createTab('IPsec TX',      { metric: 'ipsec_tx_bits',  default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'vpn-ipsec-tx-bits'),
    );

    this.page = new Page('VPN', tabs);
    return this.page;
  }
}
