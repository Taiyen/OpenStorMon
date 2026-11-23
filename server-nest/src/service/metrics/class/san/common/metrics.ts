import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";
import { IMetrics } from "@metrics/Classes";
import { metricTypes } from "@metrics/Definitions";

export const sanMetrics: IMetrics = {
  data_in: {
    ...metricTypes.throughput,
    metric: 'data_in',
    label: 'Data in',
    customGroupLabel: 'Data in [B]'
  },
  data_out: {
    ...metricTypes.throughput,
    metric: 'data_out',
    label: 'Data out',
    customGroupLabel: 'Data out [B]'
  },
  bits_data_in: {
    ...metricTypes.throughput_lan,
    metric: 'bits_data_in',
    label: 'Data in',
    customGroupLabel: 'Data in [b]'
  },
  bits_data_out: {
    ...metricTypes.throughput_lan,
    metric: 'bits_data_out',
    label: 'Data out',
    customGroupLabel: 'Data out [b]'
  },
  utilization_in: {
    ...metricTypes.percent,
    metric: 'utilization_in',
    label: 'Data in',
    customGroupLabel: 'Data in [%]',
  },
  utilization_out: {
    ...metricTypes.percent,
    metric: 'utilization_out',
    label: 'Data out',
    customGroupLabel: 'Data out [%]',
  },
  frames_in: {
    ...metricTypes.frames_per_second,
    metric: 'frames_in',
    label: 'Frames in',
  },
  frames_out: {
    ...metricTypes.frames_per_second,
    metric: 'frames_out',
    label: 'Frames out',
  },
  bb_credits: {
    ...metricTypes.bb_credits,
    metric: 'bb_credits',
    label: 'BBCredits',
  },
  crc_errors: {
    metric: 'crc_errors',
    label: 'CRC errors',
    unit: UNIT.crc_errors,
    shortcut: SHORTCUT.crc_errors,
    defaultPrecision: 2,
  },
  link_fail: {
    metric: 'link_fail',
    label: 'Link Failures',
    unit: UNIT.link_fail,
    shortcut: SHORTCUT.link_fail,
    defaultPrecision: 2,
  },
  loss_sync: {
    metric: 'loss_sync',
    label: 'Synchronization Loss',
    unit: UNIT.loss_sync,
    shortcut: SHORTCUT.loss_sync,
    defaultPrecision: 2,
  },
  pcs_errors: {
    metric: 'pcs_errors',
    label: 'PCS Errors',
    unit: UNIT.pcs_errors,
    shortcut: SHORTCUT.pcs_errors,
    defaultPrecision: 2,
  },
  enc_out: {
    metric: 'enc_out',
    label: 'Encoding Errors',
    unit: UNIT.enc_out,
    shortcut: SHORTCUT.enc_out,
    defaultPrecision: 2,
  },
  disc_c3: {
    metric: 'disc_c3',
    label: 'Disc C3 Frames',
    unit: UNIT.disc_c3,
    shortcut: SHORTCUT.disc_c3,
    defaultPrecision: 2,
  },
  sfp_power_out: {
    ...metricTypes.sfp_power,
    metric: 'sfp_power_out',
    label: 'SFP Power out',
  },
  sfp_power_in: {
    ...metricTypes.sfp_power,
    metric: 'sfp_power_in',
    label: 'SFP Power in',
  },
  remote_sfp_power_out: {
    ...metricTypes.sfp_power,
    metric: 'remote_sfp_power_out',
    label: 'Remote SFP Power out',
  },
  remote_sfp_power_in: {
    ...metricTypes.sfp_power,
    metric: 'remote_sfp_power_in',
    label: 'Remote SFP Power in',
  },
  sfp_temperature: {
    ...metricTypes.temperature,
    metric: 'sfp_temperature',
    label: 'SFP Temperature',
  },
  remote_sfp_temperature: {
    ...metricTypes.temperature,
    metric: 'remote_sfp_temperature',
    label: 'Remote SFP Temperature',
  },
  sfp_voltage: {
    ...metricTypes.voltage,
    metric: 'sfp_voltage',
    label: 'SFP Voltage',
  },
  remote_sfp_voltage: {
    ...metricTypes.voltage,
    metric: 'remote_sfp_voltage',
    label: 'Remote SFP Voltage',
  },
  cpu_system: {
    ...metricTypes.percent,
    metric: 'cpu_system',
    label: 'CPU Usage',
  },
  memory_used: {
    ...metricTypes.memory,
    metric: 'memory_used',
    label: 'Memory Usage',
  },
  memory_used_percent: {
    ...metricTypes.percent,
    metric: 'memory_used_percent',
    label: 'Memory Usage',
  },
  flash_memory_used_percent: {
    ...metricTypes.percent,
    metric: 'flash_memory_used_percent',
    label: 'Flash Memory Usage',
  },
  total_errors: {
    metric: 'total_errors',
    label: 'Total errors',
    unit: UNIT.total_errors,
    shortcut: SHORTCUT.total_errors,
    defaultPrecision: 2,
  },
};
