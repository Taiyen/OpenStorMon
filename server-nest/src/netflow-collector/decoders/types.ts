export type FlowProtocol = 'netflow5' | 'netflow9' | 'ipfix' | 'sflow';

// One flow record of any supported protocol, in the shape the collector
// buffers. Addresses are IPv4 dotted or IPv6 text. For ICMP/ICMPv6 the ports
// are null and icmp_type/icmp_code are set instead.
export interface NormalizedFlow {
  src_ip: string;
  dst_ip: string;
  protocol: number | null;
  src_port: number | null;
  dst_port: number | null;
  icmp_type?: number;
  icmp_code?: number;
  tcp_flags: number | null;
  // whole IPv4 ToS / IPv6 traffic class byte (DSCP = tos >> 2)
  tos: number | null;
  bytes: number;
  packets: number;
  input_if: number | null;
  output_if: number | null;
}

export interface DecodedDatagram {
  protocol: FlowProtocol;
  exporterIp: string;
  flows: NormalizedFlow[];
}

export interface DatagramSource {
  address: string;
  port: number;
}

export function isIcmp(protocol: number | null): boolean {
  return protocol === 1 || protocol === 58;
}
