import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Color } from '@const/color.constants';
import { MorpheusTotalsBase, GraphTabDef, MORPHEUS_CLUSTER_CPU_HELP } from './MorpheusTotalsBase';
import { ConfigurationTable } from '../../../ConfigurationTable';
import {
  CLUSTER_CONFIG_PROPERTIES,
  clusterVmInventoryGraph,
  hostIoReadGraph,
  hostIoTotalGraph,
  hostIoWriteGraph,
  hostLanInGraph,
  hostLanOutGraph,
  hostLanTotalGraph,
  hostStorageGraph,
  hostStoragePercentGraph,
} from './graphDefs';

/**
 * Cluster Totals page for a single cluster (HVM/KVM cluster from Morpheus).
 *
 * Data sources:
 *   - CPU %, Memory              : cluster-level workerStats (/api/clusters/:id -> workerStats)
 *   - Storage, Network, IOPS     : aggregated over cluster hosts (host subsystem). Cluster-level
 *                                  workerStats does not expose network/IOPS and its usedStorage/
 *                                  maxStorage reflect only the hypervisor root FS, not the real
 *                                  cluster storage (Morpheus itself shows several different storage
 *                                  numbers in its GUI depending on widget). Summing host capacity
 *                                  (server.usedStorage / server.maxStorage) matches the "Storage
 *                                  Capacity" figure shown in the top cluster summary.
 *
 * Tab layout:
 *   CPU %       single graph: CPU Mean (mean-of-hosts) + CPU Hot Spot Host (max-of-hosts).
 *               workerStats.cpuUsage (per-host SUM, can exceed 100 and is not a clean utilisation
 *               value) is deliberately NOT persisted anymore - cpu_usage_percent now carries the mean.
 *   Hosts       removed from UI -- host inventory is mostly static; see menu tree / Host Totals.
 *   VMs         vm_count + running_vm_count (gap = stopped VMs). More dynamic than host count.
 *   Memory      sub-tabs: 'Used' (absolute overlay), 'Reserved' (stacked capacity breakdown),
 *               'Used %' (cluster utilisation).
 *               Used: non-stacked overlay Used area + Reserved + Host Reserved + Total line.
 *                     usedMemory is a SUBSET of reservedMemory, never stack those.
 *               Reserved: stacked area Used + Reserved Unused + Host Reserved + Free (uncommitted).
 *                         Sum equals memory_total (line ceiling). Mirrors Host Memory Reserved tab.
 *               Used %: memory_used_percent - matches Morpheus Cluster Capacity widget "MEMORY X%".
 *   Space used  sub-tabs: Used (stacked per-host capacity_used), Used % (storage_used_percent
 *               per host). Host subsystem aggregation matches Morpheus cluster storage capacity.
 *   LAN         sub-tabs Total (sum in/out lines), In, Out -- per-host stacked areas
 *   IO          sub-tabs Total (sum read/write lines), Read, Write -- per-host stacked areas
 *   Configuration
 */
export class MorpheusClusterTotalsPage extends MorpheusTotalsBase {
  protected get childSubsystem() { return 'cluster'; }

  protected getTitlePrefix() { return 'Cluster Totals'; }

