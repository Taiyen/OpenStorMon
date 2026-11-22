import { DecodeError, Reader } from './buffer';
import { toNormalizedFlow } from './ie';
import { makeTemplate, readDataSet, TemplateCache, TemplateField } from './templates';
import { DatagramSource, DecodedDatagram, NormalizedFlow } from './types';

const HEADER_LENGTH = 16;
const TEMPLATE_SET = 2;
const OPTIONS_TEMPLATE_SET = 3;
const FIRST_DATA_SET = 256;
const ENTERPRISE_BIT = 0x8000;

function readFieldSpecifiers(r: Reader, count: number): TemplateField[] {
  const fields: TemplateField[] = [];
  for (let i = 0; i < count; i++) {
    const raw = r.u16();
    const length = r.u16();
    const enterprise = raw & ENTERPRISE_BIT ? r.u32() : null;
    fields.push({ id: raw & 0x7fff, enterprise, length });
  }
  return fields;
}

// Template (2) and options template (3) sets; a record with field count 0
// withdraws the template.
function readTemplates(r: Reader, source: string, cache: TemplateCache, isOptions: boolean): void {
  while (r.remaining >= 4) {
    const id = r.u16();
    const count = r.u16();
    if (count === 0) {
      cache.delete(source, id);
      continue;
    }
    if (isOptions) r.skip(2); // scope field count — scope fields are read like any other
    const fields = readFieldSpecifiers(r, count);
    if (id >= FIRST_DATA_SET) cache.set(source, id, makeTemplate(fields, isOptions));
  }
}

// IPFIX (RFC 7011) over UDP.
export function decodeIpfix(msg: Buffer, from: DatagramSource, cache: TemplateCache): DecodedDatagram {
  if (msg.length < HEADER_LENGTH) throw new DecodeError('IPFIX message shorter than its header');
  const messageLength = msg.readUInt16BE(2);
  const r = new Reader(msg, 0, messageLength);
  r.skip(2); // version
  r.skip(2); // length
  r.skip(4); // export time
  r.skip(4); // sequence
  const domainId = r.u32();

  const source = `ipfix|${from.address}:${from.port}|${domainId}`;
  const flows: NormalizedFlow[] = [];

  while (r.remaining >= 4) {
    const setId = r.u16();
    const length = r.u16();
    if (length < 4) break;
    const set = r.sub(length - 4);

    if (setId === TEMPLATE_SET || setId === OPTIONS_TEMPLATE_SET) {
      readTemplates(set, source, cache, setId === OPTIONS_TEMPLATE_SET);
    } else if (setId >= FIRST_DATA_SET) {
      const template = cache.get(source, setId);
      if (!template || template.isOptions) continue; // no template yet (exporter resends it), or options data
      readDataSet(set, template, values => {
        const flow = toNormalizedFlow(values);
        if (flow) flows.push(flow);
      });
    }
  }

  return { protocol: 'ipfix', exporterIp: from.address, flows };
}
