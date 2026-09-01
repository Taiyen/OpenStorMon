import { EllipsisOutlined, ExportOutlined } from "@ant-design/icons";
import { COLORS, STATUS } from "@const/healthStatus.constants";
import { ORIENTATION, TABLE_STYLE_CLASS } from "@const/pageResponse.constants";
import { UNIT } from "@const/subsystemMetricsResponse.constants";
import { Status } from "@dto/healthStatus.dto";
import { Export, OrientationType, TableBase, TableCell, TableHeaderBase, TableStyleClass, } from "@dto/pageResponse.dto";
import { DateUtil } from "@dto/util/DateUtil";
import { UnitUtil } from "@dto/util/UnitUtil";
import { Button, TableProps } from "antd";
import { createContext, Dispatch, FC, Fragment, ReactElement, ReactNode, SetStateAction, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FaCircle } from "react-icons/fa";
import { useResizeDetector } from 'react-resize-detector';
import { GridScope } from "src/component/grid/Grid";
import { ColProps, FilterProps, FilterType, GridTableType, IGridEntry, RenderProps } from "src/component/grid/gridTypes";
import { XmLink } from "src/component/link/XmLink";
import XmTagReadOnlySelect from "src/component/select/XmTagReadOnlySelect";
import { IconSize } from "src/component/tableUtil/XmResetFilterIcon";
import XmTableUtil from "src/component/tableUtil/XmTableUtil";
import { measureTextWidth, XM_FONT_FAMILY } from "src/util/canvasUtils";
import { ColorUtil } from "src/util/ColorUtil";
import { MeasureCellItem, measureColumnWidths } from "src/util/measureColumns";
import { TextUtil } from "src/util/TextUtil";
import { UnitHelper } from "src/util/UnitHelper";
import { TableTooltip } from "../../component/grid/Grid";
import { GLOB } from "../../util/Glob";
import ContentInModal from "./ContentInModal";
import './table.less';
import { getAddColProps, GridColumn, KTC, TableHeaderMagnitude } from "./utils";

const TABLE_ROW_HEIGHT = 21; // for default font-size, TODO: compute actual

// Controls behaviour of column expansion
export enum ExpandColsType {
  NONE, // Ignores free space, no additional expansion
  FILL, // Tries to fill up space to show hidden data
  FULL, // Expand column to show all data
}

interface Props extends Pick<TableBase, 'export' | 'fixedCols' | 'headerNoWrap' | 'orientation' | 'stretch' | 'visibleRows'> {
  columns: GridColumn[];
  data: KTC[];
  pivot?: boolean;
  tableProps?: TableProps<KTC>;
  setTableExport?: Dispatch<SetStateAction<Export>>;
  iconsSize?: IconSize;
  label?: string;
  gridType?: GridTableType;
  topOffset?: number;
  horizontalVirtualization?: boolean;
  maxVisibleColumns?: number;
  type?: string;
  expandCols?: ExpandColsType;
}

