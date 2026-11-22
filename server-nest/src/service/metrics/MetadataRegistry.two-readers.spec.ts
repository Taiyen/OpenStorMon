// checks the person-facing sentence never leaks collector internals, and the evidence is never trimmed for it
jest.mock('@xormon/config/dataSource', () => ({ getDataSource: jest.fn() }));
jest.mock('@entity/objectItem.entity', () => ({ ObjectItem: class ObjectItem {} }));
jest.mock('@entity/itemRelation.entity', () => ({ ItemRelation: class ItemRelation {} }));
jest.mock('@entity/hwType.entity', () => ({ HwType: class HwType {} }));
jest.mock('@entity/customTable.entity', () => ({ CustomTable: class CustomTable {} }));
jest.mock('../../entity/class.entity', () => ({ Class: class Class {} }));
jest.mock('../../entity/hwType.entity', () => ({ HwType: class HwType {} }));
jest.mock('../../entity/subsystem.entity', () => ({ Subsystem: class Subsystem {} }));
jest.mock('@xormon/service/architecture/Architecture', () => ({
  Architecture: { getClasses: jest.fn(async () => [{ class: 'storage' }, { class: 'virtualization' }, { class: 'tape' }]) },
}));
jest.mock('./Heartbeat', () => ({ Heartbeat: {} }));
jest.mock('./Metric', () => ({ Metric: {} }));
jest.mock('../menu/menu/Top', () => ({}));
jest.mock('./Classes', () => {
  const { Tape } = jest.requireActual('./class/Tape');
  const empty = { technology: {} };
  return {
    Tape,
    Storage: {
      technology: {
        demostor: {
          label: 'Demo Storage',
          subsystems: {
            pool: {
              label: 'Pool',
              metrics: {
                used: { metric: 'used', label: 'Used', unit: 'percent', shortcut: '%' },
              },
              single: {
                perf: {
                  metrics: [
                    { metric: 'read_io', label: 'Read IO', unit: 'io_per_second', shortcut: 'IOPS', defaultPrecision: 2 },
                    { metric: 'used', label: 'Used again on a tab' },
                    { metric: 'odd', label: 'Odd', unit: 'furlongs', shortcut: 'fl' },
                    { metric: 'flat', label: 'Flat', unit: '', shortcut: '' },
                    { metric: 'bare', label: 'Bare' },
                  ],
                },
              },
            },
          },
        },
      },
    },
    Virtualization: {
      technology: {
        power: { label: 'IBM Power', subsystems: { agentstandalone: { label: 'Agent', metrics: {} } } },
      },
    },
    Cloud: empty, Container: empty, Database: empty, San: empty, Lan: empty, Backup: empty, Serversp: empty,
  };
});

import { readFileSync } from 'fs';
import { join } from 'path';
import { ClassKey } from '@const/class.constants';
import { Ibmts4500Device } from '@entity/metrics/ibmts4500/ibmts4500Device.entity';
import { Ibmts4500Drive } from '@entity/metrics/ibmts4500/ibmts4500Drive.entity';
import { Ibmts4500LogicalLibrary } from '@entity/metrics/ibmts4500/ibmts4500Logicallibrary.entity';
import { ColumnTypes, MetadataRegistry, NormalizedMetric, unitStateOf, withheldColumnOf } from './MetadataRegistry';

function typesOf(...schemas: { options: { name: string; columns: Record<string, { type?: unknown }> } }[]): (table: string) => ColumnTypes | undefined {
  const tables = new Map<string, ColumnTypes>();
  for (const schema of schemas) {
    tables.set(schema.options.name, new Map(Object.entries(schema.options.columns).map(([column, options]): [string, unknown] => [column, options.type])));
  }
  return (table) => tables.get(table);
}

function byKey(metrics: NormalizedMetric[]): Record<string, NormalizedMetric> {
  return Object.fromEntries(metrics.map((metric) => [metric.metric, metric]));
}

