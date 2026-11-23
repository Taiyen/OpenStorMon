import { ipv4, ipv6, uint } from './buffer';
import { isIcmp, NormalizedFlow } from './types';

// Information Element ids — NetFlow v9 field types and IPFIX IANA IEs share
// the numbering for everything used here.
export const IE = {
  octetDeltaCount: 1,
  packetDeltaCount: 2,
  protocolIdentifier: 4,
  ipClassOfService: 5,
  tcpControlBits: 6,
  sourceTransportPort: 7,
  sourceIPv4Address: 8,
  ingressInterface: 10,
  destinationTransportPort: 11,
  destinationIPv4Address: 12,
  egressInterface: 14,
  sourceIPv6Address: 27,
  destinationIPv6Address: 28,
  icmpTypeCodeIPv4: 32,
  octetTotalCount: 85,
  packetTotalCount: 86,
  icmpTypeCodeIPv6: 139,
} as const;

// Values of one data record by IE id (enterprise-specific fields dropped).
export type RecordValues = Map<number, Buffer>;

export function toNormalizedFlow(v: RecordValues): NormalizedFlow | null {
  const src4 = v.get(IE.sourceIPv4Address);
  const dst4 = v.get(IE.destinationIPv4Address);
  const src6 = v.get(IE.sourceIPv6Address);
  const dst6 = v.get(IE.destinationIPv6Address);

  let src_ip: string, dst_ip: string;
  if (src4?.length === 4 && dst4?.length === 4) {
    src_ip = ipv4(src4);
    dst_ip = ipv4(dst4);
  } else if (src6?.length === 16 && dst6?.length === 16) {
    src_ip = ipv6(src6);
    dst_ip = ipv6(dst6);
  } else {
    return null;
  }

  const protocol = uint(v.get(IE.protocolIdentifier));
  const src_port = uint(v.get(IE.sourceTransportPort));
  const dst_port = uint(v.get(IE.destinationTransportPort));

  const flow: NormalizedFlow = {
    src_ip,
    dst_ip,
    protocol,
    src_port,
    dst_port,
    tcp_flags: uint(v.get(IE.tcpControlBits)),
    tos: uint(v.get(IE.ipClassOfService)),
    bytes: uint(v.get(IE.octetDeltaCount)) ?? uint(v.get(IE.octetTotalCount)) ?? 0,
    packets: uint(v.get(IE.packetDeltaCount)) ?? uint(v.get(IE.packetTotalCount)) ?? 0,
    input_if: uint(v.get(IE.ingressInterface)),
    output_if: uint(v.get(IE.egressInterface)),
  };

  if (isIcmp(protocol)) {
    // icmpTypeCode IE when present, otherwise the Cisco convention of
    // type << 8 | code in the destination port.
    const typeCode = uint(v.get(protocol === 58 ? IE.icmpTypeCodeIPv6 : IE.icmpTypeCodeIPv4)) ?? dst_port ?? 0;
    flow.icmp_type = (typeCode >> 8) & 0xff;
    flow.icmp_code = typeCode & 0xff;
    flow.src_port = null;
    flow.dst_port = null;
  }

  return flow;
}
