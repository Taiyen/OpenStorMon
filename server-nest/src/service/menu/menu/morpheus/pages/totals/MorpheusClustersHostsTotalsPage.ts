import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MorpheusTotalsBase } from './MorpheusTotalsBase';
import {
  HOST_CONFIG_PROPERTIES,
  ParentRef,
  hostCpuCoresGraph,
  hostCpuGraph,
  hostIoReadGraph,
  hostIoTotalGraph,
  hostIoWriteGraph,
  hostLanInGraph,
  hostLanOutGraph,
  hostLanTotalGraph,
  hostMemoryGraph,
  hostMemoryPercentGraph,
  hostStorageGraph,
  hostStoragePercentGraph,
} from './graphDefs';

/**
 * Host Totals page across all clusters of a cloud.
 * Rendered under the cloud "Clusters" folder (or directly under Cloud after the 2026-04 menu reorg).
 *
 * Tab layout mirrors the cluster-level Host Totals, but adds a `parent` column (= Cluster)
 * so the user can see under which cluster each host belongs.
 *   Memory (sub-tabs: Memory, Memory Used %)
 *   CPU % | Storage (Used, Used %) | LAN (Total, In, Out) | IO (Total, Read, Write) | Configuration
 *
 * LAN / IO: read-write and in-out are never stacked together on one graph.
 *
 * Storage: stacked capacity_used per host. Used % = storage_used_percent per host.
 */
export class MorpheusClustersHostsTotalsPage extends MorpheusTotalsBase {
  protected get childSubsystem() { return 'host'; }

  protected getTitlePrefix() { return 'Host Totals'; }

  protected get configProperties() {
    return { label: 'Host', properties: HOST_CONFIG_PROPERTIES };
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    const cloudId = this.itemId.endsWith('_clusters')
      ? this.itemId.slice(0, -'_clusters'.length)
      : this.itemId;

    const hostChildren = await this.objectItemsRepository.find({
      where: { hw_type: HwTypeKey.MORPHEUS, subsystem: 'host', parents: { parent: cloudId } },
      relations: { parents: true },
    });
    const hostIds = hostChildren.map(c => c.item_id);
    if (hostIds.length === 0) {
      return [];
    }

    const parent: ParentRef = { label: 'Cluster', subsystem: 'cluster' };

    const tabs: Tab<Box>[] = [
      // CPU split into % (relative load) and Cores (absolute load) -- the second view makes
      // hosts of different sizes comparable. Stacked bands sum to total cores in use.
      this.buildSubTabbedTab('CPU', [
        { title: 'CPU %', tabId: 'cpu-percent', def: hostCpuGraph(parent), itemIds: hostIds },
        { title: 'CPU Cores', tabId: 'cpu-cores', def: hostCpuCoresGraph(parent), itemIds: hostIds },
      ]),
      this.buildSubTabbedTab('Memory', [
        { title: 'Memory', tabId: 'memory', def: hostMemoryGraph(parent), itemIds: hostIds },
        { title: 'Memory Used %', tabId: 'memory-used-percent', def: hostMemoryPercentGraph(parent), itemIds: hostIds },
      ]),
      this.buildSubTabbedTab('Storage', [
        { title: 'Used', tabId: 'storage-used', def: hostStorageGraph(parent), itemIds: hostIds },
        { title: 'Used %', tabId: 'storage-used-percent', def: hostStoragePercentGraph(parent), itemIds: hostIds },
      ]),
      this.buildSubTabbedTab('LAN', [
        { title: 'Total', tabId: 'lan-total', def: hostLanTotalGraph(parent), itemIds: hostIds },
        { title: 'In', tabId: 'lan-in', def: hostLanInGraph(parent), itemIds: hostIds },
        { title: 'Out', tabId: 'lan-out', def: hostLanOutGraph(parent), itemIds: hostIds },
      ]),
      this.buildSubTabbedTab('IO', [
        { title: 'Total', tabId: 'io-total', def: hostIoTotalGraph(parent), itemIds: hostIds },
        { title: 'Read', tabId: 'io-read', def: hostIoReadGraph(parent), itemIds: hostIds },
        { title: 'Write', tabId: 'io-write', def: hostIoWriteGraph(parent), itemIds: hostIds },
      ]),
    ];

    const conf = this.configProperties;
    tabs.push(await this.buildConfigTab(conf.label, hostIds, conf.properties));
    return tabs;
  }
}
