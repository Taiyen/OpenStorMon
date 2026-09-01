import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { MorpheusPage } from '../../base/MorpheusPage';
import { HealthStatus, ParentColumnSpec } from '../../../HealthStatus';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';

const MANAGER: ParentColumnSpec = { subsystem: 'device', label: 'Manager' };

export class MorpheusHealthStatusPage extends MorpheusPage {
  withItemId = false;

  protected async renderContent(): Promise<Tab<Box>[]> {
    const hs = new HealthStatus().setAcl(this.request).useLinkToItem(true);
    const deviceHs = await hs.getStatusByParameters(
      'device',
      'virtualization',
      'Appliance',
      HwTypeKey.MORPHEUS
    );
    const clusterHs = await hs.getStatusByParametersWithParents(
      'cluster',
      'virtualization',
      // Use "HS Cluster" for the item column name on the Cluster tab so it is visually
      // distinguishable from the (absent here) cluster parent column used on Host/VM tabs,
      // and to make it clear this column lists the cluster whose health status is shown.
      'HS - Cluster',
      HwTypeKey.MORPHEUS,
      [MANAGER, 'cloud'],
    );
    const hostHs = await hs.getStatusByParametersWithParents(
      'host',
      'virtualization',
      'Host',
      HwTypeKey.MORPHEUS,
      [MANAGER, 'cloud', 'cluster'],
    );
    const vmHs = await hs.getStatusByParametersWithParents(
      'vm',
      'virtualization',
      'Virtual Machine',
      HwTypeKey.MORPHEUS,
      [MANAGER, 'cloud', 'cluster'],
    );
    return [
      { title: 'Appliance', content: [deviceHs] },
      { title: 'Cluster', content: [clusterHs] },
      { title: 'Host', content: [hostHs] },
      { title: 'Virtual Machine', content: [vmHs] },
    ];
  }

  protected async getPageTitle(): Promise<string> {
    return 'Morpheus Health Status';
  }
}
