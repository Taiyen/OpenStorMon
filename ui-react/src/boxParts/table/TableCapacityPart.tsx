import { CapacityTableBase, CapacityTableColumn, CapacityTableHeader, Export } from "@dto/pageResponse.dto";
import { UnitUtil } from "@dto/util/UnitUtil";
import { FC, useMemo, useState, type JSX } from "react";
import { XmLink } from "src/component/link/XmLink";
import { TableTooltip, XmTableScope } from "src/component/table/XmTable";
import XmTableUtil from "src/component/tableUtil/XmTableUtil";
import { GLOB } from "src/util/Glob";
import { BoxPart } from "../BoxPart";
import { renderTextWithLineBreaks } from "./BoxTable";
import { useTableToolbar } from "./useTableToolbar";

type Row = Record<string, CapacityTableColumn>;

interface CapacityTableHeaderLabel extends CapacityTableHeader {
  label: JSX.Element;
}

interface HeaderGroup {
  parentHeader?: string;
  items: CapacityTableHeaderLabel[];
}

const numericSort = (col: number) => (l: Row, r: Row) => Number(l[col].value) - Number(r[col].value);

/** Unit suffix shown after a numeric header, e.g. `[GB]` or `[%]`. */
const getUnitLabel = (th: CapacityTableHeader) => `[${th.prefix || ''}${th.shortcut || th.thermometer && '%' || 'B'}]`;

const mapCapacityExportHeaders = (cols: CapacityTableHeader[]) =>
  cols.map(th => {
    const value = th.value.replaceAll("\n", "");
    return th.number ? `${value} ${getUnitLabel(th)}` : value;
  });

const getDisplayLabel = (th: CapacityTableHeader) => {
  let value = th.wrappedValue ?? th.value;
  if (th.number) value = `${value}${value.endsWith("\n") ? '' : ' '}${getUnitLabel(th)}`;
  return renderTextWithLineBreaks(value);
};

const arrayToRecord = (row: CapacityTableColumn[]): Row => Object.fromEntries(row.map((cell, i) => [i, cell]));

//TODO: rework tables without prerender KTC
const mapCell = (cell: CapacityTableColumn, th: CapacityTableHeader): CapacityTableColumn => {
  if (!th.number || cell.value == null) return cell;
  let value = UnitUtil.convertSI(cell.value as number, th.prefix).toFixed(th.decimal ?? 2);
  // toFixed keeps the sign of negative zero
  if (value === "-0.0" || value === "-0.00") value = value.slice(1);
  return { ...cell, value };
};

const mapCapacityExportValues = (data: Row[], cols: CapacityTableHeader[], dontConvert?: boolean) =>
  data.map(item => Object.values(item ?? {}).map((cell, i) => dontConvert ? cell.value : mapCell(cell, cols[i]).value));

const mapCapacityExport = (prev: Export, data: Row[], cols: CapacityTableHeader[], dontConvert?: boolean): Export => ({
  ...prev,
  body: {
    ...prev?.body,
    values: mapCapacityExportValues(data, cols, dontConvert),
    headers: mapCapacityExportHeaders(cols),
  }
});

const TableCapacityPart: FC<BoxPart<CapacityTableBase>> = props => {
  const { header, rows, summaryRow } = props.box;

  const [tscope] = useState(() => new XmTableScope<Row>());
  const { tableKey, filteredExport, useReset, resetFilters, handleChange } = useTableToolbar<Row>({
    buildInitialExport: () => mapCapacityExport(props.box.export, rows.map(arrayToRecord), header),
    buildFilteredExport: (_prev, filteredRows) => mapCapacityExport(props.box.export, filteredRows, header, true),
  });
  const data = useMemo(() => rows.map(row => arrayToRecord(row.map((cell, i) => mapCell(cell, header[i])))), [rows, header]);
  const summary = useMemo(() => summaryRow?.map((cell, i) => mapCell(cell, header[i])), [summaryRow, header]);

  const groupedHeaders = useMemo<HeaderGroup[]>(() => {
    const result: HeaderGroup[] = [];
    for (const th of header) {
      const item: CapacityTableHeaderLabel = { ...th, label: getDisplayLabel(th) };
      const last = result[result.length - 1];
      if (th.parentHeader && last?.parentHeader === th.parentHeader) {
        last.items.push(item);
      } else {
        result.push({ parentHeader: th.parentHeader, items: [item] });
      }
    }
    return result;
  }, [header]);

  return <div className="xm-table-with-toolbar" data-testid="capacity-table">
    {props.url && <XmTableUtil
      useReset={true}
      useExport={!!props.box.export}
      useDashboard={props.box.disableImport ? undefined : { tabName: props.tabName, subTabName: props.subTabName, tabId: props.tabId, dashUrl: props.url, id: props.box.id }}
      export={filteredExport}
      exportableTypes={{ PDF: false }}
      setTableKey={resetFilters}
      size="medium"
      activeReset={useReset}
    />}
    <tscope.XmTable key={tableKey} dataSource={data} rowKey={record => Object.values(record).map(c => c.value).filter(v => typeof v === 'string').join()}
      tableLayout="fixed"
      // Fills the tile on either dashboard; on a capacity page it declines on its own, since
      // generateContentWithPredictions always puts a note or prediction graphs under the table.
      fillHeight
      summaryRow={summary}
      renderProps={{ noClipboard: false }}
      onChange={handleChange}>
      {groupedHeaders.flatMap((group, gi) => {
        const cols = group.items.map(th =>
          <tscope.Col key={th.order} className="xm-col" title={<TableTooltip title={th.value}>{th.label}</TableTooltip>}
            dataIndex={[th.order, 'value']} plainRender={th.thermometer}
            filter={{ field: [th.order, 'value'], type: th.number ? 'number' : 'string' }}
            sorter={th.number ? numericSort(th.order) : (l, r) => GLOB.naturalSort(l[th.order].value, r[th.order].value)}
            render={(_value, record: Row) => {
              const cell = record[th.order];
              if (th.thermometer) {
                return <meter value={cell.value} min="0" max="100" optimum={0} low={80} high={95} style={{ width: '100%' }}
                  title={cell.tooltip || (cell.value == null ? 'No data' : (cell.value + '% of storage capacity used (timestamp)'))}>{cell.value}</meter>;
              }
              if (cell.url && !(th.number && cell.value != null)) {
                return <XmLink className="td-link" to={GLOB.menuService.getRouteLink(cell.url)}> {cell.value}</XmLink>;
              }
              return cell.value;
            }} />
        );
        if (group.parentHeader) {
          return [<tscope.Col key={group.parentHeader + gi} title={group.parentHeader}>{cols}</tscope.Col>];
        }
        return cols;
      })}
    </tscope.XmTable>
  </div>;
};

export default TableCapacityPart;
