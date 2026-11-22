import { UNIT } from "@const/subsystemMetricsResponse.constants";
import { Export, Help, OrientationType, SavingsConfig, TableContentRequest } from '@dto/pageResponse.dto';
import { DateUtil } from "@dto/util/DateUtil";
import { UnitUtil } from "@dto/util/UnitUtil";
import AdvisorSavings from "@parts/table/advisorSavings/AdvisorSavings";
import { Dispatch, FC, SetStateAction, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { XmTableScope } from 'src/component/table/XmTable';
import { RenderProps, XmTableType } from "src/component/table/tableTypes";
import { IconSize } from 'src/component/tableUtil/XmResetFilterIcon';
import XmTableUtil from "src/component/tableUtil/XmTableUtil";
import { Const } from "src/data/Const";
import { buildValueFilters, ColWidthContext, redirectGroup } from './BoxTable';
import './table.less';
import { useTableToolbar } from './useTableToolbar';
import { BoxColumn, KTC } from './utils';

interface Props {
  columns: BoxColumn[];
  data: KTC[];
  export?: Export;
  fixedCols?: number;
  headerNoWrap?: boolean;
  orientation: OrientationType;
  stretch?: boolean;
  visibleRows?: number;
  setTableExport?: Dispatch<SetStateAction<Export>>;
  iconsSize?: IconSize;
  label?: string;
  tableType?: XmTableType;
  horizontalVirtualization?: boolean;
  maxVisibleColumns?: number;
  contentRequest?: TableContentRequest;
  help?: Help;
  savingsConfig?: SavingsConfig;
}

export const mapTableGroupHeaderToSingleLevelTitles = (headers: BoxColumn[]): string[] => {
  const cols = [];
  for (const header of headers) {
    if (header.items && header.items.length > 0) {
      for (const item of header.items) {
        cols.push(header.groupTitle ? `${item.label} ${header.groupTitle}` : item.label);
      }
    } else {
      cols.push(header.groupTitle);
    }
  }
  return cols;
};

export const mapTableGroupHeaderExportValues = (data: KTC[], headers: BoxColumn[]): any[][] => {
  const flatHeader = headers.flatMap((col) => col.items ?? []);
  const values = data.map((item) => {
    if (item.data && item.data.length > 0) {
      return item.data.map((dataItem, index) => {
        const header = flatHeader[index];
        if (header?.unit === UNIT.timestamp) {
          return dataItem.value.map(v => Number.isNaN(Number(v)) ? v : DateUtil.getDateISO(new Date((Number(v) * 1000)).toISOString(), true)).join(", ");
        } else if (header.unit && header.shortcut && header.prefix) {
          return dataItem.value.map(v => {
            if (Number.isNaN(Number(v)) || v === null || v === undefined) return v;
            const val = UnitUtil.convertSI(Number(v), header.prefix, header.unit);
            return header.decimal || header.decimal === 0 ? Number(val).toFixed(header.decimal) : val;
          }).join(", ");
        }
        return dataItem.value.join(", ");
      });
    }
  });
  return values;
};

const TableHeaderGroup: FC<Props> = (props) => {

  const {
    columns,
    data,
    // export: exportProp,
    fixedCols,
    headerNoWrap,
    orientation,
    stretch,
    iconsSize = 'medium',
    label,
    tableType = 'virtual',
    horizontalVirtualization,
    maxVisibleColumns,
    visibleRows,
    // contentRequest,
    // help,
    savingsConfig,
  } = props;

  const [tscope] = useState(() => new XmTableScope<KTC>(tableType));
  // When rendered inside a TableGroupBox, share column widths with the other
  // tables in the group so their columns line up (no-op default when standalone).
  const { colWidths, reportWidths } = useContext(ColWidthContext);
  const ref = useRef<HTMLDivElement>(null);
  const [visibleRowIds, setVisibleRowIds] = useState<(string | number)[]>([]);
  const setDefaultVisibleRowIds = () => setVisibleRowIds(data.map(x => x.key));

  const { tableKey, filteredExport, useReset, resetFilters, handleChange } = useTableToolbar<KTC>({
    buildInitialExport: () => ({
      ...Const.DEFAULT_EXPORT,
      body: {
        headers: mapTableGroupHeaderToSingleLevelTitles(columns),
        values: mapTableGroupHeaderExportValues(data, columns),
      },
    }),
    buildFilteredExport: (_prev, rows) => ({
      ...Const.DEFAULT_EXPORT,
      body: {
        headers: mapTableGroupHeaderToSingleLevelTitles(columns),
        values: mapTableGroupHeaderExportValues(rows, columns),
      },
    }),
    resyncDeps: [columns, data],
    onChange: rows => setVisibleRowIds(rows.map(x => x.key)),
    onReset: setDefaultVisibleRowIds,
  });

  const { noTooltipColumns } = useMemo(() => {
    if (!columns?.length) {
      return { noTooltipColumns: [] };
    }

    const flatColumns = columns.flatMap((col) => col.items ?? []);
    const noTooltipColumns = flatColumns.map((item) => item.name);

    return {
      noTooltipColumns,
    };
  }, [columns]);

  const renderProps: RenderProps = useMemo(
    () => ({
      noClipboard: false,
      noTooltipColumns,
    }),
    [noTooltipColumns]
  );

  const valueFilters = useMemo(() => buildValueFilters(columns, data), [columns, data]);

  const memoizedColumns = useMemo(
    () =>
      columns.map(
        redirectGroup({ fixedCols, pivot: false, ref, noWrap: headerNoWrap, valueFilters }, colWidths, orientation)
      ),
    [columns, fixedCols, headerNoWrap, orientation, colWidths, valueFilters]
  );

  const shouldShowReset = useMemo(
    () => columns?.some((c) => c.items?.some((th) => !th.disable?.search)) ?? false,
    [columns]
  );

  useEffect(() => {
    setDefaultVisibleRowIds();
  }, [data]);

  const hasContent = !!(columns?.length && data?.length);

  return (
    <>
      {hasContent && savingsConfig && (
        <AdvisorSavings
          data={data}
          visibleRowIds={visibleRowIds}
          savingsConfig={savingsConfig}
        />
      )}
      <div className="xm-table-header-group xm-table-with-toolbar" ref={ref}>
        <XmTableUtil
          label={label}
          useReset={shouldShowReset}
          useExport={!!filteredExport}
          exportableTypes={{ PDF: false }}
          export={filteredExport}
          setTableKey={resetFilters}
          size={iconsSize}
          activeReset={useReset}
        />

        {hasContent && (
          <div className="xm-table-header-group-scroll">
            <tscope.XmTable
              key={tableKey}
              dataSource={data}
              columns={memoizedColumns}
              stretch={stretch}
              scroll={{ x: 'max-content' }}
              fillHeight
              visibleRows={visibleRows}
              sticky={true}
              renderProps={renderProps}
              horizontalVirtualization={horizontalVirtualization}
              maxVisibleColumns={maxVisibleColumns}
              onChange={handleChange}
              onWidthsComputed={reportWidths}
              // Once the group has fed back synced widths, switch to fixed layout
              // so the <col> widths are authoritative and stacked tables line up
              // (auto layout re-sizes columns to each table's own content). A
              // standalone table (no provider) keeps colWidths empty → stays auto.
              tableLayout={colWidths.length > 0 ? 'fixed' : 'auto'}
            />
          </div>
        )}
      </div>
    </>
  );
};

export default TableHeaderGroup;
