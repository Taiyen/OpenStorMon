import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Export, StartEnd, TableCell, TableGroupHeader, TableHeader, TableHeaderGroupBox as TableHeaderGroupBoxDTO, TableRowsResponseDTO } from "@dto/pageResponse.dto";
import { DateUtil } from '@dto/util/DateUtil';
import { UnitUtil } from '@dto/util/UnitUtil';
import TableHeaderGroup from "@parts/table/TableHeaderGroup";
import { AxiosError } from 'axios';
import { FC, useEffect, useState } from "react";
import { Log } from 'src/service/log.service';
import { postApi } from 'src/util/apiCalls';
import { useAppGlobStore } from "../../appGlobalStore";
import { BoxPart } from "../BoxPart";
import { BoxColumn, KTC, getAddColProps } from './utils';

const TableHeaderGroupPart: FC<BoxPart<TableHeaderGroupBoxDTO & { export?: Export; }>> = ({ box }) => {
  const [columns, data] = useGroupHeaderTable(box);

  return <TableHeaderGroup
    columns={columns}
    data={data}
    orientation={box.orientation}
    export={box.export}
    fixedCols={box.fixedCols}
    stretch={box.stretch}
    label={box.label}
    visibleRows={box.visibleRows}
    horizontalVirtualization={box.horizontalVirtualization}
    maxVisibleColumns={box.maxVisibleColumns}
    contentRequest={box.contentRequest}
    help={box.help}
    savingsConfig={box.savingsConfig}
  />;
};

interface BoxColumnGroup extends BoxColumn {
  magnitude?: number;
  order: number;
}

const useGroupHeaderTable = ({ header, rows, contentRequest, ...rest }: TableHeaderGroupBoxDTO): [BoxColumnGroup[], KTC[]] => {
  const [data, setData] = useState<KTC[]>([]);
  const [tableColumns, setTableColumns] = useState<BoxColumnGroup[]>([]);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const syncBox = useAppGlobStore(state => state.syncBoxCtx);
  const interval = syncBox?.interval;
  const syncStart = syncBox?.start;
  const syncEnd = syncBox?.end;
  const syncZoomStart = syncBox?.zoomStart;
  const syncZoomEnd = syncBox?.zoomEnd;

  useEffect(() => {
    const data: KTC[] = [];
    const tableColumns: BoxColumnGroup[] = [];

    function buildData(rows: TableCell[][]) {
      rows.forEach((tca, index) => data.push({ key: index, data: tca, rendered: {} }));
      tableColumns.length = 0;
      let filterAbleHeader = [...header];
      for (const grp of rest.groups) {
        const { shortcut, group, id, prefix, unit, multiplier } = grp;
        const groupId = id ?? group;
        let headerOfGroup: TableGroupHeader[] = [];
        [filterAbleHeader, headerOfGroup] = removeTypeFrom(groupId, filterAbleHeader);
        if (!headerOfGroup?.length) continue;
        const itemBase = { value: group, shortcut, unit };
        const { magnitude, label } = getAddColProps(prefix ? { ...itemBase, prefix, multiplier } : { ...itemBase, rows, order: headerOfGroup[0].order });
        const newGroup: BoxColumnGroup = { groupId, groupTitle: label, items: [], magnitude: magnitude, order: Math.min(...headerOfGroup.map(h => h.order)) };
        headerOfGroup.forEach(header => processColumn({ ...header, ...grp }, { rows, inGroup: true, data, header, newGroup }));
        tableColumns.push(newGroup);
      }

      filterAbleHeader.reverse().forEach(col => {
        const newGroup: BoxColumnGroup = { items: [], order: col.order };
        const { shortcut, unit, multiplier, defaultPrefix, wrappedValue } = col;
        const prefix = col.prefix ? col.prefix : defaultPrefix;
        const itemBase = { value: col.value.split(" [")[0], shortcut, unit, wrappedValue };
        if (col.number) {
          const { magnitude, label } = getAddColProps(prefix ? { ...itemBase, prefix, multiplier } : { ...itemBase, rows, order: col.order });
          col.value = label || col.value;
          newGroup.magnitude = magnitude || undefined;
        }
        processColumn({ ...col, trim: col.trimLength ? col.trim : false }, { rows, inGroup: true, data, header: col, newGroup });
        tableColumns.unshift(newGroup);
      });
      tableColumns.sort((a, b) => a.order - b.order);
      setTableColumns(tableColumns);
      setData(data);
    }

    const fetchData = async () => {
      if (!contentRequest) {
        Log.warn('No data in table!');
        return;
      }

      let start = contentRequest.body.start;
      let end = contentRequest.body.end;

      if (interval) {
        if (syncZoomEnd && syncZoomStart) {
          start = syncZoomStart;
          end = syncZoomEnd;
        }
        else if (interval === 'custom') {
          start = syncStart;
          end = syncEnd;
        }
        else if (interval === 'day') {
          const startEnd = DateUtil.initShort();
          start = startEnd.startDay;
          end = startEnd.endShort;
        } else {
          const se = DateUtil.initLong();
          end = se.endLong;
          switch (interval) {
            case 'week':
              start = se.startWeek;
              break;
            case 'month':
              start = se.startMonth;
              break;
            case 'year':
              start = se.startYear;
          }
        }
      }

      try {
        const resp = await postApi<TableRowsResponseDTO, StartEnd>(contentRequest.url, { ...contentRequest.body, start, end });
        buildData(resp.data.data);
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        Log.error(axiosError.response?.data?.message || 'Failed to get table data!', axiosError);
      } finally {
      }
    };

    // Fetch data when:
    // - date range changes (user selected new date)
    // - no rows provided (lazy loading)
    // - refresh triggered (auto-refresh)
    if (!rows || refreshTrigger > 0) {
      void fetchData();
    } else {
      buildData(rows);
    }

  }, [rows, interval, syncStart, syncEnd, syncZoomEnd, syncZoomStart, refreshTrigger, contentRequest, header, rest.groups]);

  // Auto refresh effect - every 2 minutes (only for today's date)
  useEffect(() => {
    if (!contentRequest) {
      return;
    }

    if (rows) {
      return;
    }

    // Check if the selected date is today
    const isToday = () => {
      const currentRange = {
        start: contentRequest.body.start,
        end: contentRequest.body.end
      };

      const now = new Date();
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 1000;
      const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59).getTime() / 1000;

      return currentRange.start >= todayStart && currentRange.end <= todayEnd;
    };

    // Only enable auto-refresh for today's date
    if (!isToday()) {
      return;
    }

    // TODO: This should use box.reload value instead of hardcoded 2 minutes
    // Currently box.reload is ignored for TableHeaderGroupPart (only used in TablePart via useReloadPage)
    const REFRESH_INTERVAL_MS = 2 * 60 * 1000; // 2 minutes

    const triggerRefresh = () => {
      setRefreshTrigger(prev => prev + 1);
    };

    // Set up regular interval
    const intervalId = setInterval(triggerRefresh, REFRESH_INTERVAL_MS);

    // Cleanup interval
    return () => clearInterval(intervalId);
  }, [rows, contentRequest]);


  return [tableColumns, data];
};

