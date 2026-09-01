import { Tab, Box, TextBox, Help } from '@xormon/common/pageResponse.dto';
import { CHART_TYPE } from '@xormon/common/constants/pageResponse.constants';
import { Color } from '@const/color.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MorpheusPage } from '../../base/MorpheusPage';
import { Summary } from '../../../Summary';
import { GraphBuilder } from '../../../GraphBuilder';
import { ConfigurationTable } from '../../../ConfigurationTable';

const MORPHEUS_APPLIANCE_METRICS_DOC_URL = 'https://xormon.com/HPE-Morpheus-monitoring-metrics.php';

export const MORPHEUS_APPLIANCE_CPU_HELP: Help = {
  url: MORPHEUS_APPLIANCE_METRICS_DOC_URL,
  text: 'Appliance CPU metrics',
};

export const MORPHEUS_APPLIANCE_MEMORY_HELP: Help = {
  url: MORPHEUS_APPLIANCE_METRICS_DOC_URL,
  text: 'Appliance Memory metrics',
};

/**
 * Unified Appliance page with tabs (Summary, CPU, Memory, Storage, Configuration).
 *
 * Filesystem mount points are stored as individual ObjectItems (subsystem 'filesystem') by
 * ApplianceProcessor. The Summary tab renders them automatically via technology.ts
 * configurationTable definition -- no manual injection needed here.
 *
 * Instance aggregates (from /api/instances/stats - workloads managed by the appliance) are
 * intentionally not graphed here; they remain only in the Configuration tab for reference.
 */
export class MorpheusAppliancePage extends MorpheusPage {
  private buildSectionHeader(title: string): TextBox {
    const header = new TextBox();
    header.text = title;
    header.styleClass = 'h2';
    return header;
  }

