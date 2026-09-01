import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { In } from 'typeorm';
import { MorpheusTotalsBase } from './MorpheusTotalsBase';
import {
  INSTANCE_CONFIG_PROPERTIES,
  ParentRef,
  vmCpuCoresGraph,
  vmCpuGraph,
  vmMemoryGraph,
  vmMemoryPercentGraph,
} from './graphDefs';

/**
 * Instance Totals page across all instances of a cloud.
 *
 * Morpheus instances are logical workload containers; they do NOT have their own time-series
 * metrics in the database. Instead, their stats are composed from child VMs (Morpheus terms them
 * "containers" or "servers"). This page therefore:
 *   - resolves VM children of each instance under the cloud
 *   - graphs the VM time series with `parent = Instance` so the legend groups VMs by their instance
 *
 * Tab layout:
 *   Memory (sub-tabs: Memory, Memory Used %)
 *   CPU % | Configuration
 */
export class MorpheusClustersInstancesTotalsPage extends MorpheusTotalsBase {
  protected get childSubsystem() { return 'instance'; }

  protected getTitlePrefix() { return 'Instance Totals'; }

  protected get configProperties() {
    return { label: 'Instance', properties: INSTANCE_CONFIG_PROPERTIES };
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    const cloudId = this.itemId.endsWith('_clusters')
      ? this.itemId.slice(0, -'_clusters'.length)
      : this.itemId;

    const instanceChildren = await this.objectItemsRepository.find({
      where: { hw_type: HwTypeKey.MORPHEUS, subsystem: 'instance', parents: { parent: cloudId } },
      relations: { parents: true },
    });
    const instanceIds = instanceChildren.map(c => c.item_id);
    if (instanceIds.length === 0) {
      return [];
    }

    // Resolve VMs parented to any of these instances. VM perf rows are where the metrics live.
    const vmChildren = await this.objectItemsRepository.find({
      where: { hw_type: HwTypeKey.MORPHEUS, subsystem: 'vm', parents: { parent: In(instanceIds) } },
      relations: { parents: true },
    });
    const vmIds = [...new Set(vmChildren.map(v => v.item_id))];

    const tabs: Tab<Box>[] = [];

    if (vmIds.length > 0) {
      const parent: ParentRef = { label: 'Instance', subsystem: 'instance' };
      tabs.push(
        // CPU split into % (relative) and Cores (absolute vCPU); stacked bands sum to total
        // vCPU consumed across all instances in the cloud.
        this.buildSubTabbedTab('CPU', [
          { title: 'CPU %', tabId: 'cpu-percent', def: vmCpuGraph(parent), itemIds: vmIds },
          { title: 'CPU Cores', tabId: 'cpu-cores', def: vmCpuCoresGraph(parent), itemIds: vmIds },
        ]),
        this.buildSubTabbedTab('Memory', [
          { title: 'Memory', tabId: 'memory', def: vmMemoryGraph(parent), itemIds: vmIds },
          { title: 'Memory Used %', tabId: 'memory-used-percent', def: vmMemoryPercentGraph(parent), itemIds: vmIds },
        ])

      );
    }

    const conf = this.configProperties;
    tabs.push(await this.buildConfigTab(conf.label, instanceIds, conf.properties));
    return tabs;
  }
}
