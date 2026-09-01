import { HwEventsHistory } from "@dto/healthStatus.dto";
import { Export } from "@dto/pageResponse.dto";
import { DateUtil } from "@dto/util/DateUtil";
import { DatePicker, TablePaginationConfig } from "antd";
import { FilterValue, SorterResult, TableCurrentDataSource } from "antd/es/table/interface";
import dayjs, { Dayjs } from "dayjs";
import { useState } from "react";
import { FaCircle } from "react-icons/fa";
import { useAppGlobStore } from "src/appGlobalStore";
import { GridScope } from "src/component/grid/Grid";
import { IGridEntry } from "src/component/grid/gridTypes";
import { XmLink } from "src/component/link/XmLink";
import XmTableUtil from "src/component/tableUtil/XmTableUtil";
import { Const } from "src/data/Const";
import { GLOB } from "src/util/Glob";
import { TextUtil } from "src/util/TextUtil";
import { ThemeUtil } from "src/util/ThemeUtil";
import HwEventSelect from "./HwEventSelect";
import "./HwEventsHistoryTable.less";

const { RangePicker } = DatePicker;

const DATETIME_FORMAT = `${DateUtil.DATETIME_FORMAT}:ss`;

interface Props {
  items: HwEventsHistory[];
  onRangeChange: (range: [Dayjs, Dayjs]) => void;
  range: [Dayjs, Dayjs];
  isLoading: boolean;
}

