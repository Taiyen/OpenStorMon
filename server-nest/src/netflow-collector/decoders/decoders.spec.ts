import { DecodeError, ipv6 } from './buffer';
import { decodeIpfix } from './ipfix';
import { decodeNetflow5 } from './netflow5';
import { decodeNetflow9 } from './netflow9';
import { decodeSflow } from './sflow';
import { TemplateCache } from './templates';

const u8 = (n: number) => Buffer.from([n]);
const u16 = (n: number) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; };
const u64 = (n: number) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; };
const ip4 = (s: string) => Buffer.from(s.split('.').map(Number));
const cat = (...parts: Buffer[]) => Buffer.concat(parts);
const pad4 = (b: Buffer) => cat(b, Buffer.alloc((4 - (b.length % 4)) % 4));
// NetFlow v9 flowset / IPFIX set: id + length (incl. this 4-byte header) + body
const set = (id: number, body: Buffer) => cat(u16(id), u16(body.length + 4), body);

const FROM = { address: '10.0.0.1', port: 50000 };

describe('ipv6()', () => {
  it.each([
    ['20010db8000000000000000000000001', '2001:db8::1'],
    ['00000000000000000000000000000001', '::1'],
    ['00000000000000000000000000000000', '::'],
    ['fe800000000000010000000000000001', 'fe80:0:0:1::1'],
    ['20010db8000100010001000100010001', '2001:db8:1:1:1:1:1:1'],
  ])('%s -> %s', (hex, text) => {
    expect(ipv6(Buffer.from(hex, 'hex'))).toBe(text);
  });
});

describe('NetFlow v5', () => {
  const UPTIME = 600_000;
  const UNIX = 1_700_000_000;
  const header = (count: number, sampling = 0) =>
    cat(u16(5), u16(count), u32(UPTIME), u32(UNIX), u32(0), u32(1), u8(0), u8(0), u16(sampling));
  const record = (protocol: number, dport: number) => cat(
    ip4('192.168.1.10'), ip4('10.1.2.3'), ip4('0.0.0.0'), u16(5), u16(0),
    u32(3), u32(1500), u32(590_000), u32(595_000), u16(51000), u16(dport),
    u8(0), u8(0x18), u8(protocol), u8(0xb8), u16(0), u16(0), u8(24), u8(24), u16(0));

  it('decodes fixed records', () => {
    const { protocol, flows } = decodeNetflow5(cat(header(2), record(6, 443), record(17, 53)), FROM);

    expect(protocol).toBe('netflow5');
    expect(flows).toHaveLength(2);
    expect(flows[0]).toMatchObject({
      src_ip: '192.168.1.10', dst_ip: '10.1.2.3', protocol: 6, src_port: 51000, dst_port: 443,
      tcp_flags: 0x18, tos: 0xb8, bytes: 1500, packets: 3, input_if: 5, output_if: null,
    });
    expect(flows[1]).toMatchObject({ protocol: 17, dst_port: 53 });
  });

  it('scales sampled counters and reads ICMP from the destination port', () => {
    const [flow] = decodeNetflow5(cat(header(1, (1 << 14) | 100), record(1, 0x0800)), FROM).flows;
    expect(flow).toMatchObject({ bytes: 150_000, packets: 300, src_port: null, dst_port: null, icmp_type: 8, icmp_code: 0 });
  });

  it('rejects a datagram shorter than its record count', () => {
    expect(() => decodeNetflow5(cat(header(2), record(6, 443)), FROM)).toThrow(DecodeError);
  });
});

