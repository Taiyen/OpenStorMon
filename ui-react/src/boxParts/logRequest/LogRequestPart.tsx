import { ReloadOutlined } from '@ant-design/icons';
import { AgentLogRow, AgentLogsRequest, AixLogRow } from '@dto/log.dto';
import { Export, LogRequestBox } from "@dto/pageResponse.dto";
import { DateUtil } from '@dto/util/DateUtil';
import { BoxPart } from "@parts/BoxPart";
import "@parts/table/table.less";
import { Button, Typography } from 'antd';
import { RangePickerProps } from 'antd/es/date-picker';
import { DefaultOptionType } from 'antd/es/select';
import { GetRowKey } from 'antd/es/table/interface';
import { AxiosError } from 'axios';
import dayjs from "dayjs";
import { FC, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { TimeRange } from 'src/component/dataTimePicker/XmDateTimePicker';
import XmRangeDatePicker from 'src/component/dataTimePicker/XmRangeDatePicker';
import { RANGE_PICKER_PRESETS } from 'src/component/dataTimePicker/rangePickerPresets';
import { XmHelp } from "src/component/help/XmHelp";
import { XmSelect } from 'src/component/select/XmSelect';
import { ColProps, XmTableProps } from "src/component/table/tableTypes";
import { XmTableScope } from 'src/component/table/XmTable';
import XmTableUtil from "src/component/tableUtil/XmTableUtil";
import { Const } from "src/data/Const";
import { Log } from 'src/service/log.service';
import { postApi } from 'src/util/apiCalls';
import { GLOB } from 'src/util/Glob';
import { nameof } from 'ts-simple-nameof';
import "./logRequest.less";
const { Text } = Typography;

function aixPath(selector: (obj: AixLogRow) => string) {
  return nameof<AixLogRow>(selector);
}

type LogRowUnion = AgentLogRow | AixLogRow;

type LogRow<T = LogRowUnion> = T extends AixLogRow ? AixLogRow : AgentLogRow;

const RANGE_DATE_PICKER_LOG_PRESETS: NonNullable<RangePickerProps['presets']> = [
  RANGE_PICKER_PRESETS.lastHour,
  RANGE_PICKER_PRESETS.last24h,
  RANGE_PICKER_PRESETS.lastWeek,
  RANGE_PICKER_PRESETS.lastMonth,
];

interface LogRequestProps extends SourceProps {
  box: LogRequestBox;
  startEnd: TimeRange;
}

const helpLinkAnchors: Record<string, string> = {
  aix: "#AIX",
  linux: "#Linux",
};

const LogRequestCmp: FC<LogRequestProps> = ({ box: { item_ids, text, source, available }, cols, startEnd, ...props }) => {
  const [tscope] = useState(() => new XmTableScope<LogRow>());
  const [range, setRange] = useState<TimeRange>(startEnd);
  const [isError, setIsError] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [severity, setSeverity] = useState(LogSeverity.all);
  const [data, setData] = useState<LogRow[]>([]);
  const controller = useRef<AbortController>(undefined);
  const divRef = useRef<HTMLDivElement>(undefined);

  const [useReset, setUseReset] = useState(false);
  const [key, setKey] = useState<string>(Math.random().toString());
  const [filteredDS, setFilteredDS] = useState<LogRow[]>([]);

  const [exportData, setExportData] = useState<Export>({
    ...Const.DEFAULT_EXPORT,
    body: {
      headers: [],
      values: []
    }
  });

  const resetFilters = (key: string) => {
    setKey(key);
    setFilteredDS(data);
    setUseReset(false);
  };

  const onChange: XmTableProps<LogRowUnion>['onChange'] = (pagination, filters, sorter, extra) => {
    if (filters) {
      for (const key in filters) {
        if (filters[key]?.length !== null) {
          setUseReset(true);
          break;
        }
      }
    }
    setFilteredDS(extra.currentDataSource);
  };

  useEffect(() => {
    reload();
    return () => controller.current?.abort();
  }, []);

  const reload = () => {
    if (!range.end || !range.start) {
      setIsError(true);
      return;
    }

    setIsLoading(true);
    controller.current?.abort();
    controller.current = new AbortController();

    postApi<{ data: LogRow[]; }, AgentLogsRequest>(props.url, { item_ids, start: toSeconds(range.start), end: toSeconds(range.end), severity },
      { signal: controller.current.signal }).then((resp) => setData(resp.data.data.map(alr => ({ ...alr, time: DateUtil.getDateISO(alr.time, true) }))),
        (reason: AxiosError) => Log.error('Failed to get log data', reason)
      ).finally(() => setIsLoading(false));
  };

  const handleRangeChange: RangePickerProps['onChange'] = (values) => {
    if (!values) {
      setRange({ start: undefined, end: undefined });

      return;
    }

    setIsError(false);
    setRange({ start: values[0].toDate(), end: values[1].toDate() });
  };

  const changeLevel = (value: LogSeverity) => {
    setSeverity(value);
  };

  const mapExportValues = (data: LogRow[], columns: ColProps<LogRow>[]) => {
    return data.map((item: LogRow, idx) => {
      const values = [];
      for (const col of columns) {
        let paths = [];
        if (col.dataIndex && typeof col.dataIndex === 'string' && col.dataIndex.includes('.')) {
          paths = col.dataIndex.split('.');
        } else if (col.dataIndex && typeof col.dataIndex === 'string') {
          paths = [col.dataIndex];
        } else {
          paths = col.dataIndex as string[] || [];
        }
        let val: any = item;
        for (const path of paths) {
          val = val?.[path];
          if (val === undefined) break;
        }
        if (val !== undefined) {
          if (typeof val === 'object') {
            val = JSON.stringify(val);
          }
          values.push(val);
        }
      }
      return values;
    });
  };

  useEffect(() => {
    if (filteredDS) {
      const values = mapExportValues(filteredDS, cols);
      const headers = cols.map(c => c.title?.toString() || c.key?.toString() || '') || [];
      setExportData({
        ...Const.DEFAULT_EXPORT,
        body: {
          headers,
          values
        }
      });
    }
  }, [filteredDS]);

  useEffect(() => {
    setFilteredDS(data);
  }, [data]);

  return (
    <div ref={divRef} className='xm-log-request'>
      <div className='xm-log-request-header'>
        <XmRangeDatePicker
          className={isError ? 'error-select' : ''}
          presets={RANGE_DATE_PICKER_LOG_PRESETS}
          defaultValue={[dayjs(range.start), dayjs(range.end)]}
          onChange={handleRangeChange}
        />
        {props.severity && <XmSelect
          style={{ width: 60 }}
          value={severity}
          options={levelOptions}
          onChange={changeLevel}
          ignoreReadonly
        />}
        <Button onClick={reload} title='Reload data'><ReloadOutlined /></Button>
        <XmHelp href={`https://xormon.com/error-log-monitoring.php${helpLinkAnchors[source] ?? ""}`} />
      </div>
      {text && <Text style={{ marginBottom: 5, display: 'block' }}>{text}</Text>}
      {source === "linux" &&
        <Text style={{ marginBottom: 5, display: 'block' }}>Kernel buffer messages (dmesg).</Text>
      }
      {source === "solaris" &&
        <Text style={{ marginBottom: 5, display: 'block' }}>System error logs (/var/adm/messages)</Text>
      }
      {source !== 'custom' &&
        <Text style={{ marginBottom: 5, display: 'block' }}>Only 30 days of logs are stored. For a longer history, go to the operating system.</Text>}
      <div className='xm-table-with-toolbar'>
        <XmTableUtil
          useReset={true}
          useExport={true}
          exportableTypes={{ PDF: false }}
          export={exportData}
          setTableKey={resetFilters}
          size={"medium"}
          activeReset={useReset}
        />
        <tscope.XmTable
          bordered={false}
          key={key}
          onChange={onChange}
          loading={isLoading}
          dataSource={data}
          rowKey={props.rowKey}
          columns={cols}
          fillHeight
        >
        </tscope.XmTable>
      </div>
      {available === false &&
        <Text style={{ marginTop: 5, display: 'block' }}>The XorMon agent does not have access to dmesg messages.<br />Please follow the instructions at <a href='https://xormon.com/error-log-monitoring.php#Linux'>xormon.com</a>.</Text>
      }
    </div>
  );
};

enum LogSeverity {
  all = 'all', alert = 'alert', crit = 'crit', err = 'err', warn = 'warn', emerg = 'emerg'
}

interface SourceProps {
  cols: ColProps<LogRow>[];
  rowKey: GetRowKey<LogRow>;
  url: string;
  severity: boolean;
}

const levelOptions: DefaultOptionType[] = Object.entries(LogSeverity).map(([k, v]) => ({ value: v, label: k }));
const toSeconds = (data: Date) => data.getTime() / 1000;

const LogRequestPart: FC<BoxPart<LogRequestBox>> = ({ box, ...props }) => {
  const { show, source = 'custom', metadata, interval, lastSeconds } = box;
  const startEnd = useMemo<TimeRange>(() => {
    if (lastSeconds) {
      return { start: dayjs().subtract(lastSeconds, 'seconds').toDate(), end: new Date() };
    }
    const range = DateUtil.getRange(interval || 'day');
    return {
      start: new Date(range.start * 1000),
      end: new Date(range.end * 1000)
    };
  }, []);
  const colsAgent = useMemo<ColProps<AgentLogRow>[]>(() => ([
    {
      key: 'time',
      title: 'Time',
      dataIndex: 'time',
      sorter: (a, b) => a.time.localeCompare(b.time),
      defaultSortOrder: 'descend',
      //render: (time) => DateUtil.getShortDateTime(time, true)
    },
    show?.item && {
      key: 'label',
      title: 'Label',
      dataIndex: 'label',
      sorter: (a, b) => a.label.localeCompare(b.label),
      filter: { field: ['label'], },
      render: (label, record) => record.url ? <Link to={GLOB.menuService.getRouteLink(record.url)}>{label}</Link> : label
    },
    show?.parent && {
      key: 'parent',
      title: 'Parent',
      dataIndex: 'parent',
      sorter: (a, b) => a.parent?.label?.localeCompare(b.parent?.label),
      filter: { field: ['parent', 'label'], },
      render: (parent, record) => record.parent?.url ? <Link to={GLOB.menuService.getRouteLink(record.parent?.url)}>{record.parent?.label}</Link>
        : record.parent?.label
    },
    show?.severity && {
      key: 'severity',
      title: 'Severity',
      minWidth: '6em',
      dataIndex: 'severity',
      filters: Object.entries(LogSeverity).filter(([k, v]) => v !== LogSeverity.all).map(([k, v]) => ({ text: k, value: v })),
      onFilter: (value, record) => record.severity === value,
    },
    ...(metadata && Object.entries(metadata).map(([k, v]) => ({
      key: 'metadata_' + k,
      title: v,
      dataIndex: ['metadata', k],
      filter: { field: ['metadata', k], },
    })) || []),
    {
      key: 'message',
      title: 'Message',
      dataIndex: 'message',
      filter: { field: ['message'], }
    }
  ] as ColProps<AgentLogRow>[]).filter(c => c), [show]);

  const colsAix = useMemo<ColProps<AixLogRow>[]>(() => ([
    {
      key: 'time',
      title: 'Time',
      dataIndex: aixPath(t => t.time),
      sorter: (a, b) => a.time?.localeCompare(b.time),
      defaultSortOrder: 'descend',
    },
    show?.item && {
      key: 'label',
      title: 'LPAR',
      dataIndex: aixPath(t => t.label),
      sorter: (a, b) => a.label?.localeCompare(b.label),
      filter: { field: [aixPath(t => t.label)], },
      render: (label, record) => record.url ? <Link to={GLOB.menuService.getRouteLink(record.url)}>{label}</Link> : label
    },
    show?.parent && {
      key: 'parent',
      title: 'Server',
      dataIndex: 'parent',
      sorter: (a, b) => a.parent?.label?.localeCompare(b.parent?.label),
      filter: { field: aixPath(t => t.parent.label).split('.') },
      render: (parent, record) => record.parent?.url ? <Link to={GLOB.menuService.getRouteLink(record.parent?.url)}>{record.parent?.label}</Link>
        : record.parent?.label
    },
    {
      key: 'logLabel',
      title: 'Label',
      dataIndex: aixPath(t => t.logLabel),
      sorter: (a, b) => a.logLabel?.localeCompare(b.logLabel),
      filter: { field: [aixPath(t => t.logLabel)] },
    },
    {
      key: 'rName',
      title: 'Resource Name',
      dataIndex: aixPath(t => t.resource_name),
      sorter: (a, b) => a.resource_name?.localeCompare(b.resource_name),
      filter: { field: [aixPath(t => t.resource_name)], }
    },
    {
      key: 'rType',
      title: 'Resource Type',
      dataIndex: aixPath(t => t.resource_type),
      sorter: (a, b) => a.resource_type?.localeCompare(b.resource_type),
      filter: { field: [aixPath(t => t.resource_type)], }
    },
    {
      key: 'description',
      title: 'Description',
      dataIndex: aixPath(t => t.description),
      filter: { field: [aixPath(t => t.description)], }
    },
    {
      key: 'senseData',
      title: 'Sense Data',
      dataIndex: aixPath(t => t.sense_data),
      filter: { field: [aixPath(t => t.sense_data)], }
    },
  ] as ColProps<AixLogRow>[]).filter(Boolean), [show]);

  const sourceAgent = {
    cols: colsAgent,
    rowKey: (r: AgentLogRow) => r.log_id,
    url: '/api/log/v1/data',
    severity: show?.severity
  } as SourceProps;

  const sourceProps: Record<LogRequestBox['source'], SourceProps> = {
    aix: {
      cols: colsAix as ColProps<LogRowUnion>[],
      rowKey: (r: AixLogRow) => r.item_id + r.sequence_number,
      url: '/api/log/v1/data/aix',
      severity: false
    },
    linux: sourceAgent,
    solaris: sourceAgent,
    custom: sourceAgent
  };

  return <LogRequestCmp
    box={box}
    startEnd={startEnd}
    {...sourceProps[source]}
  />;
};

export default LogRequestPart;