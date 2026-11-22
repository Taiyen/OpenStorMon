import { CHART_TYPE } from "@const/pageResponse.constants";
import { ITabsDefinitions } from "@metrics/Classes";
import { Color } from "@const/color.constants";
import { lanMetrics } from './metrics';

export const lanTabs: ITabsDefinitions = {
  totals: {
    data: {
      bits_data_in: {
        label: 'Data In',
        metrics: [
          {
            ...lanMetrics.bits_data_in,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      bits_data_out: {
        label: 'Data Out',
        metrics: [
          {
            ...lanMetrics.bits_data_out,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      data_in: {
        label: 'Data In',
        metrics: [
          {
            ...lanMetrics.data_in,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      data_out: {
        label: 'Data Out',
        metrics: [
          {
            ...lanMetrics.data_out,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      utilization_in: {
        label: 'Data In %',
        metrics: [
          {
            ...lanMetrics.utilization_in,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      utilization_out: {
        label: 'Data Out %',
        metrics: [
          {
            ...lanMetrics.utilization_out,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      sfp_power_in: {
        label: 'SFP Power in',
        metrics: [
          {
            ...lanMetrics.sfp_power_in,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      sfp_power_out: {
        label: 'SFP Power out',
        metrics: [
          {
            ...lanMetrics.sfp_power_out,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    packet: {
      unicast_pkts_in: {
        label: 'Unicast pkts In',
        metrics: [
          {
            ...lanMetrics.unicast_pkts_in,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      unicast_pkts_out: {
        label: 'Unicast pkts Out',
        metrics: [
          {
            ...lanMetrics.unicast_pkts_out,
            type: CHART_TYPE.area,
            stacked: true,
            order: 0,
          },
        ],
      },
      error_in: {
        label: 'Errors In',
        metrics: [
          {
            ...lanMetrics.error_in,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      error_out: {
        label: 'Errors Out',
        metrics: [
          {
            ...lanMetrics.error_out,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      discards_in: {
        label: 'Discards In',
        metrics: [
          {
            ...lanMetrics.discards_in,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
      discards_out: {
        label: 'Discards Out',
        metrics: [
          {
            ...lanMetrics.discards_out,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          },
        ],
      },
    },
    cpumemory: {
      cpu_system: {
        label: 'CPU',
        metrics: [{
          ...lanMetrics.cpu_system,
          type: CHART_TYPE.line,
          stacked: false,
          order: 0,
        }]
      },
      memory_used_percent: {
        label: 'Memory',
        metrics: [{
          ...lanMetrics.memory_used_percent,
          type: CHART_TYPE.line,
          stacked: false,
          order: 0,
        }]
      }
    },
  },
  single: {
    data: {
      bits_data: {
        label: 'Data [b]',
        metrics: [
          {
            ...lanMetrics.bits_data_in,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.metric.read
          },
          {
            ...lanMetrics.bits_data_out,
            type: CHART_TYPE.line,
            stacked: false,
            order: 1,
            color: Color.metric.write
          }
        ],
      },
      data: {
        label: 'Data [B]',
        metrics: [
          {
            ...lanMetrics.data_in,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.metric.read
          },
          {
            ...lanMetrics.data_out,
            type: CHART_TYPE.line,
            stacked: false,
            order: 1,
            color: Color.metric.write
          }
        ],
      },
      utilization: {
        label: 'Data [%]',
        metrics: [
          {
            ...lanMetrics.utilization_in,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.metric.read
          },
          {
            ...lanMetrics.utilization_out,
            type: CHART_TYPE.line,
            stacked: false,
            order: 1,
            color: Color.metric.write
          }
        ],
      },
    },
    packet: {
      packet: {
        label: 'Packet',
        metrics: [
          {
            ...lanMetrics.unicast_pkts_in,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.metric.read
          },
          {
            ...lanMetrics.unicast_pkts_out,
            type: CHART_TYPE.line,
            stacked: false,
            order: 1,
            color: Color.metric.write
          }
        ],
      },
      error: {
        label: 'Error',
        metrics: [
          {
            ...lanMetrics.error_in,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.metric.read
          },
          {
            ...lanMetrics.error_out,
            type: CHART_TYPE.line,
            stacked: false,
            order: 1,
            color: Color.metric.write
          }
        ],
      },
      discards: {
        label: 'Discards',
        metrics: [
          {
            ...lanMetrics.discards_in,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.metric.read
          },
          {
            ...lanMetrics.discards_out,
            type: CHART_TYPE.line,
            stacked: false,
            order: 1,
            color: Color.metric.write
          }
        ],
      },
    },
    sfp_power: {
      sfp_power: {
        label: 'SFP Power',
        metrics: [
          {
            ...lanMetrics.sfp_power_in,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.metric.primary
          },
          {
            ...lanMetrics.sfp_power_out,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.metric.secondary
          },
        ],
      }
    },
  },
};
