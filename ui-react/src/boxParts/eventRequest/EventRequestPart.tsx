import { ReloadOutlined } from '@ant-design/icons';
import { EventRow, EventRowsResponseDTO, EventsRequest } from '@dto/event.dto';
import { EventRequestBox } from "@dto/pageResponse.dto";
import { DateUtil } from '@dto/util/DateUtil';
import { BoxPart } from "@parts/BoxPart";
import { Button } from 'antd';
import { RangePickerProps } from 'antd/es/date-picker';
import axios, { AxiosError } from 'axios';
import dayjs from "dayjs";
import { FC, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { TimeRange } from 'src/component/dataTimePicker/XmDateTimePicker';
import XmRangeDatePicker, { RANGE_PICKER_PRESETS } from 'src/component/dataTimePicker/XmRangeDatePicker';
import { GridScope } from 'src/component/grid/Grid';
import { ColProps } from "src/component/grid/gridTypes";
import { Log } from 'src/service/log.service';
import { postApi } from 'src/util/apiCalls';
import { GLOB } from 'src/util/Glob';

const RANGE_DATE_PICKER_EVENT_PRESETS: NonNullable<RangePickerProps['presets']> = [
  RANGE_PICKER_PRESETS.lastWeek,
  RANGE_PICKER_PRESETS.lastMonth,
  RANGE_PICKER_PRESETS.last3Months,
  RANGE_PICKER_PRESETS.last6Months,
  RANGE_PICKER_PRESETS.lastYear,
];

const toSeconds = (date: Date) => Math.floor(date.getTime() / 1000);

const EventRequestPart: FC<BoxPart<EventRequestBox>> = ({ box }) => {
  const { item_ids, event_type, columns } = box;

  const defaultRange = useMemo<TimeRange>(() => {
    return {
      start: dayjs().subtract(1, 'week').startOf('day').toDate(),
      end: dayjs().endOf('day').toDate()
    };
  }, []);

  const [gs] = useState(() => new GridScope<EventRow>());
  const [range, setRange] = useState<TimeRange>(defaultRange);
  const [isLoading, setIsLoading] = useState(false);
  const [data, setData] = useState<EventRow[]>([]);

  const getData = useCallback(async () => {
    if (!range.start || !range.end) {
      return;
    }

    setIsLoading(true);

    try {
      const resp = await postApi<EventRowsResponseDTO, EventsRequest>(
        '/api/event/v1/data',
        {
          item_ids,
          event_type,
          start: toSeconds(range.start),
          end: toSeconds(range.end)
        },
      );

      const formattedData = resp.data.data.map(row => ({
        ...row,
        time: DateUtil.getDateISO(row.time, true)
      }));

      setData(formattedData);
    } catch (error) {
      if (!axios.isCancel(error)) {
        Log.error('Failed to get event data', error as AxiosError);
      }
    } finally {
      setIsLoading(false);
    }
  }, [range, item_ids, event_type]);

  useEffect(() => {
    void getData();
  }, [getData]);

  const handleRangeChange: RangePickerProps['onChange'] = (values) => {
    if (!values?.[0] || !values?.[1]) {
      setRange({ start: undefined, end: undefined });
      return;
    }

    setRange({
      start: values[0].toDate(),
      end: values[1].toDate()
    });
  };

  const cols = useMemo<ColProps<EventRow>[]>(() => {
    const staticCols: ColProps<EventRow>[] = [
      {
        key: 'time',
        title: 'Time',
        dataIndex: 'time',
        sorter: (a, b) => a.time.localeCompare(b.time),
        defaultSortOrder: 'descend',
      },
      {
        key: 'label',
        title: 'Label',
        dataIndex: 'label',
        sorter: (a, b) => a.label.localeCompare(b.label),
        filter: { field: ['label'] },
        render: (label, record) => record.url
          ? <Link to={GLOB.menuService.getRouteLink(record.url)}>{label}</Link>
          : label
      },
    ];

    const dynamicCols: ColProps<EventRow>[] = columns.map((colName, index) => ({
      key: `data_${index}`,
      title: colName,
      dataIndex: ['data', index],
      sorter: (a, b) => (a.data[index] || '').localeCompare(b.data[index] || ''),
      filter: { field: ['data', index] },
    }));

    return [...staticCols, ...dynamicCols];
  }, [columns]);


  return (
    <>
      <div style={{ marginBottom: '1em' }}>
        <XmRangeDatePicker
          defaultValue={[dayjs(range.start), dayjs(range.end)]}
          presets={RANGE_DATE_PICKER_EVENT_PRESETS}
          onChange={handleRangeChange}
        />
        <Button onClick={getData} title='Reload data' loading={isLoading}>
          <ReloadOutlined />
        </Button>
      </div>
      <gs.Grid
        dataSource={data}
        columns={cols}
        loading={isLoading}
        topOffset={160}
        rowKey={(r: EventRow) => r.event_id}
      />
    </>
  );
};

export default EventRequestPart;

