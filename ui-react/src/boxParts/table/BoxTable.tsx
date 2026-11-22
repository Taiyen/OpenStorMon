import { ExportOutlined } from "@ant-design/icons";
import { COLORS, STATUS } from "@const/healthStatus.constants";
import { ORIENTATION, TABLE_STYLE_CLASS } from "@const/pageResponse.constants";
import { UNIT } from "@const/subsystemMetricsResponse.constants";
import { Status } from "@dto/healthStatus.dto";
import { Export, ExportBody, OrientationType, TableBase, TableCell, TableHeaderBase, TableStyleClass, } from "@dto/pageResponse.dto";
import { DateUtil } from "@dto/util/DateUtil";
import { UnitUtil } from "@dto/util/UnitUtil";
import { TableProps } from "antd";
import { ColumnFilterItem } from "antd/es/table/interface";
import {
  createContext,
  Dispatch,
  FC,
  Fragment,
  ReactNode,
  SetStateAction,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
} from "react";
import { FaCircle } from "react-icons/fa";
import { XmLink } from "src/component/link/XmLink";
import XmTagReadOnlySelect from "src/component/select/XmTagReadOnlySelect";
import { ColProps, FilterProps, FilterType, RenderProps, XmTableEntry, XmTableType } from "src/component/table/tableTypes";
import { XmTableScope } from "src/component/table/XmTable";
import { IconSize } from "src/component/tableUtil/XmResetFilterIcon";
import XmTableUtil from "src/component/tableUtil/XmTableUtil";
import { measureTextWidth, XM_FONT_FAMILY } from "src/util/canvasUtils";
import { ColorUtil } from "src/util/ColorUtil";
import { ExpandMode, MeasureColumn } from "src/util/columnWidths";
import { UnitHelper } from "src/util/UnitHelper";
import { TableTooltip } from "../../component/table/XmTable";
import { GLOB } from "../../util/Glob";
import ContentInModal from "./ContentInModal";
import './table.less';
import { useTableToolbar } from "./useTableToolbar";
import { BoxColumn, getAddColProps, KTC, TableHeaderMagnitude } from "./utils";

// Controls behaviour of column expansion
export enum ExpandColsType {
  NONE, // Ignores free space, no additional expansion
  FILL, // Tries to fill up space to show hidden data
  FULL, // Expand column to show all data
}

interface Props extends Pick<TableBase, 'export' | 'fixedCols' | 'headerNoWrap' | 'orientation' | 'stretch' | 'visibleRows'> {
  columns: BoxColumn[];
  data: KTC[];
  pivot?: boolean;
  tableProps?: TableProps<KTC>;
  setTableExport?: Dispatch<SetStateAction<Export>>;
  iconsSize?: IconSize;
  label?: string;
  tableType?: XmTableType;
  /**
   * Size the table to the space actually available (see XmTableProps.fillHeight). Opt-in per
   * box part rather than defaulted here — only the part knows what its page looks like.
   */
  fillHeight?: boolean;
  horizontalVirtualization?: boolean;
  maxVisibleColumns?: number;
  expandCols?: ExpandColsType;
  onFilteredDataChange?: (data: KTC[]) => void;
  // When provided, filtering is delegated to the server: handleChange forwards the raw
  // AntD column-key -> selected-values map instead of recomputing currentDataSource locally.
  onServerFilterChange?: (filters: Record<string, string[]>) => void;
  /** Columns before the box ones, e.g. color squares; need `key` and numeric `width`, not exported. Fixed along with `fixedCols`. */
  leadingColumns?: ColProps<KTC & XmTableEntry>[];
}

export const mapExportValues = (data: KTC[], cols?: BoxColumn[]) => {
  if (cols && cols.length > 0) {
    return data.map((item: KTC) => {
      if (item.data && item.data.length > 0) {
        return item.data.map((data: TableCell, index: number) => {
          if (cols[index]?.items[0].unit === UNIT.timestamp) {
            return data.value.map(v => Number.isNaN(Number(v)) ? v : DateUtil.getDateISO(new Date((Number(v) * 1000)).toISOString(), true)).join(", ");
          } else if (data.url && data.value[0] === "link") {
            return data.url;
          } else if (cols[index]?.items[0].unit && cols[index].items[0].shortcut && cols[index].items[0].prefix) {
            return data.value.map(v => {
              if (Number.isNaN(Number(v)) || v === null || v === undefined) return v;
              const val = UnitUtil.convertSI(Number(v), cols[index].items[0].prefix, cols[index].items[0].unit);
              return cols[index].items[0].decimal || cols[index].items[0].decimal === 0 ? Number(val).toFixed(cols[index].items[0].decimal) : val;
            }).join(", ");
          }
          return data.value.join(", ");
        });
      }
      return [];
    });
  }
  return data.map((item: KTC) => {
    if (item.data && item.data.length > 0) {
      return item.data.map((data: TableCell) => data.value.join(", "));
    }
    return [];
  });
};

