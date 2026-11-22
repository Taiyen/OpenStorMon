import { HwEventsHistory } from "@dto/healthStatus.dto";
import { DateUtil } from "@dto/util/DateUtil";
import { TablePaginationConfig } from "antd";
import { FilterValue, SorterResult, TableCurrentDataSource } from "antd/es/table/interface";
import { useState } from "react";
import { FaCircle } from "react-icons/fa";
import { XmLink } from "src/component/link/XmLink";
import { XmTableScope } from "src/component/table/XmTable";
import { XmTableEntry } from "src/component/table/tableTypes";
import { GLOB } from "src/util/Glob";
import { TextUtil } from "src/util/TextUtil";
import { ThemeUtil } from "src/util/ThemeUtil";
import HwEventSelect from "./HwEventSelect";
import "./HwEventsHistoryTable.less";

function hasActiveFilters(filters: Record<string, FilterValue | null>): boolean {
  return Object.values(filters ?? {}).some(v => v?.length);
}

interface Props {
  items: HwEventsHistory[];
  isLoading: boolean;
  tableKey: string;
  onFilteredChange: (values: HwEventsHistory[], hasFilters: boolean) => void;
}

const HwEventsHistoryTable = ({ items, isLoading, tableKey, onFilteredChange }: Props) => {
  const [tscope] = useState(() => new XmTableScope<HwEventsHistory>());
  const [divNode, setDivNode] = useState<HTMLDivElement>();

  const onChange = (pagination: TablePaginationConfig, filters: Record<string, FilterValue | null>, sorter: SorterResult<HwEventsHistory & XmTableEntry> | SorterResult<HwEventsHistory & XmTableEntry>[], extra: TableCurrentDataSource<HwEventsHistory>) => {
    onFilteredChange(extra.currentDataSource, hasActiveFilters(filters));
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
      render: (text: Date) => text ? DateUtil.getDateISO(text) : null,
    },
    {
      title: 'Ended',
      dataIndex: 'endedAt',
      key: 'endedAt',
      minWidth: '10em',
      sorter: (a, b) => GLOB.naturalSort(new Date(a.endedAt).getTime(), new Date(b.endedAt).getTime()),
      render: (text: Date) => text ? DateUtil.getDateISO(text) : null,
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
    <div ref={r => {
      r && setDivNode(r);
    }} className='xm-hwevents-table-box'>
      {divNode && <tscope.XmTable
        fillHeight
        loading={isLoading}
        dataSource={items}
        onChange={onChange}
        rowKey={record => record.item_id + record.createdAt}
        columns={columns}
        key={tableKey}
      />}
    </div>
  );
};

export default HwEventsHistoryTable;
