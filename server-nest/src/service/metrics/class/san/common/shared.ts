import { CHART_TYPE } from "@const/pageResponse.constants";
import { IOverviewDefinition } from "@metrics/Classes";
import { Color } from "@const/color.constants";

export const defaultOverview: IOverviewDefinition = {
  sections: {
    configuration: {
      'System': { keys: ['model', 'version', 'serial', 'days_up', 'chassis_name', 'fabric_name'] },
      'Network': { keys: ['ip_address'] },
      'Ports': { keys: ['total_ports', 'available_ports', 'free_ports', 'unused_ports', 'licensed_ports'] },
    },
    healthStatus: true,
  },
  graphs: [
    {
      label: 'Data',
      partialMetrics: [
        { metric: 'data_in', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
        { metric: 'data_out', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
      ],
    },
    {
      label: 'BB Credits',
      partialMetrics: [
        { metric: 'bb_credits', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary },
      ],
    },
    {
      label: 'Total Errors',
      partialMetrics: [
        { metric: 'total_errors', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary },
      ],
    },
    {
      label: 'CPU',
      partialMetrics: [
        { metric: 'cpu_system', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary },
      ],
    },
    {
      label: 'Memory',
      partialMetrics: [
        { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary },
      ],
    },
  ],
  performanceTable: {
    subsystem: 'sanport',
    metrics: ['data_in', 'data_out', 'utilization_in', 'utilization_out', 'sfp_power_in', 'sfp_power_out'],
  }
};