export const mapExportHeaders = (cols: BoxColumn[]) => {
  if (cols && cols.length > 0) {
    return cols.map((col: BoxColumn) => {
      if (col.items && col.items.length > 0) {
        return col.items.map((item) => item.labelForExport || item.label).join(", ");
      }
      return "";
    });
  }
  return [];
};

export const mapExport = (prev: Export<ExportBody>, data: KTC[], cols?: BoxColumn[]) => {
  return {
    ...prev,
    body: {
      ...prev?.body,
      values: mapExportValues(data, cols),
      headers: mapExportHeaders(cols) || prev?.body?.headers || [],
    }
  };
};

export const baseTable = ({ header, rows, headerNoUnit }: TableBase): [BoxColumn[], KTC[]] => {
  const tableColumns: BoxColumn[] = [];
  const data: KTC[] = [];

  rows.forEach((tca, index) => data.push({ key: index, data: tca, rendered: {} }));
  header.sort((a, b) => a.order - b.order);
  for (const col of header) {
    const { shortcut, order, value, unit, number, prefix, multiplier, wrappedValue } = col;
    const name = getColName(col);
    if (!number || !unit || unit === UNIT.timestamp) {
      tableColumns.push({ items: [{ ...col, label: wrappedValue ?? value, labelForExport: value, magnitude: null, name }] });
      data.forEach(ktc => {
        const val = ktc.data[order]?.value.join();
        ktc.rendered[name] = { value: number ? Number(val) : val };
      });
      continue;
    }

    const itemBase = { value, shortcut, unit, wrappedValue };
    const { magnitude, label, labelForExport } = prefix ? getAddColProps({ ...itemBase, prefix, multiplier })
      : {
        magnitude: 1, label: UnitHelper.formatUnitColHeader(wrappedValue ?? value, itemBase.shortcut),
        labelForExport: headerNoUnit ? value : UnitHelper.formatUnitColHeader(value, itemBase.shortcut)
      };
    tableColumns.push({ items: [{ ...col, label: headerNoUnit ? value : label, labelForExport, magnitude: magnitude, name }] });
    // It isn`t excepted number value to has more then one value in array. For that reason there is used 0 index => ktc.data[col.order].value[0].
    // Report any case where number value length is greater then 1.
    data.forEach(ktc => { ktc.rendered[name] = { value: UnitUtil.roundValue(ktc.data[col.order].value[0], magnitude, col.unit) }; });
  }

  return [tableColumns, data];
};

/**
 * Lines up the columns of stacked tables (TableGroupBox): each reports its computed
 * widths via `reportWidths`, TableGroupPart keeps the element-wise max and feeds it
 * back as `colWidths` for the tables to apply.
 */
export const ColWidthContext = createContext<{ colWidths: number[]; reportWidths: (widths: number[]) => void; }>({
  colWidths: [],
  reportWidths: () => undefined,
});

const COL_MAX_WIDTH = 210;
const DESCRIPTION_COL_MAX_WIDTH = 450;

// multi-line cell (Linux multipath paths) is as wide as its longest line, not all lines joined
function longestLine(text: string) {
  return text.split("\n").reduce((longest, line) => line.length > longest.length ? line : longest, "");
}

function convertToCorrectValue(value: (string | number) | (string | number)[] | null | undefined, col: ColProps<KTC & XmTableEntry>, styleClass: TableStyleClass) {
  if (Array.isArray(value)) {
    if (styleClass === "healthStatus") return value[0];
    // Match the separator that renderCol uses (line ~580), so width
    // measurements and trim checks line up with what's actually rendered.
    value = value.join(", ");
  }

  if (value == null)
    return value;

  // if (!col.number)
  //   return col.trim ? col.trimLength ? TextUtil.trimMiddle(value, col.trimLength) : TextUtil.trimMiddle(value) : value;
  if (!col.number) return value;

  const num = Number(value);
  const fractions = col.decimal ?? UnitUtil.getUnitFractionDigits(col.unit);
  switch (col.unit) {
    case UNIT.timestamp:
      return DateUtil.getDateISO(num * 1000);
    case UNIT.percent:
      return value == null ? NaN.toString() : num.toFixed(fractions);
    case UNIT.millisecond:
    case UNIT.cpu_core:
      return num.toFixed(fractions);
    // case UNIT.io_per_second:
    // case UNIT.IOPS:
    // case UNIT.cpu:
    case undefined:
      return num;
    default:
      return (num / col.magnitude).toFixed(fractions);
  }
}

