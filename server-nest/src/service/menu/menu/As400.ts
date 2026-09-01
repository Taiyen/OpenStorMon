import { TEXT_STYLE_CLASS, GRAPH_INTERVAL } from '@xormon/common/constants/pageResponse.constants';
import { MenuFolder, MenuLink } from "@xormon/common/menuResponse.dto";
import { DefaultFolder, DefaultPage } from "./MenuDefinitions";
import { ChartType, FourGraphBox, MultiGraphBox, Metric, Page, Tab, MetricAggregate, TextBox, SingleGraphBox, GraphBaseInterval } from '@xormon/common/pageResponse.dto';
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE } from "@xormon/common/constants/pageResponse.constants";
import { ItemPropertiesWrapper } from '@xormon/service/configuration/ItemPropertiesWrapper';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Table } from './Table';
import { Prediction } from '@xormon/service/metrics/Prediction';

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

    let topSubTabs: Tab[] = [];
    let aspSubTabs: Tab[] = [];

    if (jobs.length >= 1) {
      tabs.push({
        title: 'WRKACTJOB',
        content: [
          {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "JOB CPU"
          } as TextBox,
          {
            type: BOX_TYPE.MultiGraphBox,
            graphs: [
              {
                metrics: [
                  new As400Metrics.Metric('job', 'percent_used')
                    .getAggrGraph(CHART_TYPE.area, true, 1)
                ],
                uuids: jobs.map(job => job.item_id),
                aggregated: true,
                interval: GRAPH_INTERVAL.day,
                label: 'PID',
                properties: [
                  {
                    label: "Jobname",
                    values: jobname,
					search: true
                  },
                  {
                    label: "User",
                    values: job_user,
					search: true
                  },
                  {
                    label: "Type",
                    values: jobtype
                  },
                  {
                    label: "Function",
                    values: jobfunction
                  },
                  {
                    label: "Status",
                    values: jobstatus
                  }
                ]
              },
              {
                metrics: [
                  new As400Metrics.Metric('job', 'percent_used')
                    .getAggrGraph(CHART_TYPE.area, true, 1)
                ],
                uuids: jobs.map(job => job.item_id),
                aggregated: true,
                interval: GRAPH_INTERVAL.week,
                label: 'PID',
                properties: [
                  {
                    label: "Jobname",
                    values: jobname
                  },
                  {
                    label: "User",
                    values: job_user
                  },
                  {
                    label: "Type",
                    values: jobtype
                  },
                  {
                    label: "Function",
                    values: jobfunction
                  },
                  {
                    label: "Status",
                    values: jobstatus
                  }
                ]
              },
            ],
          } as MultiGraphBox<GraphBaseInterval>,
          {
            type: BOX_TYPE.SingleGraphBox,
            metrics: [
              new As400Metrics.Metric('job', 'percent_used')
                .getAggrGraph(CHART_TYPE.area, true, 1)
            ],
            uuids: jobs.map(job => job.item_id),
            aggregated: true,
            interval: GRAPH_INTERVAL.month,
            label: 'PID',
            properties: [
              {
                label: "Jobname",
                values: jobname
              },
              {
                label: "User",
                values: job_user
              },
              {
                label: "Type",
                values: jobtype
              },
              {
                label: "Function",
                values: jobfunction
              },
              {
                label: "Status",
                values: jobstatus
              }
            ]
          } as SingleGraphBox
        ],
      });
      topSubTabs.push({
        title: 'CPUTOP',
        content: [
          {
            type: BOX_TYPE.MultiGraphBox,
            graphs: [
              {
                metrics: [
                  new As400Metrics.Metric('job', 'proctime_total')
                    .getAggrGraph(CHART_TYPE.area, true, 1)
                ],
                uuids: jobs.map(job => job.item_id),
                aggregated: true,
                interval: GRAPH_INTERVAL.day,
                label: 'PID',
                properties: [
                  {
                    label: "Jobname",
                    values: jobname
                  },
                  {
                    label: "User",
                    values: job_user
                  },
                  {
                    label: "Type",
                    values: jobtype
                  },
                  {
                    label: "Function",
                    values: jobfunction
                  },
                  {
                    label: "Status",
                    values: jobstatus
                  }
                ]
              },
              {
                metrics: [
                  new As400Metrics.Metric('job', 'proctime_total')
                    .getAggrGraph(CHART_TYPE.area, true, 1)
                ],
                uuids: jobs.map(job => job.item_id),
                aggregated: true,
                interval: GRAPH_INTERVAL.week,
                label: 'PID',
                properties: [
                  {
                    label: "Jobname",
                    values: jobname
                  },
                  {
                    label: "User",
                    values: job_user
                  },
                  {
                    label: "Type",
                    values: jobtype
                  },
                  {
                    label: "Function",
                    values: jobfunction
                  },
                  {
                    label: "Status",
                    values: jobstatus
                  }
                ]
              },
            ],
          } as MultiGraphBox<GraphBaseInterval>,
          {
            type: BOX_TYPE.SingleGraphBox,
            metrics: [
              new As400Metrics.Metric('job', 'proctime_total')
                .getAggrGraph(CHART_TYPE.area, true, 1)
            ],
            uuids: jobs.map(job => job.item_id),
            aggregated: true,
            interval: GRAPH_INTERVAL.month,
            label: 'PID',
            properties: [
              {
                label: "Jobname",
                values: jobname
              },
              {
                label: "User",
                values: job_user
              },
              {
                label: "Type",
                values: jobtype
              },
              {
                label: "Function",
                values: jobfunction
              },
              {
                label: "Status",
                values: jobstatus
              }
            ]
          } as SingleGraphBox
        ],
      });
      topSubTabs.push({
        title: 'IOTOP',
        content: [
          {
            type: BOX_TYPE.MultiGraphBox,
            graphs: [
              {
                metrics: [
                  new As400Metrics.Metric('job', 'diskIO_total')
                    .getAggrGraph(CHART_TYPE.area, true, 1)
                ],
                uuids: jobs.map(job => job.item_id),
                aggregated: true,
                interval: GRAPH_INTERVAL.day,
                label: 'PID',
                properties: [
                  {
                    label: "Jobname",
                    values: jobname
                  },
                  {
                    label: "User",
                    values: job_user
                  },
                  {
                    label: "Type",
                    values: jobtype
                  },
                  {
                    label: "Function",
                    values: jobfunction
                  },
                  {
                    label: "Status",
                    values: jobstatus
                  }
                ]
              },
              {
                metrics: [
                  new As400Metrics.Metric('job', 'diskIO_total')
                    .getAggrGraph(CHART_TYPE.area, true, 1)
                ],
                uuids: jobs.map(job => job.item_id),
                aggregated: true,
                interval: GRAPH_INTERVAL.week,
                label: 'PID',
                properties: [
                  {
                    label: "Jobname",
                    values: jobname
                  },
                  {
                    label: "User",
                    values: job_user
                  },
                  {
                    label: "Type",
                    values: jobtype
                  },
                  {
                    label: "Function",
                    values: jobfunction
                  },
                  {
                    label: "Status",
                    values: jobstatus
                  }
                ]
              },
            ],
          } as MultiGraphBox<GraphBaseInterval>,
          {
            type: BOX_TYPE.SingleGraphBox,
            metrics: [
              new As400Metrics.Metric('job', 'diskIO_total')
                .getAggrGraph(CHART_TYPE.area, true, 1)
            ],
            uuids: jobs.map(job => job.item_id),
            aggregated: true,
            interval: GRAPH_INTERVAL.month,
            label: 'PID',
            properties: [
              {
                label: "Jobname",
                values: jobname
              },
              {
                label: "User",
                values: job_user
              },
              {
                label: "Type",
                values: jobtype
              },
              {
                label: "Function",
                values: jobfunction
              },
              {
                label: "Status",
                values: jobstatus
              }
            ]
          } as SingleGraphBox
        ],
      });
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
      topSubTabs.push({
        title: 'DISKTOP',
        content: [
          {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Disk Busy"
          } as TextBox,
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new As400Metrics.Metric('asp', 'disk_busy')
                .getAggrGraph(CHART_TYPE.area, true, 1),
            ],
            uuids: asps.map(asp => asp.item_id),
            aggregated: true,
                label: 'ASP',
                properties: [
                  {
                    label: "Disk serial",
                    values: diskserial
                  }
                ]
          } as FourGraphBox,
          {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Disk IO Aggregated"
          } as TextBox,
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new As400Metrics.Metric('asp', 'disk_io_aggreg')
                .getAggrGraph(CHART_TYPE.area, true, 1),
            ],
            uuids: asps.map(asp => asp.item_id),
            aggregated: true,
                label: 'ASP',
                properties: [
                  {
                    label: "Disk serial",
                    values: diskserial
                  }
                ]
          } as FourGraphBox,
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

	      tabs.push({
            title: 'Jobs',
            content: [
              {
                type: BOX_TYPE.FourGraphBox,
                metrics: [
                  new As400Metrics.Metric('server', 'active_threads_in_system')
                    .getGraph(CHART_TYPE.line, false, 0),
                  new As400Metrics.Metric('server', 'jobs_in_system')
                    .getGraph(CHART_TYPE.line, false, 0),
                  new As400Metrics.Metric('server', 'active_jobs_in_system')
                    .getGraph(CHART_TYPE.line, false, 0),
                ],
                uuids: [this.itemId],
                aggregated: false,
              } as FourGraphBox,
            ],
          });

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
      tabs.push({
        title: 'Pool Size',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new As400Metrics.Metric('shrpool', 'size')
                .getAggrGraph(CHART_TYPE.area, true, 1),
            ],
            uuids: spools.map(spool => spool.item_id),
            aggregated: true,
                label: 'Name',
                properties: [
                  {
                    label: "Type",
                    values: pagingoption
                  }
                ]
          } as FourGraphBox,
        ],
      });
      tabs.push({
        title: 'Threads',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new As400Metrics.Metric('shrpool', 'threads')
                .getAggrGraph(CHART_TYPE.area, true, 1),
            ],
            uuids: spools.map(spool => spool.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });
      tabs.push({
        title: 'Faults',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new As400Metrics.Metric('shrpool', 'database_faults')
                .getAggrGraph(CHART_TYPE.area, true, 1),
              new As400Metrics.Metric('shrpool', 'non_database_faults')
                .getAggrGraph(CHART_TYPE.area, true, 1),
            ],
            uuids: spools.map(spool => spool.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });
      tabs.push({
        title: 'Pages',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new As400Metrics.Metric('shrpool', 'database_pages')
                .getAggrGraph(CHART_TYPE.area, true, 1),
              new As400Metrics.Metric('shrpool', 'non_database_pages')
                .getAggrGraph(CHART_TYPE.area, true, 1),
            ],
            uuids: spools.map(spool => spool.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });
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
              metric: new As400Metrics.Metric('asp', 'mem_alloc'),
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
              metric: new As400Metrics.Metric('asp', 'mem_free'),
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

      aspSubTabs.push({
        title: 'ASP Used',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new As400Metrics.Metric('asp', 'mem_alloc')
                .getAggrGraph(CHART_TYPE.area, true, 1),
            ],
            uuids: asps.map(asp => asp.item_id),
            aggregated: true,
          } as FourGraphBox,
          ...predictionUsedBoxes,
        ],
      });
      aspSubTabs.push({
        title: 'ASP Free',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new As400Metrics.Metric('asp', 'mem_free')
                .getAggrGraph(CHART_TYPE.area, true, 1),
            ],
            uuids: asps.map(asp => asp.item_id),
            aggregated: true,
          } as FourGraphBox,
          ...predictionFreeBoxes,
        ],
      });
      aspSubTabs.push({
        title: 'ASP Used %',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new As400Metrics.Metric('asp', 'mem_alloc_perc')
                .getAggrGraph(CHART_TYPE.line, false, 1),
            ],
            uuids: asps.map(asp => asp.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });
      aspSubTabs.push({
        title: 'ASP Data',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new As400Metrics.Metric('asp', 'data_to_memory')
                .getAggrGraph(CHART_TYPE.area, true, -1),
              new As400Metrics.Metric('asp', 'data_from_memory')
                .getAggrGraph(CHART_TYPE.area, true, 1),
            ],
            uuids: asps.map(asp => asp.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });
      aspSubTabs.push({
        title: 'ASP IO',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new As400Metrics.Metric('asp', 'io_to_memory')
                .getAggrGraph(CHART_TYPE.area, true, -1),
              new As400Metrics.Metric('asp', 'io_from_memory')
                .getAggrGraph(CHART_TYPE.area, true, 1),
            ],
            uuids: asps.map(asp => asp.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });
      aspSubTabs.push({
        title: 'ASP Latency',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new As400Metrics.Metric('asp', 'latency_time')
                .getAggrGraph(CHART_TYPE.line, false, 1),
            ],
            uuids: asps.map(asp => asp.item_id),
            aggregated: true,
          } as FourGraphBox,
          {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "DSK SERVICE"
          } as TextBox,
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new As400Metrics.Metric('asp', 'svc_time')
                .getAggrGraph(CHART_TYPE.line, false, 1),
            ],
            uuids: asps.map(asp => asp.item_id),
            aggregated: true,
          } as FourGraphBox,
          {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "DSK WAIT"
          } as TextBox,
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new As400Metrics.Metric('asp', 'wait_time')
                .getAggrGraph(CHART_TYPE.line, false, 1),
            ],
            uuids: asps.map(asp => asp.item_id),
            aggregated: true,
          } as FourGraphBox,
        ],
      });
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
      tabs.push({
        title: 'LAN',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new As400Metrics.Metric('lan', 'total_bytes_recv')
                .getAggrGraph(CHART_TYPE.area, true, -1),
              new As400Metrics.Metric('lan', 'total_bytes_sent')
                .getAggrGraph(CHART_TYPE.area, true, 1)
            ],
            uuids: lans.map(lan => lan.item_id),
            aggregated: true,
          } as FourGraphBox,
          {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Packets IFCB"
          } as TextBox,
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new As400Metrics.Metric('lan', 'total_packets_recv')
                .getAggrGraph(CHART_TYPE.area, true, -1),
              new As400Metrics.Metric('lan', 'total_packets_sent')
                .getAggrGraph(CHART_TYPE.area, true, 1)
            ],
            uuids: lans.map(lan => lan.item_id),
            aggregated: true,
          } as FourGraphBox,
          {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Packets Discarded IFCB"
          } as TextBox,
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new As400Metrics.Metric('lan', 'total_inbound_packets_discarded')
                .getAggrGraph(CHART_TYPE.area, true, -1),
              new As400Metrics.Metric('lan', 'total_outbound_packets_discarded')
                .getAggrGraph(CHART_TYPE.area, true, 1)
            ],
            uuids: lans.map(lan => lan.item_id),
            aggregated: true,
          } as FourGraphBox,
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
    export class As400Metrics {
        static Metric = class extends Metric {
          constructor(subsystem: string, metric: string) {
            super();
            this.metric = metric;

            const definition = MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, HwTypeKey.AS400, subsystem, metric);
            if (definition) {
              Object.assign(this, definition);
            }
          }
          getGraph(type: ChartType, stacked?: boolean, order?: number, color?: string) {
            this.type = type;
            this.stacked = stacked ? stacked : false;
            this.order = order ? order : 0;
            this.color = color ? color : undefined;
            return this;
          }
          getAggrGraph(type: ChartType, stacked?: boolean, order?: number, aggregate?: MetricAggregate) {
            this.type = type;
            this.stacked = stacked ? stacked : false;
            this.order = order ? order : 0;
            this.aggregate = aggregate ? aggregate : METRIC_AGGREGATE.items;
            return this;
          }
        };
      }
}