describe('NetFlow v9', () => {
  const UPTIME = 600_000;
  const UNIX = 1_700_000_000;
  const header = (sourceId = 1) => cat(u16(9), u16(1), u32(UPTIME), u32(UNIX), u32(1), u32(sourceId));

  // src, dst, protocol, sport, dport, bytes, packets, first, last, tos, in, out
  const v4Template = set(0, cat(u16(256), u16(12),
    u16(8), u16(4), u16(12), u16(4), u16(4), u16(1), u16(7), u16(2), u16(11), u16(2),
    u16(1), u16(4), u16(2), u16(4), u16(22), u16(4), u16(21), u16(4), u16(5), u16(1), u16(10), u16(2), u16(14), u16(2)));
  const v4Record = (protocol: number, dport: number) => cat(
    ip4('192.168.1.10'), ip4('10.1.2.3'), u8(protocol), u16(51000), u16(dport),
    u32(1500), u32(3), u32(590_000), u32(595_000), u8(0xb8), u16(5), u16(7));

  it('decodes a template and data in one packet', () => {
    const msg = cat(header(), v4Template, set(256, cat(v4Record(6, 443), Buffer.alloc(2))));
    const { protocol, exporterIp, flows } = decodeNetflow9(msg, FROM, new TemplateCache());

    expect(protocol).toBe('netflow9');
    expect(exporterIp).toBe('10.0.0.1');
    expect(flows).toHaveLength(1);
    expect(flows[0]).toMatchObject({
      src_ip: '192.168.1.10', dst_ip: '10.1.2.3', protocol: 6, src_port: 51000, dst_port: 443,
      bytes: 1500, packets: 3, tos: 0xb8, input_if: 5, output_if: 7,
    });
  });

  it('keeps templates per exporter source', () => {
    const cache = new TemplateCache();
    decodeNetflow9(cat(header(), v4Template), FROM, cache);
    const data = cat(header(), set(256, v4Record(17, 53)));

    expect(decodeNetflow9(data, FROM, cache).flows).toHaveLength(1);
    expect(decodeNetflow9(data, { ...FROM, port: 50001 }, cache).flows).toHaveLength(0);
    expect(decodeNetflow9(cat(header(2), set(256, v4Record(17, 53))), FROM, cache).flows).toHaveLength(0);
  });

  it('reads the ICMP type/code from the destination port', () => {
    const msg = cat(header(), v4Template, set(256, v4Record(1, 0x0303)));
    const [flow] = decodeNetflow9(msg, FROM, new TemplateCache()).flows;
    expect(flow).toMatchObject({ protocol: 1, src_port: null, dst_port: null, icmp_type: 3, icmp_code: 3 });
  });

  it('decodes IPv6 records', () => {
    const template = set(0, cat(u16(300), u16(4), u16(27), u16(16), u16(28), u16(16), u16(4), u16(1), u16(1), u16(4)));
    const record = cat(Buffer.from('20010db8000000000000000000000001', 'hex'),
      Buffer.from('20010db8000000000000000000000002', 'hex'), u8(17), u32(800));
    const [flow] = decodeNetflow9(cat(header(), template, set(300, record)), FROM, new TemplateCache()).flows;
    expect(flow).toMatchObject({ src_ip: '2001:db8::1', dst_ip: '2001:db8::2', protocol: 17, bytes: 800, packets: 0 });
  });

  it('rejects a truncated datagram', () => {
    const msg = cat(header(), v4Template, set(256, v4Record(6, 443)));
    expect(() => decodeNetflow9(msg.subarray(0, msg.length - 5), FROM, new TemplateCache())).toThrow(DecodeError);
  });
});

describe('IPFIX', () => {
  const message = (domain: number, ...sets: Buffer[]) => {
    const body = cat(...sets);
    return cat(u16(10), u16(16 + body.length), u32(1_700_000_000), u32(1), u32(domain), body);
  };

  // src, dst, protocol, sport, dport, octetDelta(8), packetDelta(8),
  // flowStart/EndMilliseconds, enterprise field, variable-length interfaceName
  const template = set(2, cat(u16(256), u16(11),
    u16(8), u16(4), u16(12), u16(4), u16(4), u16(1), u16(7), u16(2), u16(11), u16(2),
    u16(1), u16(8), u16(2), u16(8), u16(152), u16(8), u16(153), u16(8),
    u16(0x8000 | 1), u16(4), u32(9),
    u16(82), u16(0xffff)));
  const record = cat(ip4('172.16.0.5'), ip4('8.8.8.8'), u8(17), u16(40000), u16(53),
    u64(5_000_000_000), u64(12), u64(1_700_000_100_000), u64(1_700_000_101_500),
    u32(0xdeadbeef), u8(4), Buffer.from('eth0'));

  it('decodes enterprise and variable-length fields', () => {
    const { protocol, flows } = decodeIpfix(message(7, template, set(256, record)), FROM, new TemplateCache());

    expect(protocol).toBe('ipfix');
    expect(flows).toHaveLength(1);
    expect(flows[0]).toMatchObject({
      src_ip: '172.16.0.5', dst_ip: '8.8.8.8', protocol: 17, src_port: 40000, dst_port: 53,
      bytes: 5_000_000_000, packets: 12,
    });
  });

  it('skips options data', () => {
    const options = set(3, cat(u16(257), u16(2), u16(1), u16(149), u16(4), u16(160), u16(8)));
    const msg = message(7, options, set(257, cat(u32(7), u64(1_699_999_000_000))));
    expect(decodeIpfix(msg, FROM, new TemplateCache()).flows).toHaveLength(0);
  });

  it('drops data that arrives before its template, and withdrawn templates', () => {
    const cache = new TemplateCache();
    expect(decodeIpfix(message(7, set(256, record)), FROM, cache).flows).toHaveLength(0);

    decodeIpfix(message(7, template), FROM, cache);
    expect(decodeIpfix(message(7, set(256, record)), FROM, cache).flows).toHaveLength(1);

    decodeIpfix(message(7, set(2, cat(u16(256), u16(0)))), FROM, cache);
    expect(decodeIpfix(message(7, set(256, record)), FROM, cache).flows).toHaveLength(0);
  });

  it('rejects a message longer than the datagram', () => {
    const msg = message(7, template, set(256, record));
    expect(() => decodeIpfix(msg.subarray(0, msg.length - 1), FROM, new TemplateCache())).toThrow(DecodeError);
  });
});

