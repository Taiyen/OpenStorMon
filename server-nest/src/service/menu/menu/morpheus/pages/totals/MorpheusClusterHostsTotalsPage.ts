import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MorpheusTotalsBase } from './MorpheusTotalsBase';
import {
  HOST_CONFIG_PROPERTIES,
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
 * Host Totals page for a single cluster.
 * Aggregates stats across all hosts belonging to the cluster.
 *
 * Tab layout:
 *   Memory (sub-tabs: Memory, Memory Used %)
 *   CPU % | Storage (Used, Used %) | LAN (Total, In, Out) | IO (Total, Read, Write) | Configuration
 *
 * LAN / IO: read-write and in-out are never stacked together. Total = SUM as two lines;
 * direction sub-tabs = stacked area per host.
 *
 * Storage: stacked capacity_used per host (bytes). Used % sub-tab shows storage_used_percent
 * (server.usedStorage / server.maxStorage) -- readable when absolute used is dwarfed by total.
 *
 * No `parent` column is set: the cluster is the page scope, it would be constant in the legend.
 */
export class MorpheusClusterHostsTotalsPage extends MorpheusTotalsBase {
  protected get childSubsystem() { return 'host'; }

  protected getTitlePrefix() { return 'Host Totals'; }

  protected get configProperties() {
    return { label: 'Host', properties: HOST_CONFIG_PROPERTIES };
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    const hostChildren = await this.objectItemsRepository.find({
      where: { hw_type: HwTypeKey.MORPHEUS, subsystem: 'host', parents: { parent: this.itemId } },
      relations: { parents: true },
    });
    const hostIds = hostChildren.map(c => c.item_id);
    if (hostIds.length === 0) {
      return [];
    }

    const tabs: Tab<Box>[] = [
      // CPU split into % (relative load) and Cores (absolute load); see ClustersHosts variant.
      this.buildSubTabbedTab('CPU', [
        { title: 'CPU %', tabId: 'cpu-percent', def: hostCpuGraph(), itemIds: hostIds },
        { title: 'CPU Cores', tabId: 'cpu-cores', def: hostCpuCoresGraph(), itemIds: hostIds },
      ]),
      this.buildSubTabbedTab('Memory', [
        { title: 'Memory', tabId: 'memory', def: hostMemoryGraph(), itemIds: hostIds },
        { title: 'Memory Used %', tabId: 'memory-used-percent', def: hostMemoryPercentGraph(), itemIds: hostIds },
      ]),
      this.buildSubTabbedTab('Storage', [
        { title: 'Used', tabId: 'storage-used', def: hostStorageGraph(), itemIds: hostIds },
        { title: 'Used %', tabId: 'storage-used-percent', def: hostStoragePercentGraph(), itemIds: hostIds },
      ]),
      this.buildSubTabbedTab('LAN', [
        { title: 'Total', tabId: 'lan-total', def: hostLanTotalGraph(), itemIds: hostIds },
        { title: 'In', tabId: 'lan-in', def: hostLanInGraph(), itemIds: hostIds },
        { title: 'Out', tabId: 'lan-out', def: hostLanOutGraph(), itemIds: hostIds },
      ]),
      this.buildSubTabbedTab('IO', [
        { title: 'Total', tabId: 'io-total', def: hostIoTotalGraph(), itemIds: hostIds },
        { title: 'Read', tabId: 'io-read', def: hostIoReadGraph(), itemIds: hostIds },
        { title: 'Write', tabId: 'io-write', def: hostIoWriteGraph(), itemIds: hostIds },
      ]),
    ];

    const conf = this.configProperties;
    tabs.push(await this.buildConfigTab(conf.label, hostIds, conf.properties));
    return tabs;
  }
}
