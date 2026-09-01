import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { METRIC_AGGREGATE } from '@xormon/common/constants/pageResponse.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Color } from '@const/color.constants';
import { metricTypes } from '@xormon/service/metrics/Definitions';
import { MorpheusTotalsBase, GraphTabDef, MORPHEUS_CLUSTER_CPU_HELP } from './MorpheusTotalsBase';
import { ConfigurationTableWrapper } from '../../../ConfigurationTable';
import { PerformanceTable } from '../../../PerformanceTable';
import {
  CLUSTER_CONFIG_PROPERTIES,
  clusterRunningVmCountGraph,
  clusterVmCountGraph,
} from './graphDefs';

/**
 * Aggregated graphs across all clusters inside a cloud (cloud -> Clusters folder -> Cluster Totals).
 *
 * Focus is purely on cluster-level aggregates. Host / VM / Storage / Instance aggregates live on
 * dedicated sibling pages (MorpheusClustersHosts/Vms/Storage/InstancesTotalsPage).
 *
 * CPU % semantics:
 *   Morpheus workerStats exposes three native CPU fields, of which ClusterProcessor persists two:
 *     cpu_usage_percent      = mean across hosts (0-100%) - primary cluster utilisation (from cpuUsageAvg)
 *     cpu_usage_peak_percent = most loaded host in the cluster (0-100%) - hot-spot indicator
 *   The legacy per-host SUM (workerStats.cpuUsage, can exceed 100%) is no longer written; the former
 *   cpu_usage_avg_percent column is frozen for historical reads only.
 *
 * Tab layout:
 *   CPU (sub-tabs: Avg Per Cluster, CPU Hot Spot Per Cluster, Cores Per Cluster)
 *     Avg Per Cluster    - cpu_usage_percent, one curve per cluster (items aggregation)
 *     CPU Hot Spot       - cpu_usage_peak_percent, one curve per cluster (items aggregation)
 *   VMs (sub-tabs: Per Cluster, Running)
 *            Per Cluster  - stacked vm_count per cluster (items) -- inventory changes over time.
 *            Running      - stacked running_vm_count per cluster; gap vs Per Cluster = stopped VMs.
 *   Memory (sub-tabs: Totals, Percent, Per Cluster)
 *            Totals      - stacked area summed across clusters (memory_used + reserved_memory_unused +
 *                          host_reserved_memory + memory_free_uncommitted) with memory_total sum as
 *                          ceiling line. Underneath: per-cluster snapshot table with the same columns.
 *                          Reserved Unused = committed but not actively used (rightsizing signal);
 *                          Free Uncommitted = Total - Committed (capacity available for new VMs).
 *            Percent     - memory_used_percent + memory_committed_percent, avg across clusters (SLA
 *                          view). Underneath: per-cluster snapshot table. CAVEAT: arithmetic mean of
 *                          per-cluster percents ignores cluster sizes; capacity-weighted ratio-of-sums
 *                          is the correct SLA metric but requires a precomputed cloud entity or a
 *                          generic backend METRIC_AGGREGATE.wavg - tracked as follow-up work. See
 *                          inline comment at memoryPercent definition for details.
 *            Per Cluster - same two percent metrics, one curve per cluster (items aggregation).
 *                          Rendered only when more than one cluster exists; collapses otherwise.
 *   Storage (sub-tabs: Used, Used %)
 *             Used    - stacked capacity_used per cluster (items). No capacity_total ceiling:
 *                       total is a live sum of bound datastore sizes and moves with inventory,
 *                       which obscures the used trend on a shared byte axis.
 *             Used %  - capacity_used_percent per cluster (items). Derived from deduplicated
 *                       cluster datastore aggregation (ClusterProcessor.buildDatastoresByCluster).
 *             For a per-datastore breakdown use the sibling Storage Totals page.
 *   LAN (sub-tabs: Environment, Per Cluster) - cluster-level transmitted/received, computed
 *             in ClusterProcessor as SUM across cluster hosts (rate metrics sum cleanly).
 *             Mirror-line rendering (received below X-axis, transmitted above) matches the
 *             host/VM Summary convention - Read and Write are independent flows, not stack
 *             components.
 *             Environment  = sum across all clusters (cloud-wide throughput).
 *             Per Cluster  = one curve per cluster per direction (items aggregation).
 *   IO  (sub-tabs: Environment, Per Cluster) - same treatment for read_iops / write_iops
 *             (tab named IO to match Morpheus UI and Summary overview).
 *   Configuration
 */
