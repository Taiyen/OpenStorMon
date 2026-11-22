import { OverviewBox, OverviewItem, OverviewRequest, OverviewResponseDTO, Tab } from "@dto/pageResponse.dto";
import { Button, SelectProps } from "antd";
import { RangePickerProps } from "antd/es/date-picker";
import { AxiosError } from "axios";
import { useEffect, useRef, useState } from "react";
import XmExportContentIcon from "src/component/apiDownloader/XmExportContentIcon";
import XmRangeDatePicker from "src/component/dataTimePicker/XmRangeDatePicker";
import { XmSelect } from "src/component/select/XmSelect";
import { XmSpinner } from 'src/component/spinner/XmSpinner';
import BoxPage from 'src/content/basePage/BoxPage';
import { Log } from "src/service/log.service";
import { postApi } from 'src/util/apiCalls';
import './OverviewPart.less';

interface Props {
  box: OverviewBox;
  tabName: string;
}

function OverviewPart({ box: { categories } }: Readonly<Props>) {
  const [source, setSource] = useState<string>();
  const [range, setRange] = useState<TimeStamp>({ start: undefined, end: undefined });
  const [isPastPicker, setIsPastPicker] = useState(false);
  const [isError, setIsError] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const controller = useRef<AbortController>(undefined);
  const [tab, setTab] = useState<Tab>();

  useEffect(() => (() => controller.current?.abort()), []);

  const handleSetRange = (value: Interval) => {
    if (value === 'custom') {
      setRange({ start: undefined, end: undefined });
      setIsPastPicker(true);
      return;
    }

    setIsPastPicker(false);
    setRange(getInterval(value));
  };

  const handleTimeSelectChange = (value: string) => setSource(value);
  const handleRangeChange: RangePickerProps['onChange'] = (values) => {
    if (values)
      setRange({ start: toSeconds(values[0].toDate()), end: toSeconds(values[1].toDate()) });
    else
      setRange({ start: undefined, end: undefined });
  };

  const handleClick = () => {
    if (!source) {
      setIsError(true);
      return;
    }

    if (!range.end || !range.start) {
      setIsError(true);
      return;
    }

    setIsLoading(true);
    setIsError(false);
    if (controller.current)
      controller.current.abort();

    controller.current = new AbortController();
    postApi<OverviewResponseDTO, OverviewRequest>('/api/menu/v1/overview', { item_id: source, ...range }, { signal: controller.current.signal }).then(
      ({ data }) => setTab(data.data),
      (reason: AxiosError) => Log.error('Failed to get Overview data.', reason)
    ).finally(() => setIsLoading(false));
  };

  return (
    <>
      {tab?.export ? <XmExportContentIcon exportProp={tab?.export} /> : null}
      <div className="overview-wrapper">
        <div className="overview-control-container">
          <GroupSelect
            showSearch={true}
            classNames={{ popup: { root: "xm-drop-down" } }}
            placeholder="Select source"
            onChange={handleTimeSelectChange}
            options={categories.map(cat => ({ label: cat.label, options: cat.items.map((child: OverviewItem) => ({ label: child.label, value: child.item_id })) }))}
            className={isError && !source ? "error-select" : ''}
          />
          <GroupSelect
            showSearch={false}
            placeholder="Select range"
            onChange={handleSetRange}
            options={timeRangeOptions}
            className={isError && !isPastPicker && (!range.end || !range.start) ? "error-select" : ''}
          />
          <Button onClick={handleClick}>Show</Button>
        </div>
        {isPastPicker &&
          <XmRangeDatePicker
            className={isError && (!range.end || !range.start) ? "error-select" : ''}
            onChange={handleRangeChange}
          />
        }
        {isLoading ? <XmSpinner /> : tab ? <div className="box-page-wrapper"><BoxPage tab={{ ...tab, export: undefined }} renderBreadcrumb={false} /></div> : null}
      </div>
    </>
  );
}

function GroupSelect(props: SelectProps) {
  return <XmSelect
    style={{ width: 200 }}
    {...props}
    ignoreReadonly
  />;
}

function toSeconds(time: Date) { return Math.round(time.getTime() / 1000); }

export const INTERVALS = {
  lastHour: 3600,
  lastDay: 86400,
  lastWeek: 604800,
  prevHour: 3600,
  prevDay: 86400,
  prevWeek: 604800,
  custom: 0
} as const;

type Interval = keyof typeof INTERVALS;
type Value = Interval | 'previous' | 'last';

interface Option {
  label: string;
  value: Value;
  options?: Omit<Option, 'options'>[];
}

const timeRangeOptions: Option[] = [
  {
    label: 'Previous',
    value: 'previous',
    options: [
      {
        label: 'Previous hour',
        value: 'prevHour'
      },
      {
        label: 'Previous day',
        value: 'prevDay'
      },
      {
        label: 'Previous week',
        value: 'prevWeek'
      },
    ]
  },
  {
    label: 'Last',
    value: 'last',
    options: [
      {
        label: 'Last 60 minutes',
        value: 'lastHour'
      },
      {
        label: 'Last 24 hours',
        value: 'lastDay'
      },
      {
        label: 'Last 7 days',
        value: 'lastWeek'
      },
    ]
  },
  {
    label: 'Custom range',
    value: 'custom'
  }
];

interface TimeStamp {
  start: number;
  end: number;
}

const getInterval = (type: Interval): TimeStamp => {
  const nowInSeconds = toSeconds(new Date());
  if (type.includes('last'))
    return { start: nowInSeconds - INTERVALS[type], end: nowInSeconds };

  const floor = Math.floor(nowInSeconds / INTERVALS[type]) * INTERVALS[type];
  return { start: floor - INTERVALS[type], end: floor };
};

export default OverviewPart;