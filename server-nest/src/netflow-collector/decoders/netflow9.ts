import { Reader } from './buffer';
import { toNormalizedFlow } from './ie';
import { makeTemplate, readDataSet, TemplateCache, TemplateField } from './templates';
import { DatagramSource, DecodedDatagram, NormalizedFlow } from './types';

const TEMPLATE_FLOWSET = 0;
const FIRST_DATA_FLOWSET = 256;

function readTemplates(r: Reader, source: string, cache: TemplateCache): void {
  while (r.remaining >= 4) {
    const id = r.u16();
    const count = r.u16();
    const fields: TemplateField[] = [];
    for (let i = 0; i < count; i++) {
      fields.push({ id: r.u16(), enterprise: null, length: r.u16() });
    }
    cache.set(source, id, makeTemplate(fields, false));
  }
}

// NetFlow v9 (RFC 3954). Options templates/data are not needed and skipped.
export function decodeNetflow9(msg: Buffer, from: DatagramSource, cache: TemplateCache): DecodedDatagram {
  const r = new Reader(msg);
  r.skip(2); // version
  r.skip(2); // record count
  r.skip(8); // sysUpTime, unix seconds
  r.skip(4); // sequence
  const sourceId = r.u32();

  const source = `netflow9|${from.address}:${from.port}|${sourceId}`;
  const flows: NormalizedFlow[] = [];

  while (r.remaining >= 4) {
    const setId = r.u16();
    const length = r.u16();
    if (length < 4) break;
    const set = r.sub(length - 4);

    if (setId === TEMPLATE_FLOWSET) {
      readTemplates(set, source, cache);
    } else if (setId >= FIRST_DATA_FLOWSET) {
      const template = cache.get(source, setId);
      if (!template) continue; // data before its template — dropped until the exporter resends it
      readDataSet(set, template, values => {
        const flow = toNormalizedFlow(values);
        if (flow) flows.push(flow);
      });
    }
    // options templates (1) and reserved ids (2-255) are skipped
  }

  return { protocol: 'netflow9', exporterIp: from.address, flows };
}
