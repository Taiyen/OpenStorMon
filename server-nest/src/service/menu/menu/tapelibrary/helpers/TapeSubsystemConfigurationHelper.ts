import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { Unit } from '@xormon/common/subsystemMetricsResponse.dto';
import { Tape } from '../../../../metrics/class/Tape';
import { Table, ITableColumn } from '../../Table';
import { TapeLibraryConfigurationHelper } from './TapeLibraryConfigurationHelper';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { UnitPrefix } from '@xormon/common/pageResponse.dto';

export interface SchemaColumn {
  key: string;
  label: string;
  number?: boolean;
  trim?: boolean;
  unit?: Unit;
  prefix?: UnitPrefix;
  decimal?: number;
  multiplier?: 1024 | 1000;
  defaultPrefix?: UnitPrefix;
  source?: string; // dot-path in data item
  colorFn?: 'percentage' | 'gripperBalance' | 'imbalance' | 'severity';
}

export class TapeSubsystemConfigurationHelper {
  /**
   * Returns configuration schema columns for a given tape hwType and subsystem.
   */
  static getColumns(hwType: HwTypeKey | string, subsystem: string): SchemaColumn[] {
    const hw = (Tape.technology as any)[String(hwType)?.toLowerCase()];
    const conf = hw?.subsystems?.[subsystem]?.configuration;
    if (!conf || typeof conf !== 'object') return [];
    return Object.entries(conf).map(([key, value]: [string, any]) => ({
      key,
      label: value?.label ?? key,
      number: value?.number === true,
      prefix: value?.prefix,
      decimal: value?.decimal,
      multiplier: value?.multiplier,
      defaultPrefix: value?.defaultPrefix,
      trim: value?.trim === true,
      unit: value?.unit,
      source: value?.source || key,
      colorFn: value?.colorFn,
    }));
  }

  /**
   * Returns columns limited and ordered by provided keys
   */
  static getColumnsByKeys(hwType: HwTypeKey | string, subsystem: string, keys: string[]): SchemaColumn[] {
    const all = this.getColumns(hwType, subsystem);
    const byKey = new Map(all.map(c => [c.key, c] as const));
    return keys
      .map(k => byKey.get(k))
      .filter((c): c is SchemaColumn => !!c);
  }

  /**
   * Read view definition (title + keys) from Tape.technology
   */
  static getView(hwType: HwTypeKey | string, subsystem: string, viewName: string): { title: string; keys: string[] } | null {
    const hw = (Tape.technology as any)[String(hwType)?.toLowerCase()];
    const view = hw?.subsystems?.[subsystem]?.views?.[viewName];
    if (!view || !Array.isArray(view.keys)) return null;
    return { title: view.title || viewName, keys: view.keys };
  }

  /**
   * Resolve a value from object by dot-path or direct key
   */
  static resolveValue(obj: any, path: string): any {
    if (!obj || !path) return undefined;
    const parts = path.split('.');
    let cur = obj;
    for (const p of parts) {
      if (cur == null) return undefined;
      cur = cur[p];
    }
    return cur;
  }

  /**
   * Add headers to table based on schema columns (order preserved)
   */
  static addHeaders(table: Table, columns: SchemaColumn[]): void {
    columns.forEach(col => {
      table.addHeader({
        value: col.label,
        property: col.key,
        number: col.number === true,
        unit: col.unit,
        trim: col.trim === true,
        prefix: col.prefix,
        decimal: col.decimal,
        multiplier: col.multiplier,
      });
    });
  }

  /**
   * Build a row for a given data item
   */
  static buildRow(item: any, columns: SchemaColumn[]): ITableColumn[] {
    return columns.map((col, index) => {
      const raw = this.resolveValue(item, col.source || col.key);
      let value: any;
      if (col.unit === UNIT.timestamp) {
        //value = TapeLibraryConfigurationHelper.dateToTimestamp(raw);
        value = raw;
      } else if (Array.isArray(raw)) {
        value = raw.map((v: any) => (v === null || v === undefined ? '' : String(v))).join(', ');
      } else if (typeof raw === 'boolean') {
        value = TapeLibraryConfigurationHelper.booleanToYesNo(raw);
      } else if (col.number) {
        value = Number(raw ?? 0);
      } else {
        value = TapeLibraryConfigurationHelper.getSafeValue(raw);
      }

      let bgColor: string | undefined;
      if (col.number && typeof value === 'number') {
        if (col.colorFn === 'percentage') {
          bgColor = TapeLibraryConfigurationHelper.getPercentageColor(value || 0);
        } else if (col.colorFn === 'gripperBalance') {
          bgColor = TapeLibraryConfigurationHelper.getGripperBalanceColor(value || 0);
        } else if (col.colorFn === 'imbalance') {
          bgColor = TapeLibraryConfigurationHelper.getImbalanceColor(value || 0);
        }
      }
      if (col.colorFn === 'severity') {
        bgColor = TapeLibraryConfigurationHelper.getSeverityColor(String(raw ?? value ?? ''));
      }

      return { order: index, value, bgColor } as ITableColumn;
    });
  }

  /**
   * Build full table from schema and items
   */
  static buildTable(title: string, items: any[], columns: SchemaColumn[]): Table {
    const table = new Table();
    this.addHeaders(table, columns);
    items.forEach(item => table.addRow(this.buildRow(item, columns)));
    return table;
  }
}


