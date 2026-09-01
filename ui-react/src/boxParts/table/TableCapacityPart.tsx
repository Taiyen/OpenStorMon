import { CapacityTableBase, CapacityTableColumn, CapacityTableHeader, Export } from "@dto/pageResponse.dto";
import { UnitUtil } from "@dto/util/UnitUtil";
import { FC, useMemo, useRef, useState } from "react";
import { GridScope, TableTooltip } from "src/component/grid/Grid";
import { XmLink } from "src/component/link/XmLink";
import XmTableUtil from "src/component/tableUtil/XmTableUtil";
import { GLOB } from "src/util/Glob";
import { TextUtil } from "src/util/TextUtil";
import { BoxPart } from "../BoxPart";
import { getColName, renderTextWithLineBreaks } from "./Table";

class CapacityTableHeaderLabel extends CapacityTableHeader {
  label: JSX.Element;
  name: string;
}

const numericSort = (col: number) => {
  return (l: Record<string, CapacityTableColumn>, r: Record<string, CapacityTableColumn>) => Number(l[col].value) - Number(r[col].value);
};

const mapCapacityExportHeaders = (cols: CapacityTableHeader[]) => {
  if (cols && cols.length > 0) {
    return cols.map(th => {
      const value = th.value.replaceAll("\n", "");
      return `${value}${th.number ? ` [${th.prefix || ''}${th.shortcut || th.thermometer && '%' || 'B'}]` : ''}`;
    });
  }
  return [];
};

const getDisplayLabel = (cth: CapacityTableHeader) => {
  let value = cth.wrappedValue ?? cth.value;
  if (cth.number) value = `${value}${value.endsWith("\n") ? '' : ' '}[${cth.prefix || ''}${cth.shortcut || cth.thermometer && '%' || 'B'}]`;
  return renderTextWithLineBreaks(value);
};

function arrayToRecord(row: CapacityTableColumn[]): Record<string, CapacityTableColumn> {
  return row.reduce((recordObj, cell, keyIndex) => {
    recordObj[keyIndex] = cell;
    return recordObj;
  }, {});
}

