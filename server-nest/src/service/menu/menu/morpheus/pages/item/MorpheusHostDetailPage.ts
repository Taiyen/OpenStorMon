import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { CHART_TYPE } from '@xormon/common/constants/pageResponse.constants';
import { Color } from '@const/color.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MorpheusPage } from '../../base/MorpheusPage';
import { morpheusItemLabel } from '../../helpers/itemLabel';
import { Summary } from '../../../Summary';
import { GraphBuilder } from '../../../GraphBuilder';
import { ConfigurationTable, ConfigurationTableWrapper } from '../../../ConfigurationTable';
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { In } from 'typeorm';

export class MorpheusHostDetailPage extends MorpheusPage {
  private buildSectionHeader(title: string): TextBox {
    const header = new TextBox();
    header.text = title;
    header.styleClass = 'h2';
    return header;
  }

  private graph(subsystem: string): GraphBuilder {
    return new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.MORPHEUS, subsystem);
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    const hostId = this.itemId;
    const tabs: Tab<Box>[] = [];

    // Host storage detection: prefer host-level metrics (capacity_used, capacity_total,
    // reserved_storage) when present; otherwise fall back to aggregated volumes under
    // the `${hostId}_volumes` folder.
    const hostStorageFolderId = `${hostId}_volumes`;
    const hostVolumes = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.MORPHEUS,
        subsystem: 'volume',
        parents: { parent: hostStorageFolderId },
      },
      relations: { parents: true },
    });
    const hostVolumeIds = [...new Set(hostVolumes.map(volume => volume.item_id))];
    const hostStorageLastValues = await new MetricsWrapper(
      ['capacity_used', 'capacity_total', 'reserved_storage'],
      [hostId],
    ).getLastValuesFromTable();
    const hostStorageValues = (hostStorageLastValues as Record<string, Record<string, number | string>>)[hostId];
    const hasHostStorageMetrics =
      hostStorageValues !== undefined &&
      ['capacity_used', 'capacity_total', 'reserved_storage'].some(
        metricKey => hostStorageValues[metricKey] !== undefined && hostStorageValues[metricKey] !== null,
      );

    // Summary tab -- driven by `host.overview` in technology.ts.
    const summary = await new Summary(this.itemId, this.request).gen();
    if (summary) {
      tabs.push(summary);
    }

    // CPU parent tab with two subtabs.
    // CPU %  -> server.stats.cpuUsage reported by Morpheus (pre-averaged, smoother).
    // CPU    -> user/system/idle derived from /proc/stat counter deltas (requires agent, noisier).
    tabs.push({
      title: 'CPU',
      content: [],
      subTabs: [
        {
          title: 'CPU %',
          tabId: 'cpu-percent',
          content: [
            this.graph('host')
              .addItems([hostId])
              .addMetric('cpu_usage_percent', CHART_TYPE.line, false, 0, Color.metric.primary)
              .generateGraph(),
          ],
        },
        {
          title: 'CPU',
          tabId: 'cpu-breakdown',
          content: [
            this.graph('host')
              .addItems([hostId])
              .addMetric('cpu_user_percent', CHART_TYPE.area, true, 0, Color.morpheus.metrics.host.cpu.user)
              .addMetric('cpu_system_percent', CHART_TYPE.area, true, 1, Color.morpheus.metrics.host.cpu.system)
              .addMetric('cpu_idle_percent', CHART_TYPE.area, true, 2, Color.morpheus.metrics.host.cpu.idle)
              .generateGraph(),
          ],
        },
      ],
    });

    // Memory parent tab: absolute usage, percent, capacity breakdown, overcommit view.
    tabs.push({
      title: 'Memory',
      content: [],
      subTabs: [
        {
          title: 'Total',
          tabId: 'memory-used',
          content: [
            this.graph('host')
              .addItems([hostId])
              .addMetric('memory_used', CHART_TYPE.area, true, 0, Color.morpheus.metrics.host.memory.used)
              .addMetric('free_memory', CHART_TYPE.area, true, 1, Color.morpheus.metrics.host.memory.free)
              .addMetric('memory_total', CHART_TYPE.line, false, 2, Color.morpheus.metrics.host.memory.total)
              //.addMetric('cache_memory', CHART_TYPE.area, false, 0, Color.palette.blue)
              .generateGraph(),
          ],
        },
        {
          title: 'Used %',
          tabId: 'memory-percent',
          content: [
            this.graph('host')
              .addItems([hostId])
              .addMetric('memory_used_percent', CHART_TYPE.line, false, 0, Color.metric.primary)
              .addMetric('memory_committed_percent', CHART_TYPE.line, false, 1, Color.metric.secondary)
              .generateGraph(),
          ],
        },
        {
          // Reserved = committed footprint: active RAM + reserved-but-unused + host overhead.
          // Total stays as a capacity ceiling instead of being filled by unreserved RAM.
          title: 'Reserved',
          tabId: 'memory-reserved',
          content: [
            this.graph('host')
              .addItems([hostId])
              .addMetric('memory_used', CHART_TYPE.area, true, 0, Color.morpheus.metrics.host.memory.used)
              .addMetric('reserved_memory_unused', CHART_TYPE.area, true, 1, Color.morpheus.metrics.host.memory.reservedFree)
              .addMetric('host_reserved_memory', CHART_TYPE.area, true, 2, Color.morpheus.metrics.host.memory.reserved)
              .addMetric('memory_total', CHART_TYPE.line, false, 3, Color.morpheus.metrics.host.memory.total)
              .generateGraph(),
          ],
        },
        {
          // Overcommit = raw commit lines vs total; orange (reserved) above black (total) signals overcommit.
          title: 'Overcommit',
          tabId: 'memory-overcommit',
          content: [
            this.graph('host')
              .addItems([hostId])
              .addMetric('reserved_memory', CHART_TYPE.line, false, 0, Color.morpheus.metrics.host.memory.overcommitReserved)
              .addMetric('host_reserved_memory', CHART_TYPE.line, false, 1, Color.morpheus.metrics.host.memory.overcommitHostReserved)
              .addMetric('memory_total', CHART_TYPE.line, false, 2, Color.morpheus.metrics.host.memory.total)
              .generateGraph(),
          ],
        },
      ],
    });

    // Storage parent tab: Usage + Reserved (stacked capacity breakdown) + Overcommit view.
    const storageUsageContent: Box[] = hasHostStorageMetrics
      ? [
        this.graph('host')
          .addItems([hostId])
          .addMetric('capacity_used', CHART_TYPE.area, true, 0, Color.morpheus.metrics.host.storage.used)
          .addMetric('storage_free_physical', CHART_TYPE.area, true, 1, Color.morpheus.metrics.host.storage.free)
          .addMetric('capacity_total', CHART_TYPE.line, false, 2, Color.morpheus.metrics.host.storage.total)
          .generateGraph(),
      ]
      : hostVolumeIds.length > 0
        ? [
          this.graph('volume')
            .addItems(hostVolumeIds)
            .addMetric('capacity_used', CHART_TYPE.area, false, 0, Color.morpheus.metrics.volume.used)
            .addMetric('capacity_total', CHART_TYPE.line, false, 1, Color.morpheus.metrics.volume.total)
            .setAggregated()
            .setLabel('Volumes')
            .generateGraph(),
        ]
        : [];
    const storageSubTabs: Tab<Box>[] = [
      { title: 'Total', tabId: 'storage-usage', content: storageUsageContent },
    ];
    if (hasHostStorageMetrics) {
      storageSubTabs.push(
        {
          // Physical + commit utilization on a shared percent axis.
          title: 'Used %',
          tabId: 'storage-percent',
          content: [
            this.graph('host')
              .addItems([hostId])
              .addMetric('storage_used_percent', CHART_TYPE.line, false, 0, Color.morpheus.metrics.host.storage.usedPercent)
              .addMetric('storage_committed_percent', CHART_TYPE.line, false, 1, Color.morpheus.metrics.host.storage.committedPercent)
              .generateGraph(),
          ],
        },
        {
          // Reserved = committed footprint: used storage + reserved-but-unused storage.
          // Total stays as a capacity ceiling instead of being filled by thin free space.
          title: 'Reserved',
          tabId: 'storage-reserved',
          content: [
            this.graph('host')
              .addItems([hostId])
              .addMetric('capacity_used', CHART_TYPE.area, true, 0, Color.morpheus.metrics.host.storage.used)
              .addMetric('reserved_storage_unused', CHART_TYPE.area, true, 1, Color.morpheus.metrics.host.storage.reservedFree)
              .addMetric('capacity_total', CHART_TYPE.line, false, 2, Color.morpheus.metrics.host.storage.total)
              .generateGraph(),
          ],
        },
        {
          // Overcommit = raw reservation vs total; reserved_storage above capacity_total means overcommit.
          // Percent is intentionally rendered only in the Summary (unit mismatch on a single graph).
          title: 'Overcommit',
          tabId: 'storage-overcommit',
          content: [
            this.graph('host')
              .addItems([hostId])
              .addMetric('reserved_storage', CHART_TYPE.line, false, 0, Color.morpheus.metrics.host.storage.overcommitReserved)
              .addMetric('capacity_total', CHART_TYPE.line, false, 1, Color.morpheus.metrics.host.storage.total)
              .generateGraph(),
          ],
        },
      );
    }
    tabs.push({
      title: 'Storage',
      content: [],
      subTabs: storageSubTabs,
    });

    // IO tab (no subtabs).
    tabs.push({
      title: 'IO',
      tabId: 'io',
      content: [
        this.graph('host')
          .addItems([hostId])
          .addMetric('read_iops', CHART_TYPE.line, false, -1, Color.metric.iops.read)
          .addMetric('write_iops', CHART_TYPE.line, false, 1, Color.metric.iops.write)
          .generateGraph(),
      ],
    });

    // LAN tab (no subtabs).
    tabs.push({
      title: 'LAN',
      tabId: 'lan',
      content: [
        this.graph('host')
          .addItems([hostId])
          .addMetric('received', CHART_TYPE.line, false, -1, Color.metric.network.throughput.read)
          .addMetric('transmitted', CHART_TYPE.line, false, 1, Color.metric.network.throughput.write)
          .generateGraph(),
      ],
    });

    // Swap parent tab: absolute used/free + derived percentage.
    tabs.push({
      title: 'Swap',
      content: [],
      subTabs: [
        {
          title: 'Used',
          tabId: 'swap-used',
          content: [
            this.graph('host')
              .addItems([hostId])
              .addMetric('used_swap', CHART_TYPE.area, false, 0, Color.morpheus.metrics.host.swap.used)
              .addMetric('free_swap', CHART_TYPE.area, false, 1, Color.morpheus.metrics.host.swap.free)
              .generateGraph(),
          ],
        },
        {
          title: 'Used %',
          tabId: 'swap-percent',
          content: [
            this.graph('host')
              .addItems([hostId])
              .addMetric('swap_used_percent', CHART_TYPE.line, false, 0, Color.metric.primary)
              .generateGraph(),
          ],
        },
      ],
    });

    // Configuration tab: host config + storage volumes + network interfaces.
    // VM-related views intentionally omitted here -- VMs belong to the Cluster level
    // (and are accessible via the Host > VMs menu subfolder when present).
    const hostConfigTable = ConfigurationTableWrapper.create(
      [hostId], ClassKey.VIRTUALIZATION, 'host', HwTypeKey.MORPHEUS,
    );
    hostConfigTable.setAcl(this.request);
    hostConfigTable.disableItemUrl();
    const configContent: Box[] = [];
    configContent.push(this.buildSectionHeader('Host'));
    configContent.push(await hostConfigTable.generate());

    if (hostVolumeIds.length > 0) {
      configContent.push(this.buildSectionHeader('Storage'));
      const storageTable = new ConfigurationTable(
        hostVolumeIds,
        ['name', 'pool_name', 'datastore_name', 'type', 'status', 'mount_path', 'zone_name'],
      );
      storageTable.setItemLabel('Storage');
      storageTable.setAcl(this.request);
      storageTable.disableItemUrl();
      configContent.push(await storageTable.generate());
    }

    const hostNetworks = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.MORPHEUS,
        subsystem: In(['network', 'host_interface']),
        parents: { parent: `${hostId}_networks` },
      },
      relations: { parents: true },
    });
    const networkIds = [...new Set(hostNetworks.map(n => n.item_id))];
    if (networkIds.length > 0) {
      configContent.push(this.buildSectionHeader('Network'));
      const networkTable = new ConfigurationTable(
        networkIds,
        ['name', 'ip_address', 'mac_address', 'type', 'network_name', 'primary_interface', 'active'],
      );
      networkTable.setItemLabel('Network');
      networkTable.setAcl(this.request);
      networkTable.disableItemUrl();
      configContent.push(await networkTable.generate());
    }

    tabs.push({ title: 'Configuration', content: configContent });

    return tabs;
  }

  protected async getPageTitle(): Promise<string> {
    const item = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });
    return 'Host ' + (item ? morpheusItemLabel(item) : this.itemId);
  }
}