export class MorpheusClustersTotalsPage extends MorpheusTotalsBase {
  protected get childSubsystem() { return 'cluster'; }

  protected getTitlePrefix() { return 'Cluster Totals'; }

  protected get configProperties() {
    return { label: 'Cluster', properties: CLUSTER_CONFIG_PROPERTIES };
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    const clusterChildren = await this.findChildItems();
    const clusterIds = clusterChildren.map(c => c.item_id);
    if (clusterIds.length === 0) {
      return [];
    }
    const cloudId = this.itemId.endsWith('_clusters')
      ? this.itemId.slice(0, -'_clusters'.length)
      : this.itemId;

    // Cluster-subsystem CPU/Memory/Storage graphs are unique to this page (per-cluster items and custom
    // environment-wide overview) so they stay inline.
    const cpuAvgPerCluster: GraphTabDef = {
      title: 'Avg Per Cluster',
      subsystem: 'cluster',
      label: 'Cluster',
      metrics: [
        { metric: 'cpu_usage_percent', type: 'line', stacked: false, order: 0, color: Color.morpheus.metrics.cluster.cpu.used, aggregate: METRIC_AGGREGATE.items },
      ],
    };
    const cpuHotSpotPerCluster: GraphTabDef = {
      title: 'CPU Hot Spot Per Cluster',
      subsystem: 'cluster',
      label: 'Cluster',
      metrics: [
        { metric: 'cpu_usage_peak_percent', type: 'line', stacked: false, order: 0, color: Color.morpheus.metrics.cluster.cpu.used, aggregate: METRIC_AGGREGATE.items },
      ],
    };
    // CPU Cores per cluster: one non-stacked line per cluster (items aggregation). Lines
    // because CPU is a per-item usage signal, not a capacity composition -- stacking would
    // obscure smaller clusters behind larger ones. cpu_cores ceiling (sum of capacity across
    // all clusters) is overlaid so headroom is visible at a glance.
    const cpuCoresPerCluster: GraphTabDef = {
      title: 'Cores Per Cluster',
      subsystem: 'cluster',
      label: 'Cluster',
      metrics: [
        { metric: 'cpu_cores_used', type: 'line', stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
        { metric: 'cpu_cores', type: 'line', stacked: false, order: 1, color: Color.metric.total, aggregate: METRIC_AGGREGATE.sum },
      ],
    };
    // Memory Totals: stacked area summed across clusters (cloud-wide breakdown). Layers follow the
    // cluster-level convention so users moving between cluster and cloud don't relearn colors.
    //   memory_used            (red)      actually consumed physical memory
    //   reserved_memory_unused (orange)   committed to VMs but not active (rightsizing signal)
    //   host_reserved_memory   (blue) hypervisor/OS overhead
    //   memory_free_uncommitted(green)    headroom for new VM provisioning
    // Ceiling line memory_total = physical capacity sum.
    const memoryTotals: GraphTabDef = {
      title: 'Totals',
      subsystem: 'cluster',
      label: 'Cloud',
      metrics: [
        { metric: 'memory_used', type: 'area', stacked: true, order: 0, color: Color.morpheus.metrics.host.memory.used, aggregate: METRIC_AGGREGATE.sum },
        { metric: 'reserved_memory_unused', type: 'area', stacked: true, order: 1, color: Color.morpheus.metrics.host.memory.reservedFree, aggregate: METRIC_AGGREGATE.sum },
        { metric: 'host_reserved_memory', type: 'area', stacked: true, order: 2, color: Color.morpheus.metrics.host.memory.reserved, aggregate: METRIC_AGGREGATE.sum },
        { metric: 'memory_free_uncommitted', type: 'area', stacked: true, order: 3, color: Color.morpheus.metrics.host.memory.uncommittedFree, aggregate: METRIC_AGGREGATE.sum },
        { metric: 'memory_total', type: 'line', stacked: false, order: 4, color: Color.morpheus.metrics.host.memory.total, aggregate: METRIC_AGGREGATE.sum },
      ],
    };
    // Memory Percent: cloud-wide SLA view. Two lines using METRIC_AGGREGATE.avg = arithmetic mean
    // of per-cluster percents.
    //
    // CAVEAT: arithmetic mean of ratios ignores cluster sizes. A small dev cluster at 80% has the
    // same weight as a large prod cluster at 10%, so the curve can suggest cloud panic while the
    // actual cloud capacity is fine (and vice versa). The mathematically correct SLA metric is
    // "ratio of sums": cloud_used_percent = Sum(memory_used) / Sum(memory_total) * 100. That needs
    // either backend METRIC_AGGREGATE.wavg with a generic weight metric (today's handler is
    // hard-coded for storage resp_t*) or a precomputed morpheusCloud entity populated by a new
    // CloudProcessor. Pragmatic avg is kept here as a visible approximation until the precompute
    // path lands - see CPU Environment Overview above for the same pattern.
    const memoryPercent: GraphTabDef = {
      title: 'Percent',
      subsystem: 'cluster',
      label: 'Cloud',
      metrics: [
        { metric: 'memory_used_percent', type: 'line', stacked: false, order: 0, color: Color.metric.primary, aggregate: METRIC_AGGREGATE.avg },
        { metric: 'memory_committed_percent', type: 'line', stacked: false, order: 1, color: Color.metric.secondary, aggregate: METRIC_AGGREGATE.avg },
      ],
    };
    // Memory Per Cluster: side-by-side comparison of per-cluster percents (items aggregation).
    // Only rendered when > 1 cluster; otherwise collapses to the same single curves already shown
    // on the cluster-level Memory > Percent subtab.
    const memoryPerCluster: GraphTabDef = {
      title: 'Per Cluster',
      subsystem: 'cluster',
      label: 'Cluster',
      metrics: [
        { metric: 'memory_used_percent', type: 'line', stacked: false, order: 0, color: Color.metric.primary, aggregate: METRIC_AGGREGATE.items },
        { metric: 'memory_committed_percent', type: 'line', stacked: false, order: 1, color: Color.metric.secondary, aggregate: METRIC_AGGREGATE.items },
      ],
    };
    // VM inventory: stacked per cluster (same convention as Storage Used). Host count is static
    // in most environments; VM count reflects provision / power-state changes over time.
    const vmsSubTabs: Array<{ title: string; tabId: string; def: GraphTabDef; itemIds: string[] }> = [
      { title: 'Per Cluster', tabId: 'vms-per-cluster', def: clusterVmCountGraph(), itemIds: clusterIds },
      { title: 'Running', tabId: 'vms-running', def: clusterRunningVmCountGraph(), itemIds: clusterIds },
    ];
    const storageUsed: GraphTabDef = {
      title: 'Used',
      subsystem: 'cluster',
      label: 'Cluster',
      metrics: [
        { metric: 'capacity_used', type: 'area', stacked: true, order: 0, color: Color.metric.areaPrimary, aggregate: METRIC_AGGREGATE.items },
      ],
    };
    const storageUsedPercent: GraphTabDef = {
      title: 'Used %',
      subsystem: 'cluster',
      label: 'Cluster',
      metrics: [
        { metric: 'capacity_used_percent', type: 'line', stacked: false, order: 0, color: Color.metric.primary, aggregate: METRIC_AGGREGATE.items },
      ],
    };
    // LAN / IO - rate metrics aggregated across cluster hosts by ClusterProcessor.
    // Mirror-line rendering: received / read_iops plotted below X-axis (order: -1 triggers
    // value-sign flip in GraphPlotUtil), transmitted / write_iops above. Read vs Write are
    // independent flows; stacked area would falsely imply a "total IO" sum.
    const lanEnvironment: GraphTabDef = {
      title: 'Total',
      subsystem: 'cluster',
      label: 'Total',
      metrics: [
        { metric: 'received', type: 'line', stacked: false, order: -1, color: Color.metric.network.throughput.read, aggregate: METRIC_AGGREGATE.sum },
        { metric: 'transmitted', type: 'line', stacked: false, order: 1, color: Color.metric.network.throughput.write, aggregate: METRIC_AGGREGATE.sum },
      ],
    };
    const lanPerCluster: GraphTabDef = {
      title: 'Per Cluster',
      subsystem: 'cluster',
      label: 'Cluster',
      metrics: [
        { metric: 'received', type: 'line', stacked: false, order: -1, color: Color.metric.network.throughput.read, aggregate: METRIC_AGGREGATE.items },
        { metric: 'transmitted', type: 'line', stacked: false, order: 1, color: Color.metric.network.throughput.write, aggregate: METRIC_AGGREGATE.items },
      ],
    };
    const iopsEnvironment: GraphTabDef = {
      title: 'Total',
      subsystem: 'cluster',
      label: 'Total',
      metrics: [
        { metric: 'read_iops', type: 'line', stacked: false, order: -1, color: Color.metric.iops.read, aggregate: METRIC_AGGREGATE.sum },
        { metric: 'write_iops', type: 'line', stacked: false, order: 1, color: Color.metric.iops.write, aggregate: METRIC_AGGREGATE.sum },
      ],
    };
    const iopsPerCluster: GraphTabDef = {
      title: 'Per Cluster',
      subsystem: 'cluster',
      label: 'Cluster',
      metrics: [
        { metric: 'read_iops', type: 'line', stacked: false, order: -1, color: Color.metric.iops.read, aggregate: METRIC_AGGREGATE.items },
        { metric: 'write_iops', type: 'line', stacked: false, order: 1, color: Color.metric.iops.write, aggregate: METRIC_AGGREGATE.items },
      ],
    };

    const cpuSubTabs: Array<{ title: string; tabId: string; def: GraphTabDef; itemIds: string[]; help?: typeof MORPHEUS_CLUSTER_CPU_HELP }> = [
      { title: 'Avg Per Cluster', tabId: 'cpu-avg', def: cpuAvgPerCluster, itemIds: clusterIds, help: MORPHEUS_CLUSTER_CPU_HELP },
      { title: 'CPU Hot Spot Per Cluster', tabId: 'cpu-hot-spot', def: cpuHotSpotPerCluster, itemIds: clusterIds, help: MORPHEUS_CLUSTER_CPU_HELP },
      // Cores subtab sits alongside the % variants so users land on one CPU tab and pick the
      // lens they need. Cores view is size-aware: comparing clusters by absolute load
      // rather than percentage of their (potentially very different) capacity.
      { title: 'Cores Per Cluster', tabId: 'cpu-cores', def: cpuCoresPerCluster, itemIds: clusterIds, help: MORPHEUS_CLUSTER_CPU_HELP },
    ];

    // Snapshot tables under Memory subtabs - last-daily per-cluster values complement the
    // time-series graph with concrete numbers and enable drill-down via item label links.
    const memoryTotalsTable = await PerformanceTable.createPerformanceTableFromTemplate(
      'Cluster',
      [
        { label: 'Used', metric: 'memory_used', metricType: metricTypes.memory },
        { label: 'Reserved Unused', metric: 'reserved_memory_unused', metricType: metricTypes.memory },
        { label: 'Host Reserved', metric: 'host_reserved_memory', metricType: metricTypes.memory },
        { label: 'Free Uncommitted', metric: 'memory_free_uncommitted', metricType: metricTypes.memory },
        { label: 'Total', metric: 'memory_total', metricType: metricTypes.memory },
      ],
      clusterChildren,
    );
    const memoryPercentTable = await PerformanceTable.createPerformanceTableFromTemplate(
      'Cluster',
      [
        { label: 'Used %', metric: 'memory_used_percent', metricType: metricTypes.percent },
        { label: 'Committed %', metric: 'memory_committed_percent', metricType: metricTypes.percent },
      ],
      clusterChildren,
    );

    // Memory subtabs: Totals (stacked area + table), Percent (avg lines + table),
    // Per Cluster (items, only when more than one cluster exists).
    const memorySubTabs: Array<{ title: string; tabId: string; def: GraphTabDef; itemIds: string[]; extraContent?: Box[] }> = [
      { title: 'Totals', tabId: 'memory-totals', def: memoryTotals, itemIds: clusterIds, extraContent: [memoryTotalsTable] },
      { title: 'Percent', tabId: 'memory-percent', def: memoryPercent, itemIds: clusterIds, extraContent: [memoryPercentTable] },
    ];
    if (clusterIds.length > 1) {
      memorySubTabs.push({ title: 'Per Cluster', tabId: 'memory-per-cluster', def: memoryPerCluster, itemIds: clusterIds });
    }

    const tabs: Tab<Box>[] = [
      // Parent tab named 'CPU' (not 'CPU %') because it now mixes percentage and absolute
      // (cores) lenses under the same tab.
      this.buildSubTabbedTab('CPU', cpuSubTabs),
      this.buildSubTabbedTab('Memory', memorySubTabs),
      this.buildSubTabbedTab('VMs', vmsSubTabs),
      this.buildSubTabbedTab('Storage', [
        { title: 'Used', tabId: 'storage-used', def: storageUsed, itemIds: clusterIds },
        { title: 'Used %', tabId: 'storage-used-percent', def: storageUsedPercent, itemIds: clusterIds },
      ]),
    ];

    // Environment subtab (cloud-wide SUM) is only meaningful when more than one cluster exists;
    // with a single cluster it collapses to the same curves as Per Cluster.
    const lanSubTabs: Array<{ title: string; tabId: string; def: GraphTabDef; itemIds: string[] }> = [
      { title: 'Per Cluster', tabId: 'lan-per-cluster', def: lanPerCluster, itemIds: clusterIds },
    ];
    const iopsSubTabs: Array<{ title: string; tabId: string; def: GraphTabDef; itemIds: string[] }> = [
      { title: 'Per Cluster', tabId: 'iops-per-cluster', def: iopsPerCluster, itemIds: clusterIds },
    ];
    if (clusterIds.length > 1) {
      lanSubTabs.unshift({ title: 'Total', tabId: 'lan-env', def: lanEnvironment, itemIds: clusterIds });
      iopsSubTabs.unshift({ title: 'Total', tabId: 'iops-env', def: iopsEnvironment, itemIds: clusterIds });
    }
    tabs.push(
      this.buildSubTabbedTab('LAN', lanSubTabs),
      this.buildSubTabbedTab('IO', iopsSubTabs),
    );

    const confContent: Box[] = [];
    if (cloudId) {
      const cloudHeader = new TextBox();
      cloudHeader.text = 'Cloud';
      cloudHeader.styleClass = 'h2';
      confContent.push(cloudHeader);

      const cloudTable = ConfigurationTableWrapper.create(
        [cloudId],
        ClassKey.VIRTUALIZATION,
        'cloud',
        HwTypeKey.MORPHEUS,
      );
      cloudTable.setAcl(this.request);
      cloudTable.disableItemUrl();
      confContent.push(await cloudTable.generate());
    }

    const clustersHeader = new TextBox();
    clustersHeader.text = 'Clusters';
    clustersHeader.styleClass = 'h2';
    confContent.push(clustersHeader);
    const conf = this.configProperties;
    const clustersTab = await this.buildConfigTab(conf.label, clusterIds, conf.properties);
    confContent.push(...clustersTab.content);

    tabs.push({ title: 'Configuration', content: confContent });
    return tabs;
  }
}