export const mapExportValues = (data: KTC[], cols?: GridColumn[]) => {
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

export const mapExportHeaders = (cols: GridColumn[]) => {
  if (cols && cols.length > 0) {
    return cols.map((col: GridColumn) => {
      if (col.items && col.items.length > 0) {
        return col.items.map((item) => item.labelForExport || item.label).join(", ");
      }
      return "";
    });
  }
  return [];
};

export const mapExport = (prev: Export, data: KTC[], cols?: GridColumn[]) => {
  return {
    ...prev,
    body: {
      ...prev?.body,
      values: mapExportValues(data, cols),
      headers: mapExportHeaders(cols) || prev?.body["headers"] || [],
    }
  };
};

export const baseTable = ({ header, rows, headerNoUnit }: TableBase): [GridColumn[], KTC[]] => {
  const gridColumns: GridColumn[] = [];
  const data: KTC[] = [];

  rows.forEach((tca, index) => data.push({ key: index, data: tca, rendered: {} }));
  header.sort((a, b) => a.order - b.order);
  for (const col of header) {
    const { shortcut, order, value, unit, number, prefix, multiplier, wrappedValue } = col;
    const name = getColName(col);
    if (!number || !unit || unit === UNIT.timestamp) {
      gridColumns.push({ items: [{ ...col, label: wrappedValue ?? value, labelForExport: value, magnitude: null, name }] });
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
    gridColumns.push({ items: [{ ...col, label: headerNoUnit ? value : label, labelForExport, magnitude: magnitude, name }] });
    // It isn`t excepted number value to has more then one value in array. For that reason there is used 0 index => ktc.data[col.order].value[0].
    // Report any case where number value length is greater then 1.
    data.forEach(ktc => { ktc.rendered[name] = { value: UnitUtil.roundValue(ktc.data[col.order].value[0], magnitude, col.unit) }; });
  }

  return [gridColumns, data];
};

export const ColWidthContext = createContext({ colWidths: [] as number[], setColWidths: (widths: number[]) => undefined });

const COL_MAX_WIDTH = 210;
const DESCRIPTION_COL_MAX_WIDTH = 450;

interface ColWidth {
  order: number;
  label: string;
  minWidth: number; // headerWidth
  width?: number; // Min( DEFAULT (150px), optimalWidth)
  fullWidth?: number; // whole width of a max content
  styleClass: TableStyleClass;
}

function formatUnitHeader(value: string, shortcut: string, prefix: string) {
  let result = value;
  let unit = "";
  if (prefix || shortcut) unit = ` [${prefix ?? ""}${shortcut ?? ""}]`;
  return result + unit;
}

function convertToCorrectValue(value: (string | number) | (string | number)[], col: ColProps<KTC & IGridEntry>, styleClass: TableStyleClass) {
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

const Table: FC<Props> = (props) => {
  const { columns, data, pivot, tableProps, fixedCols, export: exportProp, headerNoWrap, orientation, stretch, setTableExport, iconsSize = "medium", label, gridType = "virtual", topOffset, visibleRows, horizontalVirtualization, maxVisibleColumns, type, expandCols = ExpandColsType.FILL } = props;

  const [gs] = useState(() => new GridScope<KTC>(gridType));
  const [filteredExport, setFilteredExport] = useState<Export>(mapExport(exportProp, data, columns));
  const [useReset, setUseReset] = useState(false);
  const [key, setKey] = useState(Math.random() + "");
  const ref = useRef<HTMLDivElement>();
  const [calculatedWidths, setCalculatedWidths] = useState<number[]>(undefined);

  const resetFilters = (key: string) => {
    setKey(key);
    setFilteredExport(mapExport(exportProp, data, columns));
    setUseReset(false);
  };

  const gridRef = useRef<{ tableRef?: React.RefObject<HTMLElement | null>; } | null>(null);

  // Disable Grid-level tooltips for ALL columns, rely on Table.tsx to render tooltips.
  const renderProps: RenderProps = useMemo(() => {
    const rp: RenderProps = { noClipboard: false, noTooltipColumns: [] };
    columns?.forEach(c => c.items.forEach(i => rp.noTooltipColumns.push(i.name)));
    return rp;
  }, [columns]);

  const { ref: resizeDetectorRef, width: containerWidth } = useResizeDetector({
    refreshMode: 'debounce',
    refreshRate: 150,
    skipOnMount: false,
  });

  const combinedRef = useCallback((node: HTMLDivElement | null) => {
    ref.current = node;
    resizeDetectorRef(node);
  }, [resizeDetectorRef]);

  const gridClassName = `xm-table-part ${pivot ? "pivot-table" : ""}`;

  const showReset = useMemo(() => !pivot && columns?.some(c => c.items?.some(th => !th.disable?.search)), [pivot, columns]);
  const showExport = useMemo(() => !!exportProp, [exportProp]);

  function isDescriptionCol(colName: string) {
    const whiteList = [
      "Status reason",
      "Description"
    ];
    return whiteList.some(x => x.toLowerCase() == colName.toLowerCase());
  }

  // TODO: Refactor calculations to Grid component to unify all tables
  const calculateColWidths = useCallback(() => {
    const parentWidth = tableWrapper.current?.offsetWidth ?? 0;
    const labelWidth = label ? measureTextWidth(label, `600 ${XM_FONT_FAMILY}`) + 9 : 0;
    const tableHeaderWidth = labelWidth + (showReset ? 12 : 0) + (showExport ? 12 : 0) + (showReset && showExport ? 8 : 0);

    const colList: ColWidth[] = [];

    const extendedColumns = columns.map(redirectGroup({ fixedCols, pivot, ref, noWrap: headerNoWrap }, [], orientation));

    // Fill columns
    columns.forEach((col, index) => {
      const headerWidth = col.items.reduce((max, cur) => {
        let extraWidth = 12;
        // if (!cur.disable) extraWidth += 8;
        if (!cur.disable?.sort) extraWidth += 11;
        if (!cur.disable?.search) extraWidth += 15;

        const value = cur.wrappedValue
          ? formatUnitHeader(cur.wrappedValue, cur.shortcut, cur.prefix)
          : breakUnitTitle(cur.label);

        const measuredLabel = measureTextWidth(value, `600 ${XM_FONT_FAMILY}`) + extraWidth;
        return Math.max(max, measuredLabel);
      }, 0);
      const headerLabel = col.items.map(x => x.wrappedValue ?? x.label)[0];
      const styleClass = col.items.map(x => x.styleClass)[0];

      colList.push({
        order: index,
        label: headerLabel,
        minWidth: headerWidth,
        styleClass
      });
    });

    // let tableWidth = (columns.length + 1) * 2 // Fixes missing right border in some cases but breaks table smaller than table header.
    let tableWidth = columns.length + 1;

    // Step 1: per column, collect the distinct values tied at the maximum
    // character length. Selecting by length alone is wrong in a proportional
    // font — same-length strings differ in pixel width (e.g. "CCD1928N06W" with
    // a wide W is wider than "ALM1903E021"). We keep every max-length value and
    // let the DOM measure them, so the widest glyphs decide the column width.
    const candidatesPerCol: string[][] = columns.map(() => []);
    for (let colIndex = 0; colIndex < columns.length; colIndex++) {
      const styleClass = colList[colIndex].styleClass;
      let maxLen = 0;
      let ties = new Set<string>();
      for (const row of data) {
        let value = row.data[colIndex].value;

        if (pivot && columns[colIndex].items[0]?.value === "Property") {
          value = [Object.values(row.rendered)[0]?.value];
        }

        const converted = TextUtil.collapseWhitespace(convertToCorrectValue(value, extendedColumns[colIndex], styleClass).toString());
        if (!converted) continue;
        if (converted.length > maxLen) {
          maxLen = converted.length;
          ties = new Set([converted]);
        } else if (converted.length === maxLen) {
          ties.add(converted);
        }
      }
      candidatesPerCol[colIndex] = [...ties];
    }

    // Step 2: measure every candidate in one hidden-table batch, then take the
    // widest measured value per column (the real pixel width, real font).
    const measureItems: MeasureCellItem[] = [];
    for (let colIndex = 0; colIndex < columns.length; colIndex++) {
      const bold = colList[colIndex].styleClass === TABLE_STYLE_CLASS.bold;
      // <strong> has no app rule, so it falls back to the UA `font-weight: bolder`,
      // which resolves *relative* to the inherited weight. Pin it explicitly to 700
      // so the measured width deterministically matches what a real cell renders
      // (normal 400 -> 700), independent of the measure table's base weight.
      candidatesPerCol[colIndex].forEach((text, i) =>
        measureItems.push({ key: `${colIndex}_${i}`, content: bold ? <strong style={{ fontWeight: 700 }}>{text}</strong> : text, styleClass: colList[colIndex].styleClass })
      );
    }
    const measuredWidths = measureColumnWidths(measureItems);
    const maxValueWidthPerCol = columns.map((_, colIndex) =>
      candidatesPerCol[colIndex].reduce((max, _t, i) => Math.max(max, measuredWidths[`${colIndex}_${i}`] ?? 0), 0)
    );

    // Step 3: combine measured cell widths with header widths and apply expand/trim rules.
    for (let colIndex = 0; colIndex < columns.length; colIndex++) {
      const maxValueWidth = maxValueWidthPerCol[colIndex];
      const headerWidth = colList[colIndex].minWidth;
      colList[colIndex].fullWidth = Math.max(headerWidth, maxValueWidth);
      // Takes into consideration trim value - Ignoring if fullWidth is greater than parentWidth (Storage - Mapping)
      const optimalWidth = extendedColumns[colIndex].trim || colList[colIndex].fullWidth > parentWidth
        ? Math.max(headerWidth, expandCols === ExpandColsType.FULL ? maxValueWidth : Math.min(maxValueWidth, COL_MAX_WIDTH))
        : colList[colIndex].fullWidth;
      colList[colIndex].width = optimalWidth;
      tableWidth += optimalWidth;
    }

    // Has a space;
    if (expandCols === ExpandColsType.FILL && parentWidth - tableWidth >= 1) {
      let freeSpace = parentWidth - tableWidth;
      // Take all optimal
      const overflowingCols = colList.filter(x => x.fullWidth > x.width);
      overflowingCols.forEach(x => {
        if (freeSpace <= 0) return;

        const fullWidth = isDescriptionCol(x.label) && x.fullWidth > DESCRIPTION_COL_MAX_WIDTH
          ? DESCRIPTION_COL_MAX_WIDTH
          : x.fullWidth;
        const remainingColWidth = fullWidth - x.width;
        const add = Math.min(freeSpace, remainingColWidth);
        colList[x.order].width += add;
        freeSpace -= add;
        tableWidth += add;
      });
    }

    // Table header is bigger than table
    if (tableHeaderWidth > tableWidth) {
      const freeSpace = tableHeaderWidth - tableWidth;

      const expandWidth = Math.ceil(freeSpace / colList.length);
      colList.forEach((x, i) => {
        colList[i].width = colList[i].width + expandWidth;
        // colList[i].fullWidth = colList[i].fullWidth + expandWidth;
      });
    }

    setCalculatedWidths(colList.map(x => Math.ceil(x.width)));
  }, [columns, data]);

  useEffect(() => {
    calculateColWidths();
  }, []);

  const tableWrapper = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!tableWrapper.current) return;

    let timeoutId: ReturnType<typeof setTimeout>;
    let lastWidth = 0;

    const RECALC_WIDTH_THRESHOLD = 8;
    const observer = new ResizeObserver((entries) => {
      const newWidth = Math.round(entries[0]?.contentRect.width ?? 0);
      if (newWidth === 0 || Math.abs(newWidth - lastWidth) < RECALC_WIDTH_THRESHOLD) return;
      lastWidth = newWidth;
      clearTimeout(timeoutId);
      timeoutId = setTimeout(calculateColWidths, 50);
    });

    observer.observe(tableWrapper.current);

    return () => {
      clearTimeout(timeoutId);
      observer.disconnect();
    };
  }, [tableWrapper, calculateColWidths]);

  // Memoize everything handed to <gs.Grid> so its componentDidUpdate shallow
  // check sees stable references and skips re-init on unrelated re-renders.
  const gridColumns = useMemo(
    () => columns.map(redirectGroup({ fixedCols, pivot, ref, noWrap: headerNoWrap }, (calculatedWidths ?? []).map(x => x), orientation)),
    [columns, fixedCols, pivot, headerNoWrap, calculatedWidths, orientation]
  );

  const gridScroll = useMemo(() => ({
    x: (calculatedWidths ?? []).reduce((acc, col) => acc + (col ?? 0), 0),
    y: visibleRows && type !== 'TableBox' ? visibleRows * TABLE_ROW_HEIGHT : scrollY
  }), [calculatedWidths, visibleRows, type]);

  const handleChange = useCallback<NonNullable<TableProps<KTC>['onChange']>>((pagination, filters, sorter, extra) => {
    if (filters) {
      for (const filterKey in filters) {
        if (filters[filterKey]?.length !== null) {
          setUseReset(true);
          break;
        }
      }
    }
    if (filteredExport || setTableExport) {
      setTableExport
        ? setTableExport(prev => (mapExport(prev, extra.currentDataSource, columns)))
        : setFilteredExport(prev => (mapExport(prev, extra.currentDataSource, columns)));
    }
  }, [filteredExport, setTableExport, columns]);

  return (
    <div className="xm-table-wrapper" ref={tableWrapper}>
      <div className="xm-table-flex-col" ref={combinedRef}>
        {calculatedWidths?.length ?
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
            {columns?.length ? <gs.Grid ref={gridRef} key={key} className={gridClassName}
              topOffset={topOffset || 190}
              dataSource={data}
              sticky={true}
              renderProps={renderProps}
              tableLayout="fixed"
              scroll={gridScroll}
              horizontalVirtualization={horizontalVirtualization}
              maxVisibleColumns={maxVisibleColumns}
              {...tableProps}
              columns={gridColumns}
              onChange={handleChange}
            /> : null}
          </>
          : null}
      </div >
    </div>
  );
};

