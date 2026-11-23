import { BOX_TYPE } from '@xormon/common/constants/pageResponse.constants';
import { Page, PortHealthStatusBox, Tab } from '@xormon/common/pageResponse.dto';
import { LanHealthstatusPage, LanSimplePage } from '../Lan';
import { HealthStatus } from '../HealthStatus';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';

/**
 * Per-device Health Status page for Juniper: Device (via
 * HealthStatus.getStatusByIds, this item's own status row) plus Interfaces
 * Port Channel and VLAN (via the generic HealthStatus.getStatusByParametersParent), plus the
 * admin/operational-status port grid reused from the generic
 * LanHealthstatusPage — categorized tabs + reused port grid, without
 * inventing a new per-item data pipeline. No separate Route Engine
 * tab: that data is folded into the device item itself (see FetchTask.ts
 * collectRouteEngineInformation).
 */
export class JuniperHealthstatusPage extends LanSimplePage {
  async getPage() {
    const tabs: Tab[] = [];

    const healthStatusService = new HealthStatus().setAcl(this.request).useLinkToItem(true);

    const deviceStatus = await healthStatusService.getStatusByIds([this.itemId], 'Device');
    tabs.push({ title: 'Device', content: [deviceStatus] });

    const interfaceStatus = await healthStatusService.getStatusByParametersParent(
      'physical', 'lan', 'Interface', 'juniper', this.itemId,
    );
    tabs.push({ title: 'Interfaces', content: [interfaceStatus] });

    // Port Channel / VLAN tabs only when the device has such items (not every
    // device has ae* bundles or VLANs).
    const hasChildren = async (subsystem: string) => (await ACLCheck.filterObjectItemsWithRequest(
      this.request,
      await this.objectItemsRepository.find({ where: { subsystem, parents: { parent: this.itemId } } }),
    )).length > 0;

    if (await hasChildren('portchannel')) {
      const portchannelStatus = await healthStatusService.getStatusByParametersParent(
        'portchannel', 'lan', 'Port Channel', 'juniper', this.itemId,
      );
      tabs.push({ title: 'Port Channel', content: [portchannelStatus] });
    }

    if (await hasChildren('vlan')) {
      const vlanStatus = await healthStatusService.getStatusByParametersParent(
        'vlan', 'lan', 'VLAN', 'juniper', this.itemId,
      );
      tabs.push({ title: 'VLAN', content: [vlanStatus] });
    }

    const lanPage = await new LanHealthstatusPage(this.itemId, this.request, this.group_id).getPage();
    for (const tab of lanPage.tabs) {
      if (tab.title !== 'Details') continue;
      const portBox = tab.content.find(c => c.type === BOX_TYPE.PortHealthStatusBox) as PortHealthStatusBox | undefined;
      if (portBox?.hwTypes?.length) {
        tabs.push({ title: 'Port Status', content: [portBox] });
      }
    }

    this.page = new Page('Health Status', tabs);
    return this.page;
  }
}