  private buildGraph(): GraphBuilder {
    return new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.MORPHEUS, 'device').addItems([this.itemId]);
  }

  private async buildConfigTable(label: string, keys: string[]): Promise<Box> {
    const table = new ConfigurationTable([this.itemId], keys);
    table.setAcl(this.request);
    table.disableItemUrl();
    table.setFilterEmpty();
    table.setLabel(label);
    return table.generate();
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    // Summary tab: Summary.gen() automatically appends the Filesystems configurationTable
    // (subsystem 'filesystem', defined in technology.ts) below the graphs.
    const summary = await new Summary(this.itemId, this.request).gen();
    if (summary) {
      tabs.push(summary);
    }

    // CPU tab
    tabs.push({
      title: 'CPU',
      tabId: 'cpu',
      help: MORPHEUS_APPLIANCE_CPU_HELP,
      content: [
        this.buildGraph()
          .addMetric('cpu_load', CHART_TYPE.line, false, 0, Color.morpheus.metrics.cpu.used)
          .addMetric('cpu_total_load', CHART_TYPE.line, false, 1, Color.morpheus.metrics.cpu.total)
          .setGraphLabel('CPU load %')
          .generateGraph(),
      ],
    });

    // Memory tab with sub-tabs
    tabs.push({
      title: 'Memory',
      content: [],
      subTabs: [
        {
          // Swap moved out to a dedicated Paging % subtab -- mixing it here was
          // semantically misleading (paging != RAM usage) and HPE VME calls it Paging.
          title: 'Memory %',
          tabId: 'memory-percent',
          help: MORPHEUS_APPLIANCE_MEMORY_HELP,
          content: [
            this.buildGraph()
              .addMetric('memory_percent', CHART_TYPE.line, false, 0, Color.morpheus.metrics.memory.used)
              .addMetric('system_memory_percent', CHART_TYPE.line, false, 1, Color.morpheus.metrics.memory.total)
              .setGraphLabel('Memory %')
              .generateGraph(),
          ],
        },
        {
          // Frontend (GraphPlotUtil) auto-injects a "Total" row on stacked area graphs
          // unless at least one metric has label === 'Total'. The *_total metrics below
          // must keep that exact label (see device.metrics block in technology.ts),
          // otherwise the legend shows a duplicate "Total" + "HPE VME Total" pair.
          title: 'Memory',
          tabId: 'memory',
          help: MORPHEUS_APPLIANCE_MEMORY_HELP,
          content: [
            this.buildGraph()
              .addMetric('memory_used', CHART_TYPE.area, true, 0, Color.morpheus.metrics.memory.vme.used)
              .addMetric('memory_free', CHART_TYPE.area, true, 1, Color.morpheus.metrics.memory.vme.free)
              .addMetric('memory_total', CHART_TYPE.line, false, 2, Color.morpheus.metrics.memory.vme.total)
              .setGraphLabel('HPE VME memory (JVM heap)')
              .generateGraph(),
          ],
        },
        {
          title: 'System Memory',
          tabId: 'system-memory',
          content: [
            this.buildGraph()
              .addMetric('system_memory_used', CHART_TYPE.area, true, 0, Color.morpheus.metrics.memory.system.used)
              .addMetric('system_memory_free', CHART_TYPE.area, true, 1, Color.morpheus.metrics.memory.system.free)
              .addMetric('system_memory_total', CHART_TYPE.line, false, 2, Color.morpheus.metrics.memory.system.total)
              .setGraphLabel('System memory')
              .generateGraph(),
          ],
        },
        {
          // Paging % -- single percent line replaces the previous stacked Used/Free/Total
          // bytes view. Paging is a yes/no admin signal, not something that benefits from
          // a multi-band capacity graph (mirrors the Storage % design).
          title: 'Paging %',
          tabId: 'paging-percent',
          content: [
            this.buildGraph()
              .addMetric('swap_percent', CHART_TYPE.line, false, 0, Color.metric.primary)
              .setGraphLabel('Paging %')
              .generateGraph(),
          ],
        },
      ],
    });

    // Storage tab - split into "Storage" (bytes) and "Storage %" sub-tabs.
    tabs.push({
      title: 'Storage',
      content: [],
      subTabs: [
        {
          title: 'Storage',
          tabId: 'storage-bytes',
          content: [
            this.buildGraph()
              .addMetric('storage_used', CHART_TYPE.area, true, 0, Color.morpheus.metrics.storage.used)
              .addMetric('storage_free', CHART_TYPE.area, true, 1, Color.morpheus.metrics.storage.free)
              .addMetric('storage_total', CHART_TYPE.line, false, 2, Color.morpheus.metrics.storage.total)
              .setGraphLabel('Appliance storage')
              .generateGraph(),
          ],
        },
        {
          title: 'Storage %',
          tabId: 'storage-percent',
          content: [
            this.buildGraph()
              .addMetric('storage_percent_used', CHART_TYPE.line, false, 0, Color.metric.primary)
              .setGraphLabel('Appliance storage %')
              .generateGraph(),
          ],
        },
      ],
    });

    // Configuration tab - grouped config tables
    const applianceKeys = ['build_version', 'appliance_url'];
    const cpuKeys = ['cpu_load', 'cpu_total_load', 'processor_count', 'process_time'];
    const memoryKeys = [
      'memory_percent',
      'system_memory_percent',
      'memory_used',
      'memory_total',
      'memory_free',
      'memory_committed',
      'system_memory_total',
      'system_memory_used',
      'system_memory_free',
    ];
    const pagingKeys = [
      'swap_percent',
      'system_swap_total',
      'system_swap_used',
      'system_swap_free',
    ];
    const storageKeys = [
      'filesystem_count',
      'storage_percent_used',
      'storage_used',
      'storage_free',
      'storage_total',
    ];
    const instancesKeys = [
      'instances_running',
      'instances_total',
      'total_containers',
      'max_cpu',
      'max_cores',
      'cpu_usage_average',
      'cpu_usage_peak',
      'stats_memory_used',
      'stats_memory_total',
      'stats_capacity_used',
      'stats_capacity_total',
    ];

    tabs.push({
      title: 'Configuration',
      tabId: 'configuration',
      content: [
        await this.buildConfigTable('Appliance', applianceKeys),
        await this.buildConfigTable('CPU', cpuKeys),
        await this.buildConfigTable('Memory', memoryKeys),
        await this.buildConfigTable('Paging', pagingKeys),
        await this.buildConfigTable('Storage', storageKeys),
        await this.buildConfigTable('Instances', instancesKeys),
      ],
    });

    return tabs;
  }

  protected async getPageTitle(): Promise<string> {
    return 'Appliance';
  }
}
