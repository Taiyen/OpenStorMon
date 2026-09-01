import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { MorpheusPage } from '../../base/MorpheusPage';
import { HealthStatus } from '../../../HealthStatus';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';

export class MorpheusDeviceHealthStatusPage extends MorpheusPage {
  protected async renderContent(): Promise<Tab<Box>[]> {
    const hs = new HealthStatus().setAcl(this.request).useLinkToItem(true);
    const globalStatus = await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId]);
    const table = HealthStatus.getGlobalStatusTable('all', globalStatus);
    const clusterHs = await hs.getStatusByParametersWithParents(
      // Item column is labelled "HS Cluster" to mirror the top-level Morpheus Health Status page
      // and to keep the column name unambiguous when item is moved next to the Status indicator.
      'cluster', 'virtualization', 'HS - Cluster', HwTypeKey.MORPHEUS,
      ['cloud'],
      this.itemId,
    );
    const hostHs = await hs.getStatusByParametersWithParents(
      'host', 'virtualization', 'Host', HwTypeKey.MORPHEUS,
      ['cloud', 'cluster'],
      this.itemId,
    );
    const vmHs = await hs.getStatusByParametersWithParents(
      'vm', 'virtualization', 'Virtual Machine', HwTypeKey.MORPHEUS,
      ['cloud', 'cluster'],
      this.itemId,
    );
    return [
      { title: 'Summary', content: [table] },
      { title: 'Cluster', content: [clusterHs] },
      { title: 'Host', content: [hostHs] },
      { title: 'Virtual Machine', content: [vmHs] },
    ];
  }

  protected async getPageTitle(): Promise<string> {
    return 'Health Status';
  }
}
