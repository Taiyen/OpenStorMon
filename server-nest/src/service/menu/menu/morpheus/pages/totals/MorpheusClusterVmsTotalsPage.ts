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
 * VM Totals page for a single cluster.
 * Aggregates stats across all VMs on hosts of the cluster.
 *
 * Tab layout:
 *   Memory (sub-tabs: Memory, Memory Used %)
 *   CPU % | Storage (Used, Used %) | LAN (Total, In, Out) | IO (Total, Read, Write) | Configuration
 *
 * Storage and IOPS are populated from per-VM container/server stats (see VmProcessor):
 *   - capacity_used / capacity_total: container.maxStorage / usedStorage (disk allocated vs used)
 *   - read_iops / write_iops: per-VM disk IO rates
 *
 * Legend `parent` column = Host (VM -> Host is the physical placement).
 */
export class MorpheusClusterVmsTotalsPage extends MorpheusTotalsBase {
  protected get childSubsystem() { return 'vm'; }

  protected getTitlePrefix() { return 'VM Totals'; }

  protected get configProperties() {
    return { label: 'VM', properties: VM_CONFIG_PROPERTIES };
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    const vmChildren = await this.objectItemsRepository.find({
      where: { hw_type: HwTypeKey.MORPHEUS, subsystem: 'vm', parents: { parent: this.itemId } },
      relations: { parents: true },
    });
    const vmIds = vmChildren.map(c => c.item_id);
    if (vmIds.length === 0) {
      return [];
    }

    const parent: ParentRef = { label: 'Host', subsystem: 'host' };

    const tabs: Tab<Box>[] = [
      // CPU split into % (relative load) and Cores (absolute vCPU usage). Stacked bands sum
      // to total vCPU consumed in the cluster -- comparable across tenants/clusters.
      this.buildSubTabbedTab('CPU', [
        { title: 'CPU %', tabId: 'cpu-percent', def: vmCpuGraph(parent), itemIds: vmIds },
        { title: 'CPU Cores', tabId: 'cpu-cores', def: vmCpuCoresGraph(parent), itemIds: vmIds },
      ]),
      this.buildSubTabbedTab('Memory', [
        { title: 'Memory', tabId: 'memory', def: vmMemoryGraph(parent), itemIds: vmIds },
        { title: 'Memory Used %', tabId: 'memory-used-percent', def: vmMemoryPercentGraph(parent), itemIds: vmIds },
      ]),
      this.buildSubTabbedTab('Storage', [
        { title: 'Used', tabId: 'storage-used', def: vmStorageGraph(parent), itemIds: vmIds },
        { title: 'Used %', tabId: 'storage-used-percent', def: vmStoragePercentGraph(parent), itemIds: vmIds },
      ]),
      this.buildSubTabbedTab('LAN', [
        { title: 'Total', tabId: 'lan-total', def: vmLanTotalGraph(parent), itemIds: vmIds },
        { title: 'In', tabId: 'lan-in', def: vmLanInGraph(parent), itemIds: vmIds },
        { title: 'Out', tabId: 'lan-out', def: vmLanOutGraph(parent), itemIds: vmIds },
      ]),
      this.buildSubTabbedTab('IO', [
        { title: 'Total', tabId: 'io-total', def: vmIoTotalGraph(parent), itemIds: vmIds },
        { title: 'Read', tabId: 'io-read', def: vmIoReadGraph(parent), itemIds: vmIds },
        { title: 'Write', tabId: 'io-write', def: vmIoWriteGraph(parent), itemIds: vmIds },
      ]),
    ];

    const conf = this.configProperties;
    tabs.push(await this.buildConfigTab(conf.label, vmIds, conf.properties));
    return tabs;
  }
}