export const redirectGroup = (base: IColBase, colWidths: number[], orientation: OrientationType) => (group: GridColumn) => tableGroup({ ...base, group }, colWidths, orientation);

const tableGroup = ({ group: { items, groupId, groupTitle }, ...rest }: IGroup, colWidths: number[], orientation: OrientationType): ColProps<KTC & IGridEntry> => {
  if (!groupId)
    return tableCol({ ...rest, th: items[0] }, colWidths, orientation);

  return {
    title: groupTitle,
    children: items.map(redirect({ ...rest }, colWidths, orientation)),
  };
};

interface IColBase {
  pivot: boolean;
  ref: React.MutableRefObject<HTMLDivElement>;
  fixedCols: number;
  noWrap?: boolean;
}

interface ICol extends IColBase {
  th: TableHeaderMagnitude;
}

interface IGroup extends IColBase {
  group: GridColumn;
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

const tableCol = ({ fixedCols, th, pivot, noWrap }: ICol, colWidths: number[], orientation: OrientationType): ColProps<KTC & IGridEntry> => {
  const wrappedTitle = noWrap || th.noWrap ? <span>{th.label}</span> : renderTextWithLineBreaks(th.wrappedValue ? th.label : breakUnitTitle(th.label));
  const colWidth = colWidths[th.order];
  let column: ColProps<KTC & IGridEntry> = {
    key: th.name,
    name: th.name,
    className: "xm-col",
    title: <TableTooltip title={th.label}>{wrappedTitle}</TableTooltip>,
    // minWidth: colWidths[th.order] || (th.styleClass === TABLE_STYLE_CLASS.thermometer ? 150 : undefined),
    width: colWidth,
    dataIndex: ['data', th.order, 'value'],
    plainRender: th.styleClass === TABLE_STYLE_CLASS.thermometer || th.styleClass === TABLE_STYLE_CLASS.gantt || th.tags || undefined,
    fixed: th.order < fixedCols,
    render: renderCol(th, pivot, orientation, colWidth),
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

  if (!th.disable?.search && !pivot)
    column.filter = getFilter(th);

  return column;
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

const renderCol = (th: TableHeaderMagnitude, pivot: boolean, orientation: OrientationType, colWidth?: number) =>
  function renderColumn(val, { data }: KTC, index: number): FormatResult {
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

    // In pivot mode the conversion metadata (unit/magnitude/...) lives on the
    // row's property header at data[0], not on the generic Value column `th` —
    // use it so the trim check measures the displayed value, not the raw one.
    const convSrc = (pivot && th.order !== 0) ? (data[0] as unknown as TableHeaderMagnitude) : th;
    const convertedValue = convertToCorrectValue(cell.value, {
      number: convSrc.number,
      decimal: convSrc.decimal,
      unit: convSrc.unit,
      magnitude: convSrc.magnitude,
    },
      th.styleClass
    );

    const textWidth = measureTextWidth(TextUtil.collapseWhitespace(convertedValue.toString()), `${th.styleClass ? `${th.styleClass} ` : ''}${XM_FONT_FAMILY}`) + 12 + 1;
    // if (th.trim && !cell.noTrim && !cell.styleClass && !th.styleClass && !th.number && textWidth > colWidth.width) {
    if (textWidth > colWidth) { // colWidth + 4
      const trimmedElement = <div className="d-flex-row">
        {styled}
        <Button className="xm-cell-modal-btn" size="small" type="text" title="Show full in modal"
          onClick={ev => {
            ev.preventDefault();
            ev.stopPropagation();
            GLOB.app.modal.info({
              title: th.label,
              mask: { closable: true },
              content: <div className="xm-cell-modal">
                {cell.value.map((v, i) => <span key={String(v) + i}>{linkedValue(v, cell.url[i])} </span>)}
              </div>
            });
          }}><EllipsisOutlined /></Button>
      </div>;
      return <CellTooltip tip={tooltipText} isNumber={isNumber} content={trimmedElement} />;
    }

    // Always show tooltip - use tooltip if available, otherwise fallback to value
    return <CellTooltip tip={tooltipText} isNumber={isNumber} content={styled} styleClass={th.styleClass} />;
  };

//TODO: component -> function
const CellTooltip: FC<{ tip: string, isNumber: boolean, content: ReactNode, styleClass?: TableStyleClass; }> = ({ tip, isNumber, content, styleClass, ...props }) => {
  return <TableTooltip title={tip}>{
    styleClass == TABLE_STYLE_CLASS.healthStatus ?
      content :
      <div style={{ textAlign: isNumber ? 'right' : 'left' }}>{content}</div>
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
      const node: ReactElement = <div>{(value as string).split("\n").map((val) => {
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
      const node: ReactElement = <div>{(value as string).split("\n").map((val, index) => {
        if (index > 0) {
          const match = /(.*)(ready|ghost).*/.exec(val);
          if (match) {
            return <span key={match[1]} style={{ color: "green" }}>{val}<br /></span>;
          } else {
            return <span key={val} style={{ color: "red" }}>{val}<br /></span>;
          }
        }
        return <span key={val}>{val}<br /></span>;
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

export default Table;