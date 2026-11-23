import { CHART_TYPE } from "@const/pageResponse.constants";
import { IOverviewDefinition, ITopology } from "@metrics/Classes";
import { Color } from "@const/color.constants";

export const defaultOverview: IOverviewDefinition = {
  sections: {
    configuration: {
      'System': { keys: ['model', 'version', 'serial', 'up_time'] },
      'Network': { keys: ['ip_address'] },
      'Ports': { keys: ['total_ports', 'isl_ports', 'unused_ports'] },
    },
    healthStatus: true,
  },
  graphs: [
    {
      label: 'Data',
      partialMetrics: [
        { metric: 'bits_data_in', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
        { metric: 'bits_data_out', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
      ],
    },
    {
      label: 'Errors',
      partialMetrics: [
        { metric: 'error_in', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
        { metric: 'error_out', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
      ],
    },
    {
      label: 'Discards',
      partialMetrics: [
        { metric: 'discards_in', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
        { metric: 'discards_out', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
      ],
    },
  ],
  //simpleGraphs: [
  //  { metric: 'bits_data_in', label: 'Data In' },
  //  { metric: 'bits_data_out', label: 'Data Out' },
  //  { metric: 'error_in', label: 'Errors In' },
  //  { metric: 'error_out', label: 'Errors Out' },
  //  { metric: 'discards_in', label: 'Discards In' },
  //  { metric: 'discards_out', label: 'Discards Out' },
  //],
  performanceTable: {
    subsystem: 'physical',
    metrics: ['bits_data_in', 'bits_data_out', 'utilization_in', 'utilization_out', 'error_in', 'error_out', 'discards_in', 'discards_out'],
  }
};

export const defaultTopologies: ITopology = {
  'lan-host': {
    label: 'LAN Switch - Host',
    subsystems: ['device', 'physical']
  },
  'lan': {
    label: 'LAN Switch - Switch',
    subsystems: ['device', 'physical']
  },
};