const HwEventsHistoryTable = ({ items, onRangeChange, range, isLoading }: Props) => {
  const [gs] = useState(() => new GridScope<HwEventsHistory>());
  const [divNode, setDivNode] = useState<HTMLDivElement>();

  const [useReset, setUseReset] = useState(false);
  const [key, setKey] = useState<string>(Math.random().toString());

  const resetFilters = (key: string) => {
    setKey(key);
    setExport({
      ...Const.DEFAULT_EXPORT,
      fileName: "hwevents_history",
      body: {
        headers: ["Status", "Item", "Type", "Start Triggers", "End Triggers", "Created", "Ended", "Duration (hours)", "Status reason"],
        values: mapValues(items)
      }
    });
    setUseReset(false);
  };

  const mapValues = (values: HwEventsHistory[]) => {
    return values.map((cfg) => {
      return [
        cfg.status,
        cfg.label,
        cfg.type,
        cfg.startTriggers.map(i => i.label).join(", "),
        cfg.endTriggers.map(i => i.label).join(", "),
        cfg.createdAt,
        cfg.endedAt,
        cfg.duration,
        cfg.reason
      ];
    });
  };

  const [exportProp, setExport] = useState<Export>({
    ...Const.DEFAULT_EXPORT,
    fileName: "hwevents_history",
    body: {
      headers: ["Status", "Item", "Type", "Start Triggers", "End Triggers", "Created", "Ended", "Duration (hours)", "Status reason"],
      values: mapValues(items)
    }
  });

  const onChange = (pagination: TablePaginationConfig, filters: Record<string, FilterValue | null>, sorter: SorterResult<HwEventsHistory & IGridEntry> | SorterResult<HwEventsHistory & IGridEntry>[], extra: TableCurrentDataSource<HwEventsHistory>) => {
    if (filters) {
      for (const key in filters) {
        if (filters[key]?.length !== null) {
          setUseReset(true);
          break;
        }
      }
    }

    setExport({
      fileName: "hwevents_history",
      method: "POST",
      url: "/api/exporter/v1/values",
      body: {
        headers: ["Status", "Item", "Type", "Start Triggers", "End Triggers", "Created", "Ended", "Duration (hours)", "Status reason"],
        values: mapValues(extra.currentDataSource)
      }
    });

  };

  const columns = [
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      sorter: (a, b) => GLOB.naturalSort(a.status, b.status),
      filter: {
        field: ['status'],
      },
      filterSearch: true,
      width: '5em',
      render: (status) => <div style={{ display: "flex", width: "100%", justifyContent: "center" }}><FaCircle className={`xm-hs`} style={{ color: `${ThemeUtil.getHsColors()[status]}` }} /></div>
    },
    {
      title: 'Item',
      dataIndex: 'label',
      key: 'label',
      filter: {
        field: ['label'],
      },
      filterSearch: true,
      minWidth: '10em',
      sorter: (a, b) => GLOB.naturalSort(a.label, b.label),
      render: (val, record) => {
        return record.url ? <XmLink to={GLOB.menuService.getRouteLink(record.url)}>{val}</XmLink> : <span>{val}</span>;
      },
    },
    {
      title: 'Type',
      dataIndex: 'type',
      key: 'type',
      filter: {
        field: ['type'],
      },
      minWidth: '6em',
      filterSearch: true,
      sorter: (a, b) => GLOB.naturalSort(a.type, b.type),
    },
    {
      title: 'Start Triggers',
      dataIndex: 'startTriggers',
      key: 'startTriggers',
      className: 'xm-col-no-pad',
      minWidth: '12em',
      trim: true,
      trimLength: 32,
      noTooltip: true,
      render: (val, record) => val ?
        <HwEventSelect
          options={val.map(i => ({ value: i.label, label: <div className="xm-tree-title">{i.label}</div> }))}
          value={val.map(i => i.label)}
        /> : null
    },
    {
      title: 'End Triggers',
      dataIndex: 'endTriggers',
      key: 'endTriggers',
      className: 'xm-col-no-pad',
      minWidth: '12em',
      trim: true,
      trimLength: 32,
      noTooltip: true,
      render: (val, record) => val ?
        <HwEventSelect
          options={val.map(i => ({ value: i.label, label: <div className="xm-tree-title">{i.label}</div> }))}
          value={val.map(i => i.label)}
        /> : null
    },
    {
      title: 'Created',
      dataIndex: 'createdAt',
      key: 'createdAt',
      minWidth: '10em',
      sorter: (a, b) => GLOB.naturalSort(new Date(a.createdAt).getTime(), new Date(b.createdAt).getTime()),
      render: (text: Date) => text ? dayjs(text).format(DATETIME_FORMAT) : null,
    },
    {
      title: 'Ended',
      dataIndex: 'endedAt',
      key: 'endedAt',
      minWidth: '10em',
      sorter: (a, b) => GLOB.naturalSort(new Date(a.endedAt).getTime(), new Date(b.endedAt).getTime()),
      render: (text: Date) => text ? dayjs(text).format(DATETIME_FORMAT) : null,
    },
    {
      title: 'Duration (hours)',
      dataIndex: 'duration',
      key: 'duration',
      minWidth: '10em',
      sorter: (a, b) => GLOB.naturalSort(a.duration, b.duration),
    },
    {
      title: 'Status reason',
      dataIndex: 'reason',
      key: 'reason',
      trim: true,
      trimLength: 32,
      filter: {
        field: ['reason'],
      },
      minWidth: '20em',
      filterSearch: true,
      render: (val, record) => TextUtil.trimMiddle(record.reason),
    },
  ];

  return (
    <div ref={r => r ? setDivNode(r) : null} className='xm-cfg-tracker-table xm-hwevents-table-box'>
      <div className="xm-hwevents-table-utils">
        <RangePicker
          value={range}
          className='xm-cfg-tracker-picker table'
          showTime
          defaultValue={range}
          format={DateUtil.DATETIME_FORMAT}
          onChange={onRangeChange}
        />
        <XmTableUtil
          useReset={true}
          useExport={exportProp ? true : false}
          exportableTypes={{ PDF: false }}
          export={exportProp}
          setTableKey={resetFilters}
          size={"medium"}
          activeReset={useReset}
        />
      </div>
      {divNode && <gs.Grid
        scroll={{ x: true, y: useAppGlobStore.getState().mainScrollRef.current.clientHeight - 200 }}
        loading={isLoading}
        dataSource={items}
        onChange={onChange}
        rowKey={record => record.item_id + record.createdAt}
        columns={columns}
        key={key}
      />}
    </div>
  );
};

export default HwEventsHistoryTable;