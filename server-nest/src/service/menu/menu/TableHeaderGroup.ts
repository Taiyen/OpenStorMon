import {BOX_TYPE} from '@xormon/common/constants/pageResponse.constants';
import {
  SavingsConfig,
  TableCell,
  TableContentRequest,
  TableGroup as TGroup,
  TableGroupHeader,
  TableHeaderGroupBox,
  TableStyleClass,
  UnitPrefix
} from '@xormon/common/pageResponse.dto';
import {ITableColumn} from './Table';
import {TableBase} from './TableBase';
import {Unit} from '@xormon/common/subsystemMetricsResponse.dto';
import {SHORTCUT} from '@xormon/common/constants/subsystemMetricsResponse.constants';


class HeaderDefinition {
  /** Label of the column */
  value: string;
  wrappedValue?: string;
  headerIndex?: number;
  styleClass?: TableStyleClass;
  /** Group id of the column */
  group?: string;
  number?: boolean;
  shortcut?: string;
  unit?: Unit;
  prefix?: UnitPrefix;
  decimal?: number;
  property?: string;
  url?: string;
  multiplier?: 1024 | 1000;
  sort?: 'desc' | 'asc';
  trim?: boolean;
  newLines?: boolean;
  linuxMpath?: boolean;
  trimLength?: number;
  disable?: {
    search?: boolean;
    sort?: boolean;
  };
  tags?: boolean;
}

export class TableHeaderGroup extends TableBase {
  private header: TableGroupHeader[] = [];
  private rows: TableCell[][] = [];
  private groups: TGroup[] = [];
  private lastIndex = 0;
  private orientation: 'vertical' | 'horizontal' = 'horizontal';
  private lazyContentRequest: TableContentRequest;
  private stretch: boolean = false;
  private reload: number = 0; // auto-reload interval in minutes
  private horizontalVirtualization: boolean = false;
  private maxVisibleColumns: number = 30;

  constructor() {
    super();
  }

  setOrientation(orientation: 'vertical' | 'horizontal') {
    this.orientation = orientation;
  }

  addHeader(header: HeaderDefinition) {
    this.header.push({
      ...header,
       order: this.lastIndex,
       value: header.value,
      wrappedValue: header.wrappedValue ? header.wrappedValue : undefined,
       group: header.group ? header.group : undefined,
       number: header.number ? header.number : undefined,
       shortcut: header.shortcut ?? (header.unit && SHORTCUT[header.unit] ? SHORTCUT[header.unit] : undefined),
       trim: header.number === true
          ? false
          : header.trim !== undefined
              ? header.trim
              : true,
    });
    this.lastIndex++;
    return this;
  }
  setReload(reload: number) {
    this.reload = reload;
    return this;
  }

  setHorizontalVirtualization(enabled: boolean, maxVisibleColumns: number = 30) {
    this.horizontalVirtualization = enabled;
    this.maxVisibleColumns = maxVisibleColumns;
    return this;
  }

  setFixedCols(fixedCols: number) {
    this.fixedCols = fixedCols;
    return this;
  }

  addGroup(group: TGroup) {
    this.groups.push({
      ...group,
        shortcut: group.shortcut ?? ( group.unit && SHORTCUT[group.unit] ? SHORTCUT[group.unit] : undefined),
    });
    return this;
  }

  sortByIndex(i: number): void {
    this.rows.sort((a, b) => (a[i].value < b[i].value) ? 1 : ((b[i].value < a[i].value) ? -1 : 0))
  }

  addRow(data: ITableColumn[]) {
    if (data.length === this.header.length) {
      this.rows.push(data.map(column => {
        const value = Array.isArray(column.value)
          ? column.value
          : [column.value];
        const url = Array.isArray(column.url)
          ? column.url
          : [column.url];
        return {
          ...column,
          value: value,
          url: url
        }
      }));
    }
    return this;
  }

  addRows(data: ITableColumn[][]) {
    for (const row of data) {
      if (row.length === this.header.length) {
        this.rows.push(row.map(column => {
          const value = Array.isArray(column.value)
            ? column.value
            : [column.value];
          const url = Array.isArray(column.url)
            ? column.url
            : [column.url];
          return {
            ...column,
            value: value,
            url: url
          }
        }));
      }
    }
    return this;
  }

  addLazyContentRequest(request: TableContentRequest) {
    this.lazyContentRequest = request;
    this.rows = null;
    return this;
  }

  setStretch() {
    this.stretch = true;
    return this;
  }

  generateBox(savingsConfig?: SavingsConfig): TableHeaderGroupBox {
    return {
      type: BOX_TYPE.TableHeaderGroupBox,
      header: this.header,
      rows: this.rows,
      fixedCols: this.fixedCols !== 0 ? this.fixedCols : undefined,
      reload: this.reload !== 0 ? this.reload : undefined,
      groups: this.groups,
      orientation: this.orientation,
      contentRequest: this.lazyContentRequest ?? undefined,
      stretch: this.stretch,
      label: this.label ?? undefined,
      visibleRows: this.visibleRows ?? undefined,
      horizontalVirtualization: this.horizontalVirtualization ? this.horizontalVirtualization : undefined,
      maxVisibleColumns: this.horizontalVirtualization ? this.maxVisibleColumns : undefined,
      savingsConfig,
    };
  }
}
