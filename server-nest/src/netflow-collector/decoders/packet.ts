import { DecodeError, ipv4, ipv6, Reader } from './buffer';
import { isIcmp } from './types';

// Addressing of one sampled packet, parsed from its (possibly truncated)
// header bytes as sFlow ships them.
export interface PacketInfo {
  src_ip: string;
  dst_ip: string;
  protocol: number;
  tos: number;
  src_port: number | null;
  dst_port: number | null;
  tcp_flags: number | null;
  icmp_type?: number;
  icmp_code?: number;
}

const ETHERTYPE_IPV4 = 0x0800;
const ETHERTYPE_IPV6 = 0x86dd;
const VLAN_ETHERTYPES = new Set([0x8100, 0x88a8, 0x9100]);
// hop-by-hop, routing, destination options: next header + length in 8-byte units
const IPV6_EXTENSION_HEADERS = new Set([0, 43, 60]);
const IPV6_FRAGMENT = 44;
const MAX_IPV6_EXTENSIONS = 8;

function withPorts(protocol: number): Pick<PacketInfo, 'src_port' | 'dst_port' | 'tcp_flags' | 'icmp_type' | 'icmp_code'> {
  return isIcmp(protocol)
    ? { src_port: null, dst_port: null, tcp_flags: null, icmp_type: 0, icmp_code: 0 }
    : { src_port: null, dst_port: null, tcp_flags: null };
}

// Ports / TCP flags / ICMP type+code; a header cut short keeps what was read.
function readTransport(info: PacketInfo, r: Reader | null): PacketInfo {
  if (!r) return info;
  try {
    if (info.protocol === 6 || info.protocol === 17 || info.protocol === 132) {
      info.src_port = r.u16();
      info.dst_port = r.u16();
      if (info.protocol === 6) {
        r.skip(9); // sequence, acknowledgment, data offset
        info.tcp_flags = r.u8();
      }
    } else if (isIcmp(info.protocol)) {
      info.icmp_type = r.u8();
      info.icmp_code = r.u8();
    }
  } catch (err) {
    if (!(err instanceof DecodeError)) throw err;
  }
  return info;
}

export function parseIpv4(b: Buffer): PacketInfo | null {
  try {
    const r = new Reader(b);
    const versionIhl = r.u8();
    const headerLength = (versionIhl & 0x0f) * 4;
    if (versionIhl >> 4 !== 4 || headerLength < 20) return null;
    const tos = r.u8();
    r.skip(4); // total length, identification
    const fragmentOffset = r.u16() & 0x1fff;
    r.skip(1); // TTL
    const protocol = r.u8();
    r.skip(2); // checksum
    const src_ip = ipv4(r.bytes(4));
    const dst_ip = ipv4(r.bytes(4));
    const info: PacketInfo = { src_ip, dst_ip, protocol, tos, ...withPorts(protocol) };
    // only the first fragment carries the transport header
    if (fragmentOffset !== 0 || r.remaining < headerLength - 20) return info;
    r.skip(headerLength - 20);
    return readTransport(info, r);
  } catch (err) {
    if (err instanceof DecodeError) return null;
    throw err;
  }
}

function readIpv6Fixed(r: Reader): { info: PacketInfo; next: number } | null {
  try {
    const b0 = r.u8();
    const b1 = r.u8();
    if (b0 >> 4 !== 6) return null;
    const tos = ((b0 & 0x0f) << 4) | (b1 >> 4);
    r.skip(4); // flow label rest, payload length
    const next = r.u8();
    r.skip(1); // hop limit
    const src_ip = ipv6(r.bytes(16));
    const dst_ip = ipv6(r.bytes(16));
    return { info: { src_ip, dst_ip, protocol: next, tos, ...withPorts(next) }, next };
  } catch (err) {
    if (err instanceof DecodeError) return null;
    throw err;
  }
}

export function parseIpv6(b: Buffer): PacketInfo | null {
  const r = new Reader(b);
  const fixed = readIpv6Fixed(r);
  if (!fixed) return null;
  const { info } = fixed;
  let next = fixed.next;

  // Walk extension headers to the transport protocol; a truncated chain
  // keeps the addresses with the protocol reached so far.
  try {
    for (let i = 0; i < MAX_IPV6_EXTENSIONS; i++) {
      if (IPV6_EXTENSION_HEADERS.has(next)) {
        const nextHeader = r.u8();
        const length = r.u8();
        r.skip(length * 8 + 6);
        next = nextHeader;
      } else if (next === IPV6_FRAGMENT) {
        const nextHeader = r.u8();
        r.skip(1);
        const fragmentOffset = r.u16() >> 3;
        r.skip(4);
        next = nextHeader;
        if (fragmentOffset !== 0) return { ...info, protocol: next, ...withPorts(next) };
      } else {
        break;
      }
    }
  } catch (err) {
    if (err instanceof DecodeError) return { ...info, protocol: next, ...withPorts(next) };
    throw err;
  }
  return readTransport({ ...info, protocol: next, ...withPorts(next) }, r);
}

export function parseEthernet(b: Buffer): PacketInfo | null {
  try {
    const r = new Reader(b);
    r.skip(12); // destination + source MAC
    let etherType = r.u16();
    for (let i = 0; i < 2 && VLAN_ETHERTYPES.has(etherType); i++) {
      r.skip(2); // tag control
      etherType = r.u16();
    }
    const payload = r.bytes(r.remaining);
    if (etherType === ETHERTYPE_IPV4) return parseIpv4(payload);
    if (etherType === ETHERTYPE_IPV6) return parseIpv6(payload);
    return null;
  } catch (err) {
    if (err instanceof DecodeError) return null;
    throw err;
  }
}