/** Stable default, the column memos depend on it. */
const NO_LEADING_COLUMNS: ColProps<KTC & XmTableEntry>[] = [];

const BoxTable: FC<Props> = (props) => {
  const { columns, data, pivot, tableProps, fixedCols, export: exportProp, headerNoWrap, orientation, stretch, setTableExport, iconsSize = "medium", label, tableType = "virtual", fillHeight, visibleRows, horizontalVirtualization, maxVisibleColumns, expandCols = ExpandColsType.FILL, onFilteredDataChange, onServerFilterChange, leadingColumns = NO_LEADING_COLUMNS } = props;

  const [tscope] = useState(() => new XmTableScope<KTC>(tableType));

  // Available width for the engine, passed as widthOptions.parentWidth. XmTable's own
  // wrapper can't measure it: it sits inside the inline-block `.xm-table-with-toolbar`,
  // which shrinks to the content, so it would read the capped table width and never
  // expand under FILL. Only this outer BLOCK wrapper sees the real space.
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [availWidth, setAvailWidth] = useState<number>(undefined);

  useLayoutEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    // A change below this is DISCARDED, not deferred (the updater returns `prev`), so it is a
    // permanent error in the width FILL gets to spend. It MUST stay below the engine's only
    // slack, BORDER_ALLOWANCE = colCount + 1, or a swallowed shrink becomes a permanent
    // horizontal scrollbar — a 2-column table has just 3px, so 2 is the largest safe value.
    // Only offsetWidth's integer rounding needs damping here; the debounce below handles churn.
    const RESIZE_THRESHOLD = 2;
    const measure = (raw: number) => {
      const w = Math.round(raw);
      if (w > 0) setAvailWidth(prev => (prev != null && Math.abs(prev - w) < RESIZE_THRESHOLD ? prev : w));
    };
    measure(el.offsetWidth); // initial, before paint → first paint is already fitted
    let timeoutId: ReturnType<typeof setTimeout>;
    const observer = new ResizeObserver(() => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => { if (wrapperRef.current) measure(wrapperRef.current.offsetWidth); }, 50);
    });
    observer.observe(el);
    return () => { clearTimeout(timeoutId); observer.disconnect(); };
  }, []);

  const { tableKey, filteredExport, useReset, resetFilters, handleChange } = useTableToolbar<KTC>({
    buildInitialExport: () => mapExport(exportProp, data, columns),
    // Under server-side filtering the rows AntD reports are not the filtered set, so keep the
    // export as built instead of rebuilding it from a stale source.
    buildFilteredExport: (prev, rows) => onServerFilterChange ? prev : mapExport(prev, rows, columns),
    setTableExport,
    onChange: rows => { if (!onServerFilterChange) onFilteredDataChange?.(rows); },
    // the reset remounts the table without a change event, so report the unfiltered rows here
    onReset: () => { if (!onServerFilterChange) onFilteredDataChange?.(data); },
  });

  const tableRef = useRef<{ tableRef?: React.RefObject<HTMLElement | null>; } | null>(null);

  // Disable XmTable-level tooltips for ALL columns, rely on BoxTable.tsx to render tooltips.
  const renderProps: RenderProps = useMemo(() => {
    const rp: RenderProps = { noClipboard: false, noTooltipColumns: [] };
    columns?.forEach(c => c.items.forEach(i => rp.noTooltipColumns.push(i.name)));
    return rp;
  }, [columns]);

  const tableClassName = pivot ? "pivot-table" : "";

  const showReset = useMemo(() => !pivot && columns?.some(c => c.items?.some(th => !th.disable?.search)), [pivot, columns]);
  const showExport = useMemo(() => !!exportProp, [exportProp]);

  function isDescriptionCol(colName: string) {
    const whiteList = [
      "Status reason",
      "Description"
    ];
    return whiteList.some(x => x.toLowerCase() == colName.toLowerCase());
  }

  const valueFilters = useMemo(() => pivot ? {} : buildValueFilters(columns, data), [columns, data, pivot]);

  // Widths are owned entirely by XmTable (shared engine in src/util/columnWidths.ts).
  // BoxTable only DESCRIBES each column — header text + affordances, converted cell text
  // — and hands the descriptors plus the expand mode over; it measures no DOM itself.
  //
  // The descriptor key MUST match XmTable's getColKey(leaf) (tableCol sets the leaf `key`
  // to `th.name`, else the dataIndex path) or the computed widths map onto the wrong
  // columns. Always one leaf per BoxColumn here; grouped headers go via TableHeaderGroup.
  const measureColumns: MeasureColumn[] = useMemo(() => [
    ...leadingColumns.map(lc => ({
      key: String(lc.key),
      headerContent: '',
      cellText: () => '',
      fixedWidth: lc.width as number,
    } satisfies MeasureColumn)),
    ...columns.map((col, index) => {
      const styleClass = col.items.map(x => x.styleClass)[0];
      // Header exactly as tableCol displays it (unit line-break included), so the engine
      // sizes it the same way. Widest item wins for multi-item columns.
      const headerStrs = col.items.map(cur => cur.wrappedValue ? cur.label : breakUnitTitle(cur.label));
      let hi = 0;
      for (let i = 1; i < headerStrs.length; i++)
        if (headerStrs[i].replace('\n', '').length > headerStrs[hi].replace('\n', '').length) hi = i;
      const headerStr = headerStrs[hi] ?? '';
      const headerItem = col.items[hi];

      const leaf = col.items[0];
      const leafKey = leaf?.name != null ? String(leaf.name) : ['data', leaf?.order, 'value'].join('-');

      const convSrc = { number: leaf?.number, decimal: leaf?.decimal, unit: leaf?.unit, magnitude: leaf?.magnitude } as ColProps<KTC & XmTableEntry>;

      return {
        key: leafKey,
        headerContent: headerStr,
        headerNewLines: headerStr.includes('\n'),
        hasSort: !pivot && !headerItem?.disable?.sort,
        hasFilter: !pivot && !headerItem?.disable?.search,
        antdFilter: !!valueFilters[leaf?.name]?.length,
        styleClass,
        bold: styleClass === TABLE_STYLE_CLASS.bold,
        newLines: leaf?.newLines,
        trim: leaf?.trim,
        isDescription: isDescriptionCol(headerStr),
        cellText: (row) => {
          const ktc = row as KTC;
          let value = ktc.data[index]?.value ?? [];
          if (pivot && col.items[0]?.value === "Property")
            value = [Object.values(ktc.rendered)[0]?.value];
          const text = convertToCorrectValue(value, convSrc, styleClass)?.toString() ?? '';
          return leaf?.linuxMpath ? longestLine(text) : text;
        },
      } satisfies MeasureColumn;
    })], [columns, pivot, leadingColumns, valueFilters]);

  const widthOptions = useMemo(() => {
    const labelWidth = label ? measureTextWidth(label, `600 ${XM_FONT_FAMILY}`) + 9 : 0;
    const tableHeaderWidth = labelWidth + (showReset ? 12 : 0) + (showExport ? 12 : 0) + (showReset && showExport ? 8 : 0);
    const mode: ExpandMode = expandCols === ExpandColsType.FILL ? 'fill' : expandCols === ExpandColsType.FULL ? 'full' : 'none';
    return { mode, parentWidth: availWidth, tableHeaderWidth, colMaxWidth: COL_MAX_WIDTH, descriptionColMaxWidth: DESCRIPTION_COL_MAX_WIDTH };
  }, [label, showReset, showExport, expandCols, availWidth]);

  // Columns carry NO explicit width — the engine only owns width-less ones. The `[]`
  // keeps redirectGroup's signature shared with TableHeaderGroup/OSagent, which do pass
  // explicit widths.
  const tableColumns = useMemo(
    () => [
      // antd needs fixed columns contiguous from the edge
      ...leadingColumns.map(lc => ({ ...lc, fixed: lc.fixed ?? fixedCols > 0 })),
      ...columns.map(redirectGroup({ fixedCols, pivot, ref: undefined, noWrap: headerNoWrap, valueFilters }, [], orientation)),
    ],
    [columns, fixedCols, pivot, headerNoWrap, orientation, leadingColumns, valueFilters]
  );

  // Unfiltered rows on a data change; the filtered set comes from useTableToolbar's onChange.
  useEffect(() => {
    onFilteredDataChange?.(data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // Server-side filtering: forward the raw column-key -> selected-values map. The toolbar's own
  // handling still runs (reset icon), but the export rebuild and onFilteredDataChange are
  // suppressed above — `currentDataSource` is not the filtered set when the server filters.
  const handleTableChange = useCallback<NonNullable<TableProps<KTC>['onChange']>>((pagination, filters, sorter, extra) => {
    handleChange(pagination, filters, sorter, extra);
    if (!onServerFilterChange) return;
    const rawFilters: Record<string, string[]> = {};
    for (const filterKey in filters) {
      const selected = filters[filterKey];
      if (selected?.length) rawFilters[filterKey] = selected.map(String);
    }
    onServerFilterChange(rawFilters);
  }, [handleChange, onServerFilterChange]);

  return (
    <div className="xm-box-table-wrapper" ref={wrapperRef}>
      <div className="xm-table-with-toolbar">
        {columns?.length ?
          <>
            <XmTableUtil
              label={label}
              useReset={showReset}
              useExport={showExport}
              exportableTypes={{ PDF: false }}
              export={filteredExport}
              setTableKey={resetFilters}
              size={iconsSize}
              activeReset={useReset}
            />

            {/* // TODO error type
        // @ts-expect-error ask DavidL */}
            <tscope.XmTable ref={tableRef} key={tableKey} className={tableClassName}
              fillHeight={fillHeight}
              visibleRows={visibleRows}
              dataSource={data}
              renderProps={renderProps}
              measureColumns={measureColumns}
              widthOptions={widthOptions}
              stretch={stretch}
              horizontalVirtualization={horizontalVirtualization}
              maxVisibleColumns={maxVisibleColumns}
              {...tableProps}
              columns={tableColumns}
              onChange={handleTableChange}
            />
          </>
          : null}
      </div >
    </div>
  );
};

export const redirectGroup = (base: IColBase, colWidths: number[], orientation: OrientationType) => (group: BoxColumn) => tableGroup({ ...base, group }, colWidths, orientation);

const tableGroup = ({ group: { items, groupId, groupTitle }, ...rest }: IGroup, colWidths: number[], orientation: OrientationType): ColProps<KTC & XmTableEntry> => {
  if (!groupId)
    return tableCol({ ...rest, th: items[0] }, colWidths, orientation);

  return {
    title: groupTitle,
    children: items.map(redirect({ ...rest }, colWidths, orientation)),
  };
};

interface IColBase {
  pivot: boolean;
  ref: React.RefObject<HTMLDivElement>;
  fixedCols: number;
  noWrap?: boolean;
  /** Column name → values offered as checkboxes instead of the text search. */
  valueFilters?: Record<string, ColumnFilterItem[]>;
}

interface ICol extends IColBase {
  th: TableHeaderMagnitude;
}

interface IGroup extends IColBase {
  group: BoxColumn;
}

const redirect = (base: IColBase, colWidths: number[], orientation: OrientationType) => (th: TableHeaderMagnitude) => tableCol({ ...base, th }, colWidths, orientation);

function breakUnitTitle(title: string) {
  //if ((title.match(/\s+/g) || []).length > 1) {
  const bracket = title.indexOf('[');
  if (bracket > 0)
    return `${title.substring(0, bracket)}\n${title.substring(bracket)}`;
  //}
  return title;
}

export function renderTextWithLineBreaks(title: string) {
  const splittedTitle = title.split("\n");
  const result = splittedTitle.map((row, i) => (
    <Fragment key={i}>
      {row}
      {i < splittedTitle.length - 1 ? <br /> : ''}
    </Fragment>
  ));
  return <span>{result}</span>;
}

const tableCol = ({ fixedCols, th, pivot, noWrap, valueFilters }: ICol, colWidths: number[], orientation: OrientationType): ColProps<KTC & XmTableEntry> => {
  const wrappedTitle = noWrap || th.noWrap ? <span>{th.label}</span> : renderTextWithLineBreaks(th.wrappedValue ? th.label : breakUnitTitle(th.label));
  const colWidth = colWidths[th.order];
  let column: ColProps<KTC & XmTableEntry> = {
    key: th.name,
    name: th.name,
    className: "xm-col",
    title: <TableTooltip title={th.label}>{wrappedTitle}</TableTooltip>,
    // minWidth: colWidths[th.order] || (th.styleClass === TABLE_STYLE_CLASS.thermometer ? 150 : undefined),
    width: colWidth,
    dataIndex: ['data', th.order, 'value'],
    plainRender: th.styleClass === TABLE_STYLE_CLASS.thermometer
      || th.styleClass === TABLE_STYLE_CLASS.gantt
      || th.styleClass === TABLE_STYLE_CLASS.healthStatus
      || th.tags || undefined,
    fixed: th.order < fixedCols,
    render: renderCol(th, pivot, orientation),
    // The "…→modal" affordance is XmTable's colRend (it has the final width); box only
    // supplies the measurable text (overflowText — '' opts a cell out) and the full linked
    // modal content (overflowModalContent).
    overflowModal: true,
    overflowText: (_value, record, _index) => {
      const cell = (record as KTC).data[th.order];
      if (!cell || cell.modal || th.tags) return '';
      const sc = cell.styleClass || th.styleClass;
      if (sc === TABLE_STYLE_CLASS.thermometer || sc === TABLE_STYLE_CLASS.gantt || sc === TABLE_STYLE_CLASS.healthStatus) return '';
      if (pivot && th.order === 0) return String((cell as unknown as TableHeaderMagnitude).label ?? '');
      const convSrc = (pivot && th.order !== 0) ? (record as KTC).data[0] as unknown as TableHeaderMagnitude : th;
      const text = convertToCorrectValue(cell.value, { number: convSrc.number, decimal: convSrc.decimal, unit: convSrc.unit, magnitude: convSrc.magnitude }, th.styleClass)?.toString() ?? '';
      return th.linuxMpath ? longestLine(text) : text;
    },
    overflowModalContent: (_value, record, _index) => {
      const cell = (record as KTC).data[th.order];
      if (!cell) return null;
      return cell.value.map((v, i) => <span key={String(v) + i}>{linkedValue(v, cell.url?.[i])} </span>);
    },
    trim: th.trim,
    number: th.number,
    decimal: th.decimal,
    unit: th.unit,
    magnitude: th.magnitude,
    orientation: orientation,
    trimLength: th.trimLength,
    newLines: th.newLines,
    noTooltip: th.tags
  };

  if (!th.disable?.sort && !pivot) {
    column = {
      ...column,
      sorter: getSorter(th),
      defaultSortOrder: th.sort === 'asc' ? 'ascend' : th.sort === 'desc' ? 'descend' : null,
      sortDirections: th.number || th.styleClass === TABLE_STYLE_CLASS.healthStatus ? ['descend', 'ascend'] : ['ascend', 'descend'],
    };
  }

  if (!th.disable?.search && !pivot) {
    const filters = valueFilters?.[th.name];
    // no `filter` here, XmTable would replace the list with the text search
    if (filters?.length) {
      column.filters = filters;
      column.filterSearch = filters.length > 10;
      column.onFilter = th.styleClass === TABLE_STYLE_CLASS.healthStatus
        ? (value, record) => cellStatus(record.data[th.order]) === value
        : (value, record) => !!record.data[th.order]?.value.some(v => String(v) === String(value));
    } else
      column.filter = getFilter(th);
  }

  return column;
};

const STATUS_LABELS: Record<Status, string> = {
  [STATUS.CRITICAL]: 'Critical',
  [STATUS.WARNING]: 'Warning',
  [STATUS.UNKNOWN]: 'Unknown',
  [STATUS.IGNORED]: 'Ignored',
  [STATUS.OK]: 'OK',
  [STATUS.UNDEFINED]: 'Undefined',
  [STATUS.TEST]: 'Test',
  [STATUS.UNSUPPORTED]: 'Unsupported',
};

/** As the dot shows it, value can differ (e.g. "ok, - <time>"). */
const cellStatus = (cell: TableCell) => cell?.bgStatus ?? cell?.value?.[0] as Status;

/** Value lists instead of the text search for the healthStatus and "Type" columns of health status tables. */
export const buildValueFilters = (columns: BoxColumn[], data: KTC[]): Record<string, ColumnFilterItem[]> => {
  const headers = columns.flatMap(c => c.items);
  if (!headers.some(th => th.styleClass === TABLE_STYLE_CLASS.healthStatus))
    return {};

  const statusOrder: string[] = Object.values(STATUS);
  const result: Record<string, ColumnFilterItem[]> = {};
  for (const th of headers) {
    if (th.disable?.search) continue;
    if (th.styleClass === TABLE_STYLE_CLASS.healthStatus) {
      const statuses = new Set(data.map(r => cellStatus(r.data[th.order])).filter(Boolean));
      result[th.name] = [...statuses]
        .sort((a, b) => statusOrder.indexOf(a) - statusOrder.indexOf(b))
        .map(s => ({ text: <span className="xm-hs-filter-option">{hsDot(s)}{STATUS_LABELS[s] ?? s}</span>, value: s }));
    } else if (th.value === 'Type') {
      const types = new Set(data.flatMap(r => r.data[th.order]?.value ?? []).map(String).filter(v => v !== ''));
      result[th.name] = [...types].sort(GLOB.naturalSort).map(v => ({ text: v, value: v }));
    }
  }
  return result;
};

const getFilter = (th: TableHeaderMagnitude) => {
  const filter = { field: ['rendered', th.name, 'value'] };
  const redirect = (type: FilterType): FilterProps => ({ ...filter, type, isTag: th.tags });
  if (th.unit === UNIT.timestamp)
    return redirect('timestamp');

  if (th.number)
    return redirect('number');

  return redirect('string');
};

const getSorter = (th: TableHeaderMagnitude) => {
  if (th.number)
    return numericSort(th.order);
  if (th.styleClass === TABLE_STYLE_CLASS.healthStatus)
    return (l: KTC, r: KTC) => GLOB.naturalSort(Object.values(STATUS).indexOf(r.data[th.order].value?.[0] as Status), Object.values(STATUS).indexOf(l.data[th.order].value?.[0] as Status));

  return (l: KTC, r: KTC) => GLOB.naturalSort(l.data[th.order].value.join(), r.data[th.order].value.join());
};

const numericSort = (col: number) => (l: KTC, r: KTC) => {
  // It isn`t excepted number value to has more then one value in array. For that reason there is used 0 index => ktc.data[col.order].value[0].
  // Report any case where number value length is greater then 1.
  if (!Number.isFinite(r.data[col].value[0]))
    return 1;

  if (!Number.isFinite(l.data[col].value[0]))
    return -1;

  return Number(l.data[col].value[0]) - Number(r.data[col].value[0]);
};

export type FormatResult = string | number | JSX.Element | JSX.Element[];

function hasNumber(th: TableHeaderBase, cell: TableCell) {
  return th.number && cell.number !== false || cell.number;
}

const renderCol = (th: TableHeaderMagnitude, pivot: boolean, orientation: OrientationType) =>
(function renderColumn(val, { data }: KTC, index: number): FormatResult {
  const cell = data[th.order];
  if (!cell) return null;
  const { value, url, modal } = cell;

  function formatValues(header: TableHeaderMagnitude, cell?: TableCell) {
    if (value.length === 0)
      return "";
    if (value.length === 1) {
      return <EllipsisCell>{linkedValue(formatValue(value[0], header, cell, pivot), url?.[0])}</EllipsisCell>;
    }

    return <EllipsisCell>{value.map((v, i) => {
      if (i < value.length - 1)
        return <Fragment key={v}>{linkedValue(formatValue(v, header, cell, pivot), url?.[i])}{", "}</Fragment>;

      return <Fragment key={v}>{linkedValue(formatValue(v, header, cell, pivot), url?.[i])}</Fragment>;
    })}</EllipsisCell>;

  }

  let formatted: FormatResult;
  if (pivot && th.order === 0)
    formatted = (cell as unknown as TableHeaderMagnitude).label;
  else if (pivot)
    formatted = formatValues(data[0] as unknown as TableHeaderMagnitude);
  else
    formatted = formatValues(th, cell);

  let styled: FormatResult = formatted;
  switch (cell.styleClass || th.styleClass) {
    case TABLE_STYLE_CLASS.bold:
      styled = <strong>{styled}</strong>;
      break;
    case TABLE_STYLE_CLASS.center:
      styled = <div className="text-center">{styled}</div>;
      break;
    case TABLE_STYLE_CLASS.thermometer: // TODO Might be better to find out more obvious way that decide which value index should be used.
      styled = <meter value={value[0]} min="0" max="100" optimum={0} low={80} high={95} style={{ width: '100%' }}
        title={value[0] + '% of storage capacity used (timestamp)'}>{value[0]}</meter>;
      break;
    case TABLE_STYLE_CLASS.healthStatus:
      styled = hsDot(data[th.order].bgStatus);
      break;
    default:
      break;
  }

  if (cell.bgColor)
    styled = colorTdBg(cell.bgColor, styled);

  const isNumber = (pivot && th.order === 0) ? false : pivot ? hasNumber(data[0] as unknown as TableHeaderBase, cell) : hasNumber(th, cell);

  const tooltipText = cell.tooltip
    || (typeof formatted === 'number' || typeof formatted === 'string' && isNumber) && String(formatted)
    || (Array.isArray(value) ? value.join(', ') : value);

  if (th.tags) {
    const tagsElement = <XmTagReadOnlySelect tags={value.map(t => t.toString())} popupMatchSelectWidth={false} />;
    return <CellTooltip tip={tooltipText} isNumber={isNumber} content={tagsElement} />;
  }

  if (modal) {
    const modalElement = <ContentInModal box={modal} text={styled} title={`${data[0].value[0]} - ${th.label}`} />;
    return <CellTooltip tip={tooltipText} isNumber={isNumber} content={modalElement} />;
  } // TODO Might be better to find out more obvious way that decide which value index should be used.

  if (orientation === ORIENTATION.vertical) {
    const verticalElement = (
      <div className={'xm-cell-wrapper'}>
        {styled}
      </div>
    );
    return <CellTooltip tip={tooltipText} isNumber={isNumber} content={verticalElement} />;
  }

  return <CellTooltip tip={tooltipText} isNumber={isNumber} content={styled} styleClass={th.styleClass} fill={!!cell.bgColor} />;
});

//TODO: component -> function
/** `fill`: full cell height, so a colored background covers a multi-line row. */
const CellTooltip: FC<{ tip: string, isNumber: boolean, content: ReactNode, styleClass?: TableStyleClass, fill?: boolean; }> = ({ tip, isNumber, content, styleClass, fill, ...props }) => {
  return <TableTooltip title={tip}>{
    styleClass == TABLE_STYLE_CLASS.healthStatus ?
      content :
      <div className={fill ? 'xm-cell-fill' : undefined} style={{ textAlign: isNumber ? 'right' : 'left' }}>{content}</div>
  }</TableTooltip>;
};

const EllipsisCell: React.FC<{ children: React.ReactNode; }> = ({ children }) => {
  return (
    <div className="ellipsis-cell">
      {children}
    </div>
  );
};

export function hsDot(status: Status) {
  return <span className="xm-icon-wrap"><FaCircle className={`xm-hs`} style={{ color: `${COLORS[status]}` }} /></span>;
}

export function linkedValue(value: FormatResult, url: string): FormatResult {
  if (!url)
    return value;

  if (/^www\./i.test(url)) url = 'http://' + url;
  if (/^http/i.test(url))
    return <a className="td-link" href={url} target="_blank">{value === 'link' ? <ExportOutlined style={{ alignSelf: 'center' }} /> : value}</a>;

  return <XmLink className="" to={GLOB.menuService.getRouteLink(url)}>{value}</XmLink>;
}

function colorTdBg(bgHexColor: string, value, color?: number[]) {
  if (!color)
    color = [
      parseInt(bgHexColor.substring(1, 3), 16),
      parseInt(bgHexColor.substring(3, 5), 16),
      parseInt(bgHexColor.substring(5, 7), 16),
      parseInt(bgHexColor.substring(7, 9), 16) || 0
    ];
  const textColor = value == null ? 'inherit' : ColorUtil.contrastColor(color);
  return <div className="xm-bg-color-cell" style={{ backgroundColor: bgHexColor, color: textColor, padding: '0 0.5em' }}>
    {value || <>&nbsp;</>}
  </div>;
}

function formatValue(value: string | number, header: TableHeaderMagnitude, cell: TableCell, pivot: boolean) {
  if (value == null || typeof value === 'string' && !value.trim()) return value;

  if (!header.number || cell?.number === false) {

    if (header.newLines) {
      const node = <div>{(value as string).split("\n").map((val) => {
        const split = val.split("OK");
        let el = <>{val}</>;
        if (split.length === 2) {
          el = <>{split[0]}<span style={{ color: "green" }}>OK{split[1]}</span></>;
        }
        return <>{el}<br /></>;
      })}</div>;
      return node;
    }

    if (header.linuxMpath) {
      const node = <div>{(value as string).split("\n").map((val, index) => {
        // path group line (policy=... status=active|enabled|disabled) - red only when disabled/failed
        if (val.includes('policy=')) {
          const color = /status=(disabled|failed)/.test(val) ? "red" : undefined;
          return <span key={index} style={{ color }}>{val}<br /></span>;
        }
        // path line - ready/ghost checker state is OK
        const color = /(ready|ghost)/.test(val) ? "green" : "red";
        return <span key={index} style={{ color }}>{val}<br /></span>;
      })}</div>;
      return node;
    }

    return value;
    // return header.trim ? TextUtil.trimMiddle(value, header.trimLength || (pivot ? TextUtil.DEFAULT_TRIM_LENGTH * 2 : undefined)) : value;
  }

  const num = Number(value);
  if (header.decimal == null && !header.unit) return num;
  const fractions = header.decimal ?? UnitUtil.getUnitFractionDigits(header.unit);
  switch (header.unit) {
    case UNIT.timestamp:
      return DateUtil.getDateISO(num * 1000);
    case UNIT.percent: {
      const val = value == null ? NaN.toString() : num.toFixed(fractions);
      if (header.styleClass === TABLE_STYLE_CLASS.heatmap) {
        const colorValue = header.invertColors ? (100 - num) : num;
        const color = ColorUtil.scaleColor(colorValue);
        const bgColor = value == null ? ColorUtil.NO_DATA_COLOR : ColorUtil.colorArray2rgba(color);
        return colorTdBg(bgColor, val, color);
      } else {
        return val;
      }
    }
    case UNIT.millisecond:
    case UNIT.cpu_core:
    // case UNIT.io_per_second:
    // case UNIT.IOPS:
    // case UNIT.cpu:
    case undefined:
      return num.toFixed(fractions);
    default:
      return (num / header.magnitude).toFixed(fractions);
  }
}

export function getColName(th: TableHeaderBase) {
  return th.value + (th.prefix || '');
}

export default BoxTable;