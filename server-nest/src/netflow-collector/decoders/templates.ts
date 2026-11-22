import { Reader } from './buffer';
import { RecordValues } from './ie';

// IPFIX field length meaning "variable": the record carries a 1-byte length,
// or 255 followed by a 2-byte length.
export const VARIABLE_LENGTH = 0xffff;

// Per exporter source (address:port + source id / observation domain); a
// misbehaving or hostile exporter can't grow the cache beyond this.
const MAX_TEMPLATES_PER_SOURCE = 512;

export interface TemplateField {
  id: number;
  enterprise: number | null;
  length: number;
}

export interface Template {
  fields: TemplateField[];
  isOptions: boolean;
  // smallest possible record size; data set padding is shorter than this
  minLength: number;
}

export function makeTemplate(fields: TemplateField[], isOptions: boolean): Template {
  const minLength = fields.reduce((sum, f) => sum + (f.length === VARIABLE_LENGTH ? 1 : f.length), 0);
  return { fields, isOptions, minLength };
}

export class TemplateCache {
  private sources = new Map<string, Map<number, Template>>();

  set(source: string, id: number, template: Template): void {
    let templates = this.sources.get(source);
    if (!templates) {
      templates = new Map();
      this.sources.set(source, templates);
    }
    if (!templates.has(id) && templates.size >= MAX_TEMPLATES_PER_SOURCE) return;
    templates.set(id, template);
  }

  get(source: string, id: number): Template | undefined {
    return this.sources.get(source)?.get(id);
  }

  delete(source: string, id: number): void {
    this.sources.get(source)?.delete(id);
  }
}

export function readRecord(r: Reader, template: Template): RecordValues {
  const values: RecordValues = new Map();
  for (const f of template.fields) {
    let length = f.length;
    if (length === VARIABLE_LENGTH) {
      length = r.u8();
      if (length === 255) length = r.u16();
    }
    const value = r.bytes(length);
    if (f.enterprise === null && !values.has(f.id)) values.set(f.id, value);
  }
  return values;
}

// All records of a data set; whatever is left shorter than a record is padding.
export function readDataSet(r: Reader, template: Template, onRecord: (values: RecordValues) => void): void {
  if (template.minLength === 0) return;
  while (r.remaining >= template.minLength) {
    onRecord(readRecord(r, template));
  }
}
