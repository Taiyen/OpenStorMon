import { UNIT } from "@const/subsystemMetricsResponse.constants";
import { Export, Help, OrientationType, SavingsConfig, TableContentRequest } from '@dto/pageResponse.dto';
import { DateUtil } from "@dto/util/DateUtil";
import { UnitUtil } from "@dto/util/UnitUtil";
import AdvisorSavings from "@parts/table/advisorSavings/AdvisorSavings";
import { Dispatch, FC, SetStateAction, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GridScope } from 'src/component/grid/Grid';
import { GridTableType, RenderProps } from "src/component/grid/gridTypes";
import { IconSize } from 'src/component/tableUtil/XmResetFilterIcon';
import XmTableUtil from "src/component/tableUtil/XmTableUtil";
import { Const } from "src/data/Const";
import { redirectGroup } from './Table';
import './table.less';
import { GridColumn, KTC } from './utils';

interface Props {
  columns: GridColumn[];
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
  gridType?: GridTableType;
  horizontalVirtualization?: boolean;
  maxVisibleColumns?: number;
  contentRequest?: TableContentRequest;
  help?: Help;
  savingsConfig?: SavingsConfig;
}

export const mapTableGroupHeaderToSingleLevelTitles = (headers: GridColumn[]): string[] => {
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

export const mapTableGroupHeaderExportValues = (data: KTC[], headers: GridColumn[]): any[][] => {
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
    gridType = 'virtual',
    horizontalVirtualization,
    maxVisibleColumns,
    // contentRequest,
    // help,
    savingsConfig,
  } = props;

  const [gs] = useState(() => new GridScope<KTC>(gridType));
  const [filteredExport, setFilteredExport] = useState<Export>({
    ...Const.DEFAULT_EXPORT,
    body: {
      headers: mapTableGroupHeaderToSingleLevelTitles(columns),
      values: mapTableGroupHeaderExportValues(data, columns),
    }
  });
  const [useReset, setUseReset] = useState(false);
  const [key, setKey] = useState(() => Date.now().toString());
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setFilteredExport((prevExport) => {
      return {
        ...prevExport,
        body: {
          headers: mapTableGroupHeaderToSingleLevelTitles(columns),
          values: mapTableGroupHeaderExportValues(data, columns),
        },
      };
    });
  }, [columns, data]);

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

  const memoizedColumns = useMemo(
    () =>
      columns.map(
        redirectGroup({ fixedCols, pivot: false, ref, noWrap: headerNoWrap }, [], orientation)
      ),
    [columns, fixedCols, headerNoWrap, orientation]
  );

  const shouldShowReset = useMemo(
    () => columns?.some((c) => c.items?.some((th) => !th.disable?.search)) ?? false,
    [columns]
  );

  const gridClassName = useMemo(
    () => `xm-table-part ${fixedCols || stretch ? 'xm-table-fill' : ''}`,
    [fixedCols, stretch]
  );

  const containerClassName = useMemo(
    () => `xm-table-header-group xm-table-flex-col ${!fixedCols && !stretch ? 'xm-table-layout-fit' : ''}`,
    [fixedCols, stretch]
  );

  const resetFilters = useCallback(
    (key: string) => {
      setKey(key);
      setFilteredExport({
        ...Const.DEFAULT_EXPORT,
        body: {
          headers: mapTableGroupHeaderToSingleLevelTitles(columns),
          values: mapTableGroupHeaderExportValues(data, columns),
        }
      });
      setUseReset(false);
      setDefaultVisibleRowIds();
    },
    [columns]
  );

  function setDefaultVisibleRowIds() {
    setVisibleRowIds(data.map(x => x.key));
  }

  const [visibleRowIds, setVisibleRowIds] = useState<(string | number)[]>([]);

  useEffect(() => {
    setDefaultVisibleRowIds();
  }, [data]);

  const handleTableChange =
    (_pagination, filters, _sorter, extra) => {
      if (filters) {
        const hasActiveFilters = Object.values(filters).some(
          (filterValue) => Array.isArray(filterValue) && filterValue.length > 0
        );
        if (hasActiveFilters) setUseReset(true);
      }

      setVisibleRowIds(extra.currentDataSource.map(x => x.key));

      const updatedExport = {
        ...Const.DEFAULT_EXPORT,
        body: {
          headers: mapTableGroupHeaderToSingleLevelTitles(columns),
          values: mapTableGroupHeaderExportValues(extra.currentDataSource, columns),
        }
      };
      setFilteredExport(updatedExport);
    };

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
      <div className={containerClassName} ref={ref}>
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
            <gs.Grid
              key={key}
              dataSource={data}
              columns={memoizedColumns}
              className={gridClassName}
              scroll={{ x: 'max-content', y: `calc(100vh - 430px)` }}
              sticky={true}
              renderProps={renderProps}
              horizontalVirtualization={horizontalVirtualization}
              maxVisibleColumns={maxVisibleColumns}
              onChange={handleTableChange}
            />
          </div>
        )}
      </div>
    </>
  );
};

export default TableHeaderGroup;
