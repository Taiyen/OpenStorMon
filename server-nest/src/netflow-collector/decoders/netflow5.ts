import { ipv4, Reader } from './buffer';
import { DatagramSource, DecodedDatagram, isIcmp, NormalizedFlow } from './types';

// NetFlow v5: fixed 24-byte header + `count` fixed 48-byte IPv4 records, no
// templates.
export function decodeNetflow5(msg: Buffer, from: DatagramSource): DecodedDatagram {
  const r = new Reader(msg);
  r.skip(2); // version
  const count = r.u16();
  r.skip(12); // sysUpTime, unix seconds, unix nanoseconds
  r.skip(4); // flow sequence
  r.skip(2); // engine type, engine id
  // top 2 bits = sampling mode, low 14 bits = interval; scale sampled
  // counters back up to the real traffic
  const sampling = r.u16();
  const interval = sampling & 0x3fff;
  const scale = sampling >> 14 !== 0 && interval > 1 ? interval : 1;

  const flows: NormalizedFlow[] = [];

  for (let i = 0; i < count; i++) {
    const src_ip = ipv4(r.bytes(4));
    const dst_ip = ipv4(r.bytes(4));
    r.skip(4); // next hop
    const input_if = r.u16();
    const output_if = r.u16();
    const packets = r.u32();
    const bytes = r.u32();
    r.skip(8); // first, last (sysUpTime)
    const src_port = r.u16();
    const dst_port = r.u16();
    r.skip(1); // pad
    const tcp_flags = r.u8();
    const protocol = r.u8();
    const tos = r.u8();
    r.skip(8); // src/dst AS, src/dst mask, pad

    const flow: NormalizedFlow = {
      src_ip,
      dst_ip,
      protocol,
      src_port,
      dst_port,
      tcp_flags,
      tos,
      bytes: bytes * scale,
      packets: packets * scale,
      // 0 = interface not known
      input_if: input_if || null,
      output_if: output_if || null,
    };
    if (isIcmp(protocol)) {
      // Cisco convention: type << 8 | code in the destination port
      flow.icmp_type = (dst_port >> 8) & 0xff;
      flow.icmp_code = dst_port & 0xff;
      flow.src_port = null;
      flow.dst_port = null;
    }
    flows.push(flow);
  }

  return { protocol: 'netflow5', exporterIp: from.address, flows };
}
