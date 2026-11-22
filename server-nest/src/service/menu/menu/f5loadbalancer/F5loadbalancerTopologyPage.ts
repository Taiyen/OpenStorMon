import { HwTypeKey } from '@const/hwTypeKey.constants';
import { BOX_TYPE } from '@const/pageResponse.constants';
import { Help, Page, Tab, TopologyRequestBox } from '@dto/pageResponse.dto';
import { License } from '@xormon/config/License';
import { LanSimplePage } from '../Lan';
import { Table } from '../Table';
import { Topology } from '../Topology';
import { URL } from '../URL';

/**
 * Per-device F5 BIG-IP topology page. Returns a TopologyRequestBox that the
 * frontend uses to fetch the actual TopologyBox via POST /v1/topology with
 * body {type: 'f5loadbalancer', item_id}. The dispatcher
 * Topology.f5loadbalancer() delegates to F5TopologyBuilder.buildForDevice(itemId).
 *
 * Reached from per-device menu Topology link (resolved here instead of the
 * generic LanTopologyPage because MenuHandler looks up the page class by the
 * dynamic name `F5loadbalancerTopologyPage`).
 */
export class F5loadbalancerTopologyPage extends LanSimplePage {
  title: string = 'Topology';

  async getPage() {
    const help: Help = {
      url: 'https://xormon.com/LAN-Topology.php',
      text: 'How it works?'
    };

    const isFree = !(await License.checkTechnology('lan'));
    if (isFree) {
      this.page = new Page('Topology', [{
        title: 'Topology',
        content: [Topology.getTopologyLicenseBox('LAN')],
        help: help
      }]);
      return this.page;
    }

    // Mirrors FortigateTopologyPage's shape: a "Table" tab listing every
    // (Virtual Server -> Pool -> Pool Member -> Node) chain in tabular form,
    // plus a "Topology" tab rendering the same data as a graph (fetched
    // lazily by the FE when the user opens the tab).
    const tabs: Tab[] = [];

    tabs.push({
      title: 'Topology',
      content: [{
        type: BOX_TYPE.TopologyRequestBox,
        help: help,
        topologies: [{
          label: 'F5 BIG-IP',
          type: HwTypeKey.F5LOADBALANCER,
          hw_type: HwTypeKey.F5LOADBALANCER,
          item_id: this.itemId ? this.itemId : undefined,
        }],
      } as TopologyRequestBox],
    });

    if (this.itemId) {
      const { F5TopologyBuilder } = await import('../topology/builders/F5TopologyBuilder');
      const rows = await F5TopologyBuilder.buildConnectionRowsForDevice(this.itemId);

      const table = new Table()
        .addHeader({ value: 'Virtual Server' })
        .addHeader({ value: 'Pool' })
        .addHeader({ value: 'Pool Member' })
        .addHeader({ value: 'Node' })
        .addHeader({ value: 'Status' });

      const statusLabel = (s?: string): string => {
        if (!s) return '--';
        if (s === 'ok') return 'UP';
        if (s === 'error') return 'DOWN';
        if (s === 'warning') return 'WARN';
        return s.toUpperCase();
      };

      for (const r of rows) {
        const vsUrl = URL.generate(HwTypeKey.F5LOADBALANCER, 'virtualserver', r.virtualServerItemId) || undefined;
        const poolUrl = r.poolItemId ? URL.generate(HwTypeKey.F5LOADBALANCER, 'pool', r.poolItemId) || undefined : undefined;
        const memberUrl = r.poolMemberItemId ? URL.generate(HwTypeKey.F5LOADBALANCER, 'poolmember', r.poolMemberItemId) || undefined : undefined;
        const nodeUrl = r.nodeItemId ? URL.generate(HwTypeKey.F5LOADBALANCER, 'node', r.nodeItemId) || undefined : undefined;

        table.addRow([
          { order: 0, value: r.virtualServerLabel, url: vsUrl },
          { order: 1, value: r.poolLabel || '--', url: poolUrl },
          { order: 2, value: r.poolMemberLabel || '--', url: memberUrl },
          { order: 3, value: r.nodeLabel || '--', url: nodeUrl },
          { order: 4, value: statusLabel(r.edgeStatus) },
        ]);
      }

      table.sortByIndex(0);
      tabs.push({
        title: 'Table',
        content: [table.generateBox()],
        help: help,
      });
    }

    this.page = new Page('F5 BIG-IP Topology', tabs);
    return this.page;
  }
}
