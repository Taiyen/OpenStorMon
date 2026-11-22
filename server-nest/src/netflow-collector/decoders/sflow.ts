import { DecodeError, ipv4, ipv6, Reader } from './buffer';
import { PacketInfo, parseEthernet, parseIpv4, parseIpv6 } from './packet';
import { DecodedDatagram, isIcmp, NormalizedFlow } from './types';

// sFlow v5 (sflow.org/sflow_version_5.txt). Data formats are
// enterprise << 12 | format; only standard (enterprise 0) structures are read.
const FLOW_SAMPLE = 1;
const EXPANDED_FLOW_SAMPLE = 3;
const RAW_PACKET_HEADER = 1;
const SAMPLED_IPV4 = 3;
const SAMPLED_IPV6 = 4;
const HEADER_ETHERNET = 1;
const HEADER_IPV4 = 11;
const HEADER_IPV6 = 12;

function readAddress(r: Reader): string {
  const type = r.u32();
  if (type === 1) return ipv4(r.bytes(4));
  if (type === 2) return ipv6(r.bytes(16));
  throw new DecodeError(`unknown sFlow address type ${type}`);
}

// Compact flow sample interface: format in the top 2 bits (0 = ifIndex),
// 0 = unknown.
function compactIfIndex(value: number): number | null {
  const index = value & 0x3fffffff;
  return value >>> 30 === 0 && index !== 0 ? index : null;
}

function expandedIfIndex(format: number, value: number): number | null {
  return format === 0 && value !== 0 ? value : null;
}

function parseHeader(headerProtocol: number, header: Buffer): PacketInfo | null {
  if (headerProtocol === HEADER_ETHERNET) return parseEthernet(header);
  if (headerProtocol === HEADER_IPV4) return parseIpv4(header);
  if (headerProtocol === HEADER_IPV6) return parseIpv6(header);
  return null;
}

// sampled_ipv4 / sampled_ipv6 record — used when there is no parsable raw header
function readSampledIp(r: Reader, v6: boolean): { info: PacketInfo; length: number } {
  const length = r.u32();
  const protocol = r.u32();
  const src_ip = v6 ? ipv6(r.bytes(16)) : ipv4(r.bytes(4));
  const dst_ip = v6 ? ipv6(r.bytes(16)) : ipv4(r.bytes(4));
  const src_port = r.u32();
  const dst_port = r.u32();
  const tcp_flags = r.u32();
  const tos = r.u32(); // IPv4 ToS / IPv6 priority
  // sampled_ip defines ports for TCP/UDP only; ICMP type/code is unknown here
  const info: PacketInfo = isIcmp(protocol)
    ? { src_ip, dst_ip, protocol, tos, src_port: null, dst_port: null, tcp_flags: null, icmp_type: 0, icmp_code: 0 }
    : { src_ip, dst_ip, protocol, tos, src_port, dst_port, tcp_flags: protocol === 6 ? tcp_flags : null };
  return { info, length };
}

// One flow sample = one sampled packet, standing for `sampling_rate` packets:
// bytes = frame length x rate, packets = rate.
function readFlowSample(r: Reader, expanded: boolean): NormalizedFlow | null {
  r.skip(4); // sequence
  r.skip(expanded ? 8 : 4); // source id
  const rate = Math.max(1, r.u32());
  r.skip(8); // sample pool, drops
  const input_if = expanded ? expandedIfIndex(r.u32(), r.u32()) : compactIfIndex(r.u32());
  const output_if = expanded ? expandedIfIndex(r.u32(), r.u32()) : compactIfIndex(r.u32());

  let raw: { info: PacketInfo; length: number } | null = null;
  let sampled: { info: PacketInfo; length: number } | null = null;
  const records = r.u32();
  for (let i = 0; i < records; i++) {
    const format = r.u32();
    const rec = r.sub(r.u32());
    if (format >>> 12 !== 0) continue;
    switch (format & 0xfff) {
      case RAW_PACKET_HEADER: {
        const headerProtocol = rec.u32();
        const frameLength = rec.u32();
        rec.skip(4); // stripped
        const info = parseHeader(headerProtocol, rec.bytes(rec.u32()));
        if (info) raw = { info, length: frameLength };
        break;
      }
      case SAMPLED_IPV4:
        sampled = readSampledIp(rec, false);
        break;
      case SAMPLED_IPV6:
        sampled = readSampledIp(rec, true);
        break;
    }
  }

  const packet = raw ?? sampled;
  if (!packet) return null;
  return {
    ...packet.info,
    bytes: packet.length * rate,
    packets: rate,
    input_if,
    output_if,
  };
}

// Exporter = the agent address in the datagram, not the UDP source. Counter
// samples and vendor formats are skipped.
export function decodeSflow(msg: Buffer): DecodedDatagram {
  const r = new Reader(msg);
  const version = r.u32();
  if (version !== 5) throw new DecodeError(`unsupported sFlow version ${version}`);
  const exporterIp = readAddress(r);
  r.skip(12); // sub-agent id, sequence, uptime
  const samples = r.u32();

  const flows: NormalizedFlow[] = [];
  for (let i = 0; i < samples; i++) {
    const format = r.u32();
    const sample = r.sub(r.u32());
    if (format >>> 12 !== 0) continue;
    const kind = format & 0xfff;
    if (kind === FLOW_SAMPLE || kind === EXPANDED_FLOW_SAMPLE) {
      const flow = readFlowSample(sample, kind === EXPANDED_FLOW_SAMPLE);
      if (flow) flows.push(flow);
    }
  }
  return { protocol: 'sflow', exporterIp, flows };
}
