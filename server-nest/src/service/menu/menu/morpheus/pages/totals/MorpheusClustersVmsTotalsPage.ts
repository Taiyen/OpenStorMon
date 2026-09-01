import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MorpheusTotalsBase } from './MorpheusTotalsBase';
import {
  ParentRef,
  VM_CONFIG_PROPERTIES,
  vmCpuCoresGraph,
  vmCpuGraph,
  vmIoReadGraph,
  vmIoTotalGraph,
  vmIoWriteGraph,
  vmLanInGraph,
  vmLanOutGraph,
  vmLanTotalGraph,
  vmMemoryGraph,
  vmMemoryPercentGraph,
  vmStorageGraph,
  vmStoragePercentGraph,
} from './graphDefs';

/**
 * VM Totals page across all clusters of a cloud.
 *
 * One series per VM (legend `parent` column = Cluster so VM placement is obvious).
 *
 * Tab layout:
 *   CPU %
 *   Memory (sub-tabs: Memory, Memory Used %)
 *   Storage (Used, Used %) | LAN (Total, In, Out) | IO (Total, Read, Write) | Configuration
 */
export class MorpheusClustersVmsTotalsPage extends MorpheusTotalsBase {
  protected get childSubsystem() { return 'vm'; }

  protected getTitlePrefix() { return 'VM Totals'; }

  protected get configProperties() {
    return { label: 'VM', properties: VM_CONFIG_PROPERTIES };
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    const cloudId = this.itemId.endsWith('_clusters')
      ? this.itemId.slice(0, -'_clusters'.length)
      : this.itemId;

    const vmChildren = await this.objectItemsRepository.find({
      where: { hw_type: HwTypeKey.MORPHEUS, subsystem: 'vm', parents: { parent: cloudId } },
      relations: { parents: true },
    });
    const vmIds = vmChildren.map(c => c.item_id);
    if (vmIds.length === 0) {
      return [];
    }

    const vmParent: ParentRef = { label: 'Cluster', subsystem: 'cluster' };

    const tabs: Tab<Box>[] = [
      // CPU split into % (relative load) and Cores (absolute vCPU usage); see ClusterVms variant.
      this.buildSubTabbedTab('CPU', [
        { title: 'CPU %', tabId: 'cpu-percent', def: vmCpuGraph(vmParent), itemIds: vmIds },
        { title: 'CPU Cores', tabId: 'cpu-cores', def: vmCpuCoresGraph(vmParent), itemIds: vmIds },
      ]),
      this.buildSubTabbedTab('Memory', [
        { title: 'Memory', tabId: 'memory', def: vmMemoryGraph(vmParent, 'Memory'), itemIds: vmIds },
        { title: 'Memory Used %', tabId: 'memory-used-percent', def: vmMemoryPercentGraph(vmParent), itemIds: vmIds },
      ]),
      this.buildSubTabbedTab('Storage', [
        { title: 'Used', tabId: 'storage-used', def: vmStorageGraph(vmParent), itemIds: vmIds },
        { title: 'Used %', tabId: 'storage-used-percent', def: vmStoragePercentGraph(vmParent), itemIds: vmIds },
      ]),
      this.buildSubTabbedTab('LAN', [
        { title: 'Total', tabId: 'lan-total', def: vmLanTotalGraph(vmParent), itemIds: vmIds },
        { title: 'In', tabId: 'lan-in', def: vmLanInGraph(vmParent), itemIds: vmIds },
        { title: 'Out', tabId: 'lan-out', def: vmLanOutGraph(vmParent), itemIds: vmIds },
      ]),
      this.buildSubTabbedTab('IO', [
        { title: 'Total', tabId: 'io-total', def: vmIoTotalGraph(vmParent), itemIds: vmIds },
        { title: 'Read', tabId: 'io-read', def: vmIoReadGraph(vmParent), itemIds: vmIds },
        { title: 'Write', tabId: 'io-write', def: vmIoWriteGraph(vmParent), itemIds: vmIds },
      ]),
    ];

    const conf = this.configProperties;
    tabs.push(await this.buildConfigTab(conf.label, vmIds, conf.properties));
    return tabs;
  }
}