  protected get configProperties() {
    return { label: 'Cluster', properties: CLUSTER_CONFIG_PROPERTIES };
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    const clusterIds = [this.itemId];

    const hostChildren = await this.objectItemsRepository.find({
      where: { hw_type: HwTypeKey.MORPHEUS, subsystem: 'host', parents: { parent: this.itemId } },
      relations: { parents: true },
    });
    const hostIds = hostChildren.map(c => c.item_id);

    // Cluster-subsystem CPU/Memory graphs are unique to this page (shape differs from host/VM
    // variants in graphDefs) so they stay inline.
    const cpuPercent: GraphTabDef = {
      title: 'CPU %',
      subsystem: 'cluster',
      label: 'Cluster',
      metrics: [
        { metric: 'cpu_usage_percent', type: 'line', stacked: false, order: 0, color: Color.morpheus.metrics.cluster.cpu.used },
        { metric: 'cpu_usage_peak_percent', type: 'line', stacked: false, order: 1, color: Color.morpheus.metrics.cluster.cpu.peak },
      ],
    };
    // Absolute CPU view: cores currently used + total cores as ceiling. Both rendered as
    // lines (CPU is a usage signal, not a capacity composition -- the area treatment
    // belongs to Memory / Storage stacks where the bands genuinely partition a whole).
    const cpuCores: GraphTabDef = {
      title: 'CPU Cores',
      subsystem: 'cluster',
      label: 'Cluster',
      metrics: [
        { metric: 'cpu_cores_used', type: 'line', stacked: false, order: 0, color: Color.morpheus.metrics.cluster.cpu.used },
        { metric: 'cpu_cores', type: 'line', stacked: false, order: 1, color: Color.morpheus.metrics.cluster.cpu.total },
      ],
    };
    // const memoryUsed: GraphTabDef = {
    //   title: 'Used',
    //   subsystem: 'cluster',
    //   label: 'Cluster',
    //   metrics: [
    //     { metric: 'memory_used', type: 'area', stacked: false, order: 0, color: Color.palette.red },
    //     { metric: 'reserved_memory', type: 'line', stacked: false, order: 1, color: Color.palette.orange },
    //     { metric: 'host_reserved_memory', type: 'line', stacked: false, order: 2, color: Color.palette.purple },
    //     { metric: 'memory_total', type: 'line', stacked: false, order: 3, color: Color.metric.total },
    //   ],
    // };
    // Reserved: stacked capacity breakdown. Sum of areas equals memory_total (line ceiling).
    // Mirrors MorpheusHostDetailPage Memory Reserved subtab so cluster and host views line up.
    const memoryReserved: GraphTabDef = {
      title: 'Totals',
      subsystem: 'cluster',
      label: 'Cluster',
      metrics: [
        { metric: 'memory_used', type: 'area', stacked: true, order: 0, color: Color.morpheus.metrics.host.memory.used },
        { metric: 'reserved_memory_unused', type: 'area', stacked: true, order: 1, color: Color.morpheus.metrics.host.memory.reservedFree },
        { metric: 'host_reserved_memory', type: 'area', stacked: true, order: 2, color: Color.morpheus.metrics.host.memory.reserved },
        { metric: 'memory_free_uncommitted', type: 'area', stacked: true, order: 3, color: Color.morpheus.metrics.host.memory.uncommittedFree },
        { metric: 'memory_total', type: 'line', stacked: false, order: 4, color: Color.morpheus.metrics.host.memory.total },
      ],
    };
    const memoryPercent: GraphTabDef = {
      title: 'Used %',
      subsystem: 'cluster',
      label: 'Cluster',
      metrics: [
        { metric: 'memory_used_percent', type: 'line', stacked: false, order: 0, color: Color.metric.primary },
        { metric: 'memory_committed_percent', type: 'line', stacked: false, order: 1, color: Color.metric.memory.available },
      ],
    };
    const vms = clusterVmInventoryGraph();

    const tabs: Tab<Box>[] = [
      this.buildSubTabbedTab('CPU', [
        { title: 'CPU %', tabId: 'cpu-percent', def: cpuPercent, itemIds: clusterIds, help: MORPHEUS_CLUSTER_CPU_HELP },
        { title: 'CPU Cores', tabId: 'cpu-cores', def: cpuCores, itemIds: clusterIds },
      ]),
      this.buildSubTabbedTab('Memory', [
        //{ title: 'Used', tabId: 'memory-used', def: memoryUsed, itemIds: clusterIds },
        { title: 'Totals', tabId: 'memory-reserved', def: memoryReserved, itemIds: clusterIds },
        { title: 'Used %', tabId: 'memory-used-percent', def: memoryPercent, itemIds: clusterIds },
      ]),
      this.buildGraphTab(vms, clusterIds),
    ];
    if (hostIds.length > 0) {
      tabs.push(this.buildSubTabbedTab('Space used', [
        { title: 'Used', tabId: 'space-used', def: hostStorageGraph(), itemIds: hostIds },
        { title: 'Used %', tabId: 'space-used-percent', def: hostStoragePercentGraph(), itemIds: hostIds },
      ]));
      tabs.push(this.buildSubTabbedTab('LAN', [
        { title: 'Total', tabId: 'lan-total', def: hostLanTotalGraph(), itemIds: hostIds },
        { title: 'In', tabId: 'lan-in', def: hostLanInGraph(), itemIds: hostIds },
        { title: 'Out', tabId: 'lan-out', def: hostLanOutGraph(), itemIds: hostIds },
      ]));
      tabs.push(this.buildSubTabbedTab('IO', [
        { title: 'Total', tabId: 'io-total', def: hostIoTotalGraph(), itemIds: hostIds },
        { title: 'Read', tabId: 'io-read', def: hostIoReadGraph(), itemIds: hostIds },
        { title: 'Write', tabId: 'io-write', def: hostIoWriteGraph(), itemIds: hostIds },
      ]));
    }

    const conf = this.configProperties;
    const confTable = new ConfigurationTable(clusterIds, conf.properties);
    confTable.setItemLabel(conf.label);
    confTable.setAcl(this.request);
    confTable.disableItemUrl();
    confTable.setFilterEmpty();

    const header = new TextBox();
    header.text = 'Cluster';
    header.styleClass = 'h2';
    tabs.push({
      title: 'Configuration',
      content: [header, await confTable.generate()],
    });

    return tabs;
  }
}