// returns array where each index don`t contain given type and filtered array
const removeTypeFrom = (groupType: string, header: TableGroupHeader[]): [TableGroupHeader[], TableGroupHeader[]] => {
  const filteredHeader: TableGroupHeader[] = [];
  const resultOfFiltering: TableGroupHeader[] = [];
  header.forEach(col => {
    if (!col.group || col.group !== groupType) {
      filteredHeader.push(col);
      return;
    }

    resultOfFiltering.push(col);
  });

  return [filteredHeader, resultOfFiltering];
};

interface IProcessColumn {
  data: KTC[];
  header: TableGroupHeader;
  newGroup: BoxColumnGroup;
  rows: TableCell[][];
  inGroup: boolean;
}

const processColumn = (col: TableHeader, { data, header, newGroup, rows, inGroup }: IProcessColumn) => {
  const { shortcut, order, value, unit, number, prefix, multiplier } = col;
  const colName = (header.group || '') + value;
  if (!number || !unit || unit === UNIT.timestamp) {
    newGroup.items.push({ ...header, ...col, label: value, magnitude: null, name: colName });
    data.forEach(ktc => { ktc.rendered[colName] = { value: ktc.data[order].value.join() }; });
    return;
  }

  // It isn`t excepted number value to has more then one value in array. For that reason there is used 0 index => ktc.data[col.order].value[0].
  // Report any case where number value length is greater then 1.
  const setRenderer = (magnitude: number) => data.forEach(ktc => { ktc.rendered[colName] = { value: UnitUtil.roundValue(ktc.data[order].value[0], magnitude, unit) }; });
  if (inGroup) {
    newGroup.items.push({ ...header, ...col, label: value, magnitude: newGroup.magnitude, name: colName, decimal: header.decimal ?? col.decimal });
    setRenderer(newGroup.magnitude);
    return;
  }

  const itemBase = { value, shortcut, unit };
  const { magnitude, label, labelForExport } = getAddColProps(prefix ? { ...itemBase, prefix, multiplier } : { ...itemBase, rows, order });
  const item = { ...header, label: value, magnitude: magnitude };
  newGroup.items.push({ ...item, ...col, label, labelForExport, name: colName });
  setRenderer(magnitude);
};

export default TableHeaderGroupPart;