describe('sFlow v5', () => {
  const datagram = (...samples: Buffer[]) =>
    cat(u32(5), u32(1), ip4('10.9.9.9'), u32(0), u32(1), u32(1000), u32(samples.length), ...samples);
  const sample = (format: number, body: Buffer) => cat(u32(format), u32(body.length), body);
  const record = (format: number, body: Buffer) => cat(u32(format), u32(body.length), body);
  const rawHeader = (frameLength: number, header: Buffer) =>
    record(1, cat(u32(1), u32(frameLength), u32(4), u32(header.length), pad4(header)));

  const ethernet = (etherType: number, payload: Buffer, vlan = false) =>
    cat(Buffer.alloc(12), vlan ? cat(u16(0x8100), u16(100)) : Buffer.alloc(0), u16(etherType), payload);
  const ipv4Tcp = cat(
    u8(0x45), u8(0xb8), u16(1500), u16(0), u16(0), u8(64), u8(6), u16(0), ip4('192.168.5.5'), ip4('1.1.1.1'),
    u16(443), u16(51000), u32(0), u32(0), u8(0x50), u8(0x18));
  const ipv6Udp = cat(
    u8(0x60), u8(0x00), u16(0), u16(8), u8(17), u8(64),
    Buffer.from('20010db8000000000000000000000010', 'hex'), Buffer.from('20010db8000000000000000000000020', 'hex'),
    u16(5353), u16(5353), u16(8), u16(0));

  it('decodes a flow sample with an Ethernet/IPv4/TCP header', () => {
    const body = cat(u32(1), u32(0), u32(100), u32(0), u32(0), u32(5), u32(7), u32(1), rawHeader(1500, ethernet(0x0800, ipv4Tcp)));
    const { protocol, exporterIp, flows } = decodeSflow(datagram(sample(1, body)));

    expect(protocol).toBe('sflow');
    expect(exporterIp).toBe('10.9.9.9');
    expect(flows).toEqual([expect.objectContaining({
      src_ip: '192.168.5.5', dst_ip: '1.1.1.1', protocol: 6, src_port: 443, dst_port: 51000, tcp_flags: 0x18,
      tos: 0xb8, bytes: 150_000, packets: 100, input_if: 5, output_if: 7,
    })]);
  });

  it('decodes an expanded flow sample with a VLAN-tagged IPv6/UDP header', () => {
    const body = cat(u32(1), u32(0), u32(3), u32(512), u32(0), u32(0), u32(0), u32(3), u32(0), u32(4),
      u32(1), rawHeader(90, ethernet(0x86dd, ipv6Udp, true)));
    const [flow] = decodeSflow(datagram(sample(3, body))).flows;
    expect(flow).toMatchObject({
      src_ip: '2001:db8::10', dst_ip: '2001:db8::20', protocol: 17, src_port: 5353, dst_port: 5353,
      bytes: 90 * 512, packets: 512, input_if: 3, output_if: 4,
    });
  });

  it('falls back to a sampled IPv4 record and skips counter samples', () => {
    const sampledIpv4 = record(3, cat(u32(60), u32(1), ip4('10.1.1.1'), ip4('10.2.2.2'), u32(8), u32(0), u32(0), u32(0)));
    const flowSample = sample(1, cat(u32(1), u32(0), u32(10), u32(0), u32(0), u32(0), u32(0), u32(1), sampledIpv4));
    const counterSample = sample(2, Buffer.alloc(16));
    const flows = decodeSflow(datagram(counterSample, flowSample)).flows;

    expect(flows).toEqual([expect.objectContaining({
      src_ip: '10.1.1.1', dst_ip: '10.2.2.2', protocol: 1, icmp_type: 0, icmp_code: 0,
      src_port: null, dst_port: null, bytes: 600, packets: 10, input_if: null, output_if: null,
    })]);
  });

  it('rejects a truncated datagram', () => {
    const body = cat(u32(1), u32(0), u32(100), u32(0), u32(0), u32(5), u32(7), u32(1), rawHeader(1500, ethernet(0x0800, ipv4Tcp)));
    const msg = datagram(sample(1, body));
    expect(() => decodeSflow(msg.subarray(0, msg.length - 8))).toThrow(DecodeError);
  });
});