/** What the TS4500 drive collector writes into the operation property, read from its source. */
function collectorOperations(): { fallback: string; words: string[] } {
  const source = readFileSync(join(__dirname, '../../../microservices/node/src/ibmts4500/configuration/handlers/TS4500DriveHandler.ts'), 'utf8');
  const stored = 'operation: drive.operation || ';
  const at = source.indexOf(stored);
  const fallback = source.slice(at + stored.length).split(',')[0].trim().replace(/'/g, '');
  const table = source.slice(source.indexOf('const operationMap'), source.indexOf('};', source.indexOf('const operationMap')));
  const words = table.split('\n').map((line) => line.trim()).filter((line) => line.startsWith("'")).map((line) => line.split("'")[1]);
  return { fallback, words };
}

beforeEach(() => {
  MetadataRegistry.useSources({ columnTypes: typesOf(Ibmts4500Device as any, Ibmts4500Drive as any, Ibmts4500LogicalLibrary as any) });
});

describe('a withheld column is said to each of its readers', () => {
  it('the person reads a label and a short sentence; the evidence stays whole for whoever changes the definitions', () => {
    const withheld = MetadataRegistry.withheldOf(ClassKey.TAPE, 'ibmts4500', 'drive');
    expect(withheld.map((column) => column.metric).sort()).toEqual(['drive_cartridge_name', 'drive_operation', 'utilization_percent']);
    for (const column of withheld) {
      expect(column.label).toBeTruthy();
      expect(column.said).toBeTruthy();
      expect(column.said).not.toContain(column.metric);
      for (const internal of ['collector', 'MAX', '1024', 'volser']) {
        expect(column.said).not.toContain(internal);
      }
      expect(column.reason.length).toBeGreaterThan(column.said.length);
    }
    const utilization = withheld.find((column) => column.metric === 'utilization_percent');
    expect(utilization.label).toBe('Drive utilization');
    expect(utilization.reason).toContain('The collector sets it from the drive');
  });

  it('counter-example: a definition that gives only the evidence gives no sentence for a person', () => {
    expect(withheldColumnOf('some_column', 'A reason only.')).toEqual({ metric: 'some_column', reason: 'A reason only.', label: null, said: null });
  });
});

describe('an unsettled unit is said to each of its readers', () => {
  it('the person reads that the unit is not confirmed; the note keeps the evidence', () => {
    for (const kind of ['device', 'drive']) {
      const metrics = byKey(MetadataRegistry.metricsOfClass(ClassKey.TAPE, 'ibmts4500', kind));
      expect(metrics.read_max.unit_state).toBe('needs_evidence');
      expect(metrics.read_max.unit_said).toBe('The unit of this value is not confirmed yet.');
      expect(metrics.read_max.unit_note).toContain('1024*1024');
      expect(metrics.mounts_max.unit_said).toBe('The period each count covers is not confirmed yet.');
      expect(metrics.compression_ratio_max.unit_said).toBeNull();
    }
    expect(unitStateOf('terabytes', 'Evidence only.')).toEqual({ unit_state: 'needs_evidence', unit_note: 'Evidence only.', unit_said: null });
  });
});

describe('the drive state lists what the collector stores', () => {
  it('every listed word is one the collector writes, and the word it writes when the library gives none is listed', () => {
    const { fallback, words } = collectorOperations();
    expect(fallback).toBe('unknown');
    const listed = MetadataRegistry.propertyValuesOf(ClassKey.TAPE, 'ibmts4500', 'drive').get('operation');
    for (const entry of listed) {
      expect([...words, fallback]).toContain(entry.value);
    }
    expect(listed.map((entry) => entry.value)).toContain(fallback);
    expect(listed.find((entry) => entry.value === 'unknown').meaning).toContain('not online');
    // docs call this state "null", but the collector actually stores "unknown"
    expect(listed.map((entry) => entry.value)).not.toContain('null');
  });
});
