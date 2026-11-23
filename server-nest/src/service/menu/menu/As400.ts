import { TEXT_STYLE_CLASS, BOX_TYPE, CHART_TYPE, GRAPH_INTERVAL } from '@const/pageResponse.constants';
import { MenuLink } from "@dto/menuResponse.dto";
import { DefaultFolder, DefaultPage } from "./MenuDefinitions";
import { Metric, Page, Tab, TextBox, Box, MultiGraphBox, SingleGraphBox, GraphBaseInterval } from '@dto/pageResponse.dto';
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { ItemPropertiesWrapper } from '@xormon/service/configuration/ItemPropertiesWrapper';
import { ClassKey } from '@const/class.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { Table } from './Table';
import { Prediction } from '@xormon/service/metrics/Prediction';
import { GraphBuilder } from './GraphBuilder';
import { TabFactory, TabOptions, MetricWithDefault, setDefaults } from './TabFactory';


export namespace As400 {
    class Folder extends DefaultFolder {
      hwType: string = 'as400';
    }

    export class RootFolder extends Folder {
      async getChildren() {
        let menuItems = [];

        let servers = await this.objectItemsRepository.findBy({
            hw_type: this.hwType,
            subsystem: 'server',
        });

        servers.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
        for (let server of servers) {
            let path = this.hwType + '/server?item_id=' + server.item_id;
            menuItems.push(new MenuLink(server.label, path, 'server', server.item_id));
		}

        return menuItems;
      }
    }

    class As400Page extends DefaultPage {
        hwType: string = 'as400';
    }

    export class ServerPage extends As400Page {
        subsystem: string = 'server';

        async getPage() {
          let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType,
            subsystem: this.subsystem,
            item_id: this.itemId,
          });
          let title = 'Container ' + (item ? item.label : this.itemId);

          let tabs: Tab[] = [];

