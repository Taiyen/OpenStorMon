import { IStorageSubsystem, ITechnologyHwType } from "../../Classes";
import { lanMetrics } from './common/metrics';

export const netflow: ITechnologyHwType<IStorageSubsystem> = {
  label: 'NetFlow',
  subsystems: {
    totals: {
      label: 'Totals',
      // totals/single required by IStorageSubsystem — unused here, same
      // empty-object pattern lanothers.device uses.
      totals: {},
      single: {},
      metrics: {
        bytes: lanMetrics.netflow_bytes,
        packets: lanMetrics.netflow_packets,
        flows: lanMetrics.netflow_flows,
        flows_per_sec: lanMetrics.netflow_flow_rate,
      },
    },
    bandwidth: {
      label: 'Bandwidth',
      totals: {},
      single: {},
      metrics: {
        bits_per_sec: lanMetrics.netflow_bits_per_sec,
        packets_per_sec: lanMetrics.netflow_packet_rate,
      },
    },
    protocol: {
      label: 'Protocol',
      totals: {},
      single: {},
      metrics: {
        bytes: lanMetrics.netflow_bytes,
        packets: lanMetrics.netflow_packets,
        flows: lanMetrics.netflow_flows,
        bits_per_sec: lanMetrics.netflow_bits_per_sec,
        packets_per_sec: lanMetrics.netflow_packet_rate,
      },
    },
    application: {
      label: 'Application',
      totals: {},
      single: {},
      metrics: {
        bytes: lanMetrics.netflow_bytes,
        packets: lanMetrics.netflow_packets,
        flows: lanMetrics.netflow_flows,
        bits_per_sec: lanMetrics.netflow_bits_per_sec,
        packets_per_sec: lanMetrics.netflow_packet_rate,
      },
    },
    qos: {
      label: 'QoS',
      totals: {},
      single: {},
      metrics: {
        bytes: lanMetrics.netflow_bytes,
        packets: lanMetrics.netflow_packets,
        flows: lanMetrics.netflow_flows,
        bits_per_sec: lanMetrics.netflow_bits_per_sec,
        packets_per_sec: lanMetrics.netflow_packet_rate,
      },
    },
    // Not item based — metric definitions for the Source/Destination/
    // Conversation graphs served by TimeseriesRequestDTO.custom.netflow
    // (NetflowTimeseries.ts, netflow_agg_conversations/_talkers/_interfaces).
    conversations: {
      label: 'Conversations',
      totals: {},
      single: {},
      metrics: {
        bits_per_sec: lanMetrics.netflow_bits_per_sec,
        packets_per_sec: lanMetrics.netflow_packet_rate,
        bytes: lanMetrics.netflow_bytes,
        packets: lanMetrics.netflow_packets,
        flows: lanMetrics.netflow_flows,
      },
    },
  },
};