const TableCapacityPart: FC<BoxPart<CapacityTableBase>> = props => {

  const mapCapacityExport = (prev: Export, data: Record<string, CapacityTableColumn>[], cols?: CapacityTableHeader[], dontConvert?: boolean) => {
    return {
      ...prev,
      body: {
        ...prev?.body,
        values: mapCapacityExportValues(data, cols, dontConvert),
        headers: mapCapacityExportHeaders(cols) || prev?.body["headers"] || [],
      }
    };
  };

  const mapCapacityExportValues = (data: Record<string, CapacityTableColumn>[], cols?: CapacityTableHeader[], dontConvert?: boolean) => {
    if (cols && cols.length > 0) {
      return data.map((item: Record<string, CapacityTableColumn>) => {
        if (item && Object.keys(item).length > 0) {
          return Object.values(item).map((data: CapacityTableColumn, index: number) => {
            if (dontConvert) {
              return data.value;
            }
            return mapCell(data, index).value;
          });
        }
        return [];
      });
    }
    return data.map((item: Record<string, CapacityTableColumn>) => {
      if (item && Object.keys(item).length > 0) {
        return Object.values(item).map((data: CapacityTableColumn) => data.value).join(", ");
      }
      return "";
    });
  };

  const [gs] = useState(() => new GridScope<Record<string, CapacityTableColumn>>());
  const [filteredExport, setFilteredExport] = useState<Export>(mapCapacityExport(props?.box?.export, props.box.rows.map(arrayToRecord), props.box.header));
  const [tableKey, setTableKey] = useState<string>(Math.random().toString());
  const [useReset, setUseReset] = useState(false);
  const data = useMemo(() => props.box.rows.map(row => arrayToRecord(row.map(mapCell))), [props.box.rows]);
  const summary = useMemo(() => props.box.summaryRow?.map(mapCell), [props.box.summaryRow]);

  const ref = useRef<HTMLDivElement>();
  const headers = useMemo<CapacityTableHeaderLabel[]>(() => {
    return props.box.header.map(cth => ({
      ...cth, name: getColName(cth),
      label: getDisplayLabel(cth)
    }));
  }, [props.box.header]);

  interface HeaderGroup { parentHeader?: string; items: CapacityTableHeaderLabel[]; };
  const groupedHeaders = useMemo<HeaderGroup[]>(() => {
    const result: HeaderGroup[] = [];
    for (const header of headers) {
      const last = result[result.length - 1];
      if (header.parentHeader && last?.parentHeader === header.parentHeader) {
        last.items.push(header);
      } else {
        result.push({ parentHeader: header.parentHeader, items: [header] });
      }
    }
    return result;
  }, [headers]);

  const resetFilters = (key: string) => {
    setTableKey(key);
    setFilteredExport(mapCapacityExport(props?.box?.export, props.box.rows.map(arrayToRecord), props.box.header));
    setUseReset(false);
  };

  function mapCell(cell: CapacityTableColumn, col: number) {
    //TODO: rework tables without prerender KTC
    cell = { ...cell };
    const th = props.box.header[col];
    if (th.number && cell.value != null) {
      cell.value = UnitUtil.convertSI(cell.value as number, th.prefix).toFixed(th.decimal ?? 2);
      if (cell.value === "-0.0") {
        cell.value = "0.0"; // Fix for -0.0 display issue
      } else if (cell.value === "-0.00") {
        cell.value = "0.00"; // Fix for -0.00 display issue
      }
    }
    return cell;
  }

  return <div className="xm-table-flex-col" ref={ref} data-testid="capacity-table">
    {props.url && <XmTableUtil
      useReset={true}
      useExport={props?.box?.export ? true : false}
      useDashboard={{ tabName: props.tabName, subTabName: props.subTabName, tabId: props.tabId, dashUrl: props.url, id: props.box.id }}
      export={filteredExport}
      exportableTypes={{ PDF: false }}
      setTableKey={resetFilters}
      size="medium"
      activeReset={useReset}
    />}
    <gs.Grid key={tableKey} dataSource={data} rowKey={record => Object.values(record).map(c => c.value).filter(v => typeof v === 'string').join()}
      tableLayout="fixed"
      className={"xm-table-part"} scroll={{ x: true }} summaryRow={summary}
      onChange={(pagination, filters, sorter, extra) => {
        if (filters) {
          for (const key in filters) {
            if (filters[key]?.length !== null) {
              setUseReset(true);
              break;
            }
          }
        }
        if (props?.box?.export) {
          setFilteredExport(mapCapacityExport(props?.box?.export, extra.currentDataSource, props.box.header, true));
        }
      }}>
      {groupedHeaders.flatMap((group, gi) => {
        const cols = group.items.map(th =>
          <gs.Col key={th.order} className="xm-col" title={<TableTooltip title={th.value}>{th.label}</TableTooltip>}
            minWidth={TextUtil.measureText(th.label, 'min-content', ref.current?.querySelector('th') || ref.current) + GridScope.TH_EXTRA_WIDTH}
            dataIndex={[th.order, 'value']} plainRender={th.thermometer}
            filter={{ field: [th.order, 'value'], type: th.number ? 'number' : 'string' }}
            sorter={th.number ? numericSort(th.order) : (l, r) => GLOB.naturalSort(l[th.order].value, r[th.order].value)}
            render={(value, record: Record<string, CapacityTableColumn>, index) => {
              const cell = record[th.order];
              if (th.thermometer) {
                return <meter value={cell.value} min="0" max="100" optimum={0} low={80} high={95} style={{ width: '100%' }}
                  title={cell.tooltip || (cell.value == null ? 'No data' : (cell.value + '% of storage capacity used (timestamp)'))}>{cell.value}</meter>;
              } else if (th.number && cell.value != null) {
                return cell.value;
              } else if (cell.url) {
                return <XmLink className="td-link" to={GLOB.menuService.getRouteLink(cell.url)}> {cell.value}</XmLink>;
              } else {
                return cell.value;
              }
            }} />
        );
        if (group.parentHeader) {
          return [<gs.Col key={group.parentHeader + gi} title={group.parentHeader}>{cols}</gs.Col>];
        }
        return cols;
      })}
    </gs.Grid >
  </div>;
};

export default TableCapacityPart;