    let jobs = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'job',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });
    let {jobname, job_user, jobtype, jobfunction, jobstatus} = await ItemPropertiesWrapper.getPropertiesStructurized(jobs.map(job => job.item_id), ['jobname', 'job_user', 'jobtype', 'jobfunction', 'jobstatus']);

    const jobTopProperties = [
      { label: "Jobname", values: jobname, search: true },
      { label: "User", values: job_user, search: true },
      { label: "Type", values: jobtype },
      { label: "Function", values: jobfunction },
      { label: "Status", values: jobstatus },
    ];

    let topSubTabs: Tab[] = [];
    let aspSubTabs: Tab[] = [];

    if (jobs.length >= 1) {
      const jobIds = jobs.map(job => job.item_id);
      tabs.push(buildTopTab(ClassKey.VIRTUALIZATION, HwTypeKey.AS400, 'job', jobIds, 'WRKACTJOB', { metric: 'percent_used', type: CHART_TYPE.area, stacked: true, order: 1 }, {
        label: 'PID',
        setAggregated: true,
        properties: jobTopProperties,
        headerText: 'JOB CPU',
      }));
      topSubTabs.push(
        buildTopTab(ClassKey.VIRTUALIZATION, HwTypeKey.AS400, 'job', jobIds, 'CPUTOP', { metric: 'proctime_total', type: CHART_TYPE.area, stacked: true, order: 1 }, {
          label: 'PID',
          setAggregated: true,
          properties: jobTopProperties,
        }),
        buildTopTab(ClassKey.VIRTUALIZATION, HwTypeKey.AS400, 'job', jobIds, 'IOTOP', { metric: 'diskIO_total', type: CHART_TYPE.area, stacked: true, order: 1 }, {
          label: 'PID',
          setAggregated: true,
          properties: jobTopProperties,
        }),
      );
	}
    let asps = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'asp',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });

    const diskserial = await ItemPropertiesWrapper.getProperty(asps.map(asp => asp.item_id), 'disk_serial');

    if (asps.length >= 1) {
      const diskBusyBox = new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.AS400, 'asp')
        .addItems(asps.map(asp => asp.item_id))
        .setAggregated()
        .setLabel('ASP')
        .addProperty({ label: "Disk serial", values: diskserial })
        .addMetric('disk_busy', CHART_TYPE.area, true, 1)
        .generateGraph();

      const diskIoBox = new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.AS400, 'asp')
        .addItems(asps.map(asp => asp.item_id))
        .setAggregated()
        .setLabel('ASP')
        .addProperty({ label: "Disk serial", values: diskserial })
        .addMetric('disk_io_aggreg', CHART_TYPE.area, true, 1)
        .generateGraph();

      topSubTabs.push({
        title: 'DISKTOP',
        content: [
          { type: BOX_TYPE.TextBox, styleClass: TEXT_STYLE_CLASS.h2, text: "Disk Busy" } as TextBox,
          diskBusyBox,
          { type: BOX_TYPE.TextBox, styleClass: TEXT_STYLE_CLASS.h2, text: "Disk IO Aggregated" } as TextBox,
          diskIoBox,
        ],
      });
	}

        if (topSubTabs.length >= 1) {
          tabs.push({
            title: 'TOP',
            content: [],
            subTabs: topSubTabs
          });
        }

    const serverTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.AS400, 'server', [this.itemId]);
    serverTabFactory.addTab('Jobs', [
      { metric: 'active_threads_in_system' },
      { metric: 'jobs_in_system' },
      { metric: 'active_jobs_in_system' },
    ]);
    tabs.push(...serverTabFactory.getTabs());

    let spools = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'shrpool',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });

	const pagingoption = await ItemPropertiesWrapper.getProperty(spools.map(spool => spool.item_id), 'paging_option');

    if (spools.length >= 1) {
      const shrpoolTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.AS400, 'shrpool', spools.map(spool => spool.item_id));

      shrpoolTabFactory.addTab('Pool Size', { metric: 'size', type: CHART_TYPE.area, stacked: true, order: 1 }, {
        label: 'Name',
        setAggregated: true,
        properties: [{ label: "Type", values: pagingoption }],
      });
      shrpoolTabFactory.addTab('Threads', { metric: 'threads', type: CHART_TYPE.area, stacked: true, order: 1 }, { setAggregated: true });
      shrpoolTabFactory.addTab('Faults', [
        { metric: 'database_faults', type: CHART_TYPE.area, stacked: true, order: 1 },
        { metric: 'non_database_faults', type: CHART_TYPE.area, stacked: true, order: 1 },
      ], { setAggregated: true });
      shrpoolTabFactory.addTab('Pages', [
        { metric: 'database_pages', type: CHART_TYPE.area, stacked: true, order: 1 },
        { metric: 'non_database_pages', type: CHART_TYPE.area, stacked: true, order: 1 },
      ], { setAggregated: true });

      tabs.push(...shrpoolTabFactory.getTabs());
    }

    if (asps.length >= 1) {

      let predictionUsedBoxes = [];
      let predictionFreeBoxes = [];
      try {
        let item_ids = asps.map(asp => asp.item_id)
        const metricsWrapperP = await (new MetricsWrapper(['mem_alloc', 'mem_free'], item_ids)).getLastDailyValuesFromTable();
        for (let uuid of item_ids) {
          let curItem = asps.filter(i => i.item_id == uuid)?.[0];
          let itemLabel = curItem.alias ? curItem.alias : curItem.label;
          let maxValue = metricsWrapperP[uuid]?.['mem_alloc'] + metricsWrapperP[uuid]?.['mem_free'];
          predictionUsedBoxes.push(
            await Prediction.generatePredictionBox({
              graphLabel: `Prediction (year) | ASP: ${itemLabel}`,
              item_id: uuid,
              metric: buildAspMetric('mem_alloc'),
              other_metrics: [],
              frequency: '1d',
              command: 'predict_capacity',
              interval: 'year',
              max: maxValue
            })
          )
          predictionFreeBoxes.push(
            await Prediction.generatePredictionBox({
              graphLabel: `Prediction (year) | ASP: ${itemLabel}`,
              item_id: uuid,
              metric: buildAspMetric('mem_free'),
              other_metrics: [],
              frequency: '1d',
              command: 'predict_capacity',
              interval: 'year',
              max: maxValue
            })
          )
        }
      } catch (e) {
        console.error('Failed to load predictions. ', e);
      }

      const aspTabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.AS400, 'asp', asps.map(asp => asp.item_id));

      aspSubTabs.push({
        title: 'ASP Used',
        content: [
          aspTabFactory.createTab('', { metric: 'mem_alloc', type: CHART_TYPE.area, stacked: true, order: 1 }, { setAggregated: true }).content[0],
          ...predictionUsedBoxes,
        ],
      });
      aspSubTabs.push({
        title: 'ASP Free',
        content: [
          aspTabFactory.createTab('', { metric: 'mem_free', type: CHART_TYPE.area, stacked: true, order: 1 }, { setAggregated: true }).content[0],
          ...predictionFreeBoxes,
        ],
      });
      aspTabFactory.addSubtab('ASP', 'asp-used-percent', 'ASP Used %', { metric: 'mem_alloc_perc', order: 1 }, { setAggregated: true });
      aspTabFactory.addSubtab('ASP', 'asp-data', 'ASP Data', [
        { metric: 'data_to_memory', type: CHART_TYPE.area, order: -1 },
        { metric: 'data_from_memory', type: CHART_TYPE.area, order: 1 },
      ], { setAggregated: true });
      aspTabFactory.addSubtab('ASP', 'asp-io', 'ASP IO', [
        { metric: 'io_to_memory', type: CHART_TYPE.area, order: -1 },
        { metric: 'io_from_memory', type: CHART_TYPE.area, order: 1 },
      ], { setAggregated: true });

      const latencyBox = new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.AS400, 'asp')
        .addItems(asps.map(asp => asp.item_id))
        .setAggregated()
        .addMetric('latency_time', CHART_TYPE.line, false, 1)
        .generateGraph();
      const svcTimeBox = new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.AS400, 'asp')
        .addItems(asps.map(asp => asp.item_id))
        .setAggregated()
        .addMetric('svc_time', CHART_TYPE.line, false, 1)
        .generateGraph();
      const waitTimeBox = new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.AS400, 'asp')
        .addItems(asps.map(asp => asp.item_id))
        .setAggregated()
        .addMetric('wait_time', CHART_TYPE.line, false, 1)
        .generateGraph();

      aspTabFactory.addContentSubtab('ASP', 'asp-latency', 'ASP Latency', [
        latencyBox,
        { type: BOX_TYPE.TextBox, styleClass: TEXT_STYLE_CLASS.h2, text: "DSK SERVICE" } as TextBox,
        svcTimeBox,
        { type: BOX_TYPE.TextBox, styleClass: TEXT_STYLE_CLASS.h2, text: "DSK WAIT" } as TextBox,
        waitTimeBox,
      ]);

      const aspGroup = aspTabFactory.getTabs().find(t => t.title === 'ASP') as Tab & { subTabs: Tab[] };
      aspSubTabs.push(...aspGroup.subTabs);

      tabs.push({
        title: 'ASP',
        content: [],
        subTabs: aspSubTabs
      })
    }

    let lans = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'lan',
        parents: {
          parent: this.itemId
        }
      },
      relations: {
        parents: true
      }
    });
    if (lans.length >= 1) {
      const lanIds = lans.map(lan => lan.item_id);
      const bytesBox = new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.AS400, 'lan')
        .addItems(lanIds)
        .setAggregated()
        .addMetric('total_bytes_recv', CHART_TYPE.area, true, -1)
        .addMetric('total_bytes_sent', CHART_TYPE.area, true, 1)
        .generateGraph();
      const packetsBox = new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.AS400, 'lan')
        .addItems(lanIds)
        .setAggregated()
        .addMetric('total_packets_recv', CHART_TYPE.area, true, -1)
        .addMetric('total_packets_sent', CHART_TYPE.area, true, 1)
        .generateGraph();
      const discardedBox = new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.AS400, 'lan')
        .addItems(lanIds)
        .setAggregated()
        .addMetric('total_inbound_packets_discarded', CHART_TYPE.area, true, -1)
        .addMetric('total_outbound_packets_discarded', CHART_TYPE.area, true, 1)
        .generateGraph();

      tabs.push({
        title: 'LAN',
        content: [
          bytesBox,
          { type: BOX_TYPE.TextBox, styleClass: TEXT_STYLE_CLASS.h2, text: "Packets IFCB" } as TextBox,
          packetsBox,
          { type: BOX_TYPE.TextBox, styleClass: TEXT_STYLE_CLASS.h2, text: "Packets Discarded IFCB" } as TextBox,
          discardedBox,
        ],
      });
    }
      // Multipath AS400 header MultiPath:::sql_hardware_status:sql_host_wwpn:sql_resource_name:sql_protection_status:sql_serial_number:sql_mirrored_unit_status:
      const itemPropertiesMultiLin400 = await this.itemPropertiesRepository.findOne({ where: { item_id: this.itemId, property_name: 'MultiPath' } });
      let LinuxMulti400Table = new Table()
        .addHeader({ value: 'resource_name', trim: false })
		.addHeader({ value: 'serial_number', trim: false })
        .addHeader({ value: 'hardware_status', trim: false })
        .addHeader({ value: 'host_wwpn', trim: false })
        .addHeader({ value: 'protection_status', trim: false })
        .addHeader({ value: 'mirrored_unit_status', trim: false })
      if (itemPropertiesMultiLin400) {
        let Multipath400Lines: { [item_id: string]: { sql_hardware_status: string; sql_host_wwpn: string; sql_resource_name: string; sql_protection_status: string; sql_serial_number: string; sql_mirrored_unit_status: string } } = JSON.parse(itemPropertiesMultiLin400.property_value);
        for (const itemId in Multipath400Lines) {
          const line = Multipath400Lines[itemId];
          LinuxMulti400Table.addRow([
		    { order: 0, value: line.sql_resource_name },
			{ order: 1, value: line.sql_serial_number },
            { order: 2, value: line.sql_hardware_status },
            { order: 3, value: line.sql_host_wwpn },
            { order: 4, value: line.sql_protection_status },
            { order: 5, value: line.sql_mirrored_unit_status },
          ]);
        }
      }
      if (itemPropertiesMultiLin400) {
        tabs.push({
          title: 'Multipath',
          content: [
            LinuxMulti400Table.generateBox(),
          ],
        });
      }
	  return new Page(title, tabs);
    }
   }

    function buildAspMetric(metric: string): Metric {
      const definition = MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, HwTypeKey.AS400, 'asp', metric);
      return { metric, ...definition } as Metric;
    }
}
/**
 * Build [day, week] MultiGraphBox + month SingleGraphBox content, as used by the
 * WRKACTJOB/CPUTOP/IOTOP tabs: the same metric/label/properties on all three graphs.
 */
