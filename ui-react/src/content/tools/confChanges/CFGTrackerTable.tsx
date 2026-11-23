import { ConfigurationChange } from '@dto/configurationChanges.dto';
import { Export } from '@dto/pageResponse.dto';
import { DateUtil } from "@dto/util/DateUtil";
import { FilterValue, SorterResult, TableCurrentDataSource, TablePaginationConfig } from 'antd/es/table/interface';
import { Dayjs } from "dayjs";
import { FC, ReactNode, useEffect, useState } from 'react';
import XmRangeDatePicker from 'src/component/dataTimePicker/XmRangeDatePicker';
import { XmHelp } from 'src/component/help/XmHelp';
import { XmLink } from 'src/component/link/XmLink';
import {
  XmTableScope
} from 'src/component/table/XmTable';
import { ColProps, XmTableEntry } from "src/component/table/tableTypes";
import XmTableUtil from 'src/component/tableUtil/XmTableUtil';
import { Const } from 'src/data/Const';
import { GLOB } from 'src/util/Glob';
import { ComponentProps } from './CFGTracker';

interface Props extends ComponentProps {
  children?: ReactNode;
}

export const CFGTrackerTable: FC<Props> = ({ items, onRangeChange, showTechnologyColumn, exportLabel, range, isLoading, children }) => {
  const [tscope] = useState(() => new XmTableScope<ConfigurationChange>());
  const [divNode, setDivNode] = useState<HTMLDivElement>();
  const columnsFiltered = showTechnologyColumn ? columns : columns.filter(column => column.key !== 'hw_type');

  const handleDateFilterChange = (dates: Dayjs[]) => {
    if (dates?.length !== 2) {
      onRangeChange();
      return;
    }

    const [start, end] = dates;
    onRangeChange({ start, end });
  };

  const [useReset, setUseReset] = useState(false);
  const [key, setKey] = useState<string>(Math.random().toString());

  const resetFilters = (key: string) => {
    setKey(key);
    setExport({
      ...Const.DEFAULT_EXPORT,
      body: {
        headers: columnsFiltered.map(column => column.title),
        values: mapValues(items)
      }
    });
    setUseReset(false);
  };

  const mapValues = (values: ConfigurationChange[]) => {
    return values ? values.map((cfg) => {
      const timestamp = DateUtil.getDateISO(cfg.timestamp);
      return showTechnologyColumn ? [
        timestamp,
        cfg.label,
        cfg.root_parent,
        cfg.hw_type,
        cfg.subsystem,
        cfg.property,
        cfg.old_value,
        cfg.new_value
      ] : [
        timestamp,
        cfg.label,
        cfg.root_parent,
        cfg.subsystem,
        cfg.property,
        cfg.old_value,
        cfg.new_value
      ];
    }) : [];
  };

  const [exportProp, setExport] = useState<Export>({
    ...Const.DEFAULT_EXPORT,
    body: {
      headers: columnsFiltered.map(column => column.title),
      values: mapValues(items)
    }
  });

  const onChange = (pagination: TablePaginationConfig, filters: Record<string, FilterValue | null>, sorter: SorterResult<ConfigurationChange & XmTableEntry> | SorterResult<ConfigurationChange & XmTableEntry>[], extra: TableCurrentDataSource<ConfigurationChange>) => {
    if (filters) {
      for (const key in filters) {
        if (filters[key]?.length !== null) {
          setUseReset(true);
          break;
        }
      }
    }

    setExport({
      ...Const.DEFAULT_EXPORT,
      body: {
        headers: columnsFiltered.map(column => column.title),
        values: mapValues(extra.currentDataSource)
      }
    });
  };

  useEffect(() => {
    setExport({
      ...Const.DEFAULT_EXPORT,
      body: {
        headers: columnsFiltered.map(column => column.title),
        values: mapValues(items)
      }
    });
  }, [items]);

  const exportFileName = exportLabel ? `cfgtracker_export_${exportLabel}` : 'cfgtracker_export';

  return (
    <div ref={r => { r && setDivNode(r); }} className='xm-cfg-tracker-table'>
      <div className='xm-cfg-tracker-date-tableutil-container'>
        <XmRangeDatePicker
          value={range}
          showTime
          format={DateUtil.DATETIME_FORMAT}
          onChange={handleDateFilterChange}
        />
        <div style={{ display: "flex", alignItems: "center" }}>
          <XmTableUtil
            useReset={true}
            useExport={exportProp ? true : false}
            exportableTypes={{ PDF: false }}
            export={{ ...exportProp, fileName: exportFileName }}
            setTableKey={resetFilters}
            size={"medium"}
            activeReset={useReset}
            style={{ width: 33 }}
          />
          <XmHelp href="https://xormon.com/CFG-Tracker.php" className="xm-help" />
        </div>
      </div>
      {children}
      {divNode && <tscope.XmTable
        stretch
        loading={isLoading}
        style={{ minWidth: '200px' }}
        dataSource={items}
        rowKey={record => record.item_id + record.timestamp + record.property}
        columns={columnsFiltered}
        // scroll={{ x: true }}
        onChange={onChange}
        key={key}
        fillHeight
      />}
    </div>
  );
};

const columnProps = (dataIndex: keyof ConfigurationChange): ColProps<ConfigurationChange & XmTableEntry> => ({
  dataIndex,
  key: dataIndex,
  filter: { field: [dataIndex], type: 'string' },
  sorter: (a: ConfigurationChange, b: ConfigurationChange) =>
    (a[dataIndex] ?? '').localeCompare(b[dataIndex] ?? ''),
});

export const columns: ColProps<ConfigurationChange & XmTableEntry>[] = [
  {
    title: 'Timestamp',
    dataIndex: 'timestamp',
    key: 'timestamp',
    defaultSortOrder: 'descend',
    sorter: (a: ConfigurationChange, b: ConfigurationChange) =>
      a.timestamp.localeCompare(b.timestamp),
    render: (text: string) => DateUtil.getDateISO(text),
  },
  {
    title: 'Item',
    ...columnProps('label'),
    render: (text: string, record: ConfigurationChange) =>
      record.url ? <XmLink to={GLOB.menuService.getRouteLink(record.url)}>{text}</XmLink> : text,
  },
  {
    title: 'Root Parent',
    ...columnProps('root_parent'),
    render: (text: string, record: ConfigurationChange) =>
      record.root_parent_url ? <XmLink to={GLOB.menuService.getRouteLink(record.root_parent_url)}>{text}</XmLink> : text,
  },
  {
    title: 'Technology',
    ...columnProps('hw_type')
  },
  {
    title: 'Subsystem',
    ...columnProps('subsystem')
  },
  {
    title: 'Property',
    ...columnProps('property')
  },
  {
    title: 'Old Value',
    ...columnProps('old_value')
  },
  {
    title: 'New Value',
    ...columnProps('new_value')
  },
];