function buildTopContent(class_: ClassKey, hwType: HwTypeKey, subsystem: string, itemIds: string[], mp: MetricWithDefault[] | MetricWithDefault, options: TabOptions & { headerText?: string; } = {}): Box[] {
  const { label, parent, setAggregated, skipNull, properties, headerText } = options;

  const buildGraphBuilder = () => {
    const gb = new GraphBuilder(class_, hwType, subsystem)
      .addItems(itemIds);
    if (label) gb.setLabel(label);
    if (parent) gb.setParent(parent);
    if (setAggregated) gb.setAggregated();
    if (skipNull) gb.setSkipNull(skipNull);
    if (properties) properties.forEach(p => gb.addProperty(p));

    const metrics = (Array.isArray(mp) ? mp : [mp]).map(setDefaults);
    for (const p of metrics) {
      gb.addMetric(p.metric, p.type, p.stacked, p.order, p.color, p.aggregate);
    }
    return gb;
  };

  const content: Box[] = [];
  if (headerText) {
    content.push({
      type: BOX_TYPE.TextBox,
      styleClass: TEXT_STYLE_CLASS.h2,
      text: headerText
    } as TextBox);
  }
  content.push({
    type: BOX_TYPE.MultiGraphBox,
    graphs: [
      buildGraphBuilder().generateIntervalGraph(GRAPH_INTERVAL.day),
      buildGraphBuilder().generateIntervalGraph(GRAPH_INTERVAL.week),
    ],
  } as MultiGraphBox<GraphBaseInterval>);
  content.push(buildGraphBuilder().generateSingleGraph(GRAPH_INTERVAL.month) as SingleGraphBox);

  return content;
}

function buildTopTab(class_: ClassKey, hwType: HwTypeKey, subsystem: string, itemIds: string[], title: string, mp: MetricWithDefault[] | MetricWithDefault, options?: TabOptions & { headerText?: string; }): Tab {
  const { tabId, help } = options ?? {};
  return {
    title: title,
    tabId: tabId,
    content: buildTopContent(class_, hwType, subsystem, itemIds, mp, options),
    help: help
  };
}
