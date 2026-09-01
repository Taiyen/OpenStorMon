import { QuestionCircleOutlined } from '@ant-design/icons';
import { MailFrequency } from '@dto/exporter.dto';
import {
  Button,
  Col,
  Divider,
  Form,
  InputNumber,
  Popover,
  Row,
  Space,
  Tooltip
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Dispatch, FC, SetStateAction, useContext, useEffect, useState } from 'react';
import { RRule } from 'rrule';
import { GridScope } from 'src/component/grid/Grid';
import { XmModal } from "src/component/modal/XmModal";
import { XmSelect } from 'src/component/select/XmSelect';
import XmTimeZoneSelect from 'src/component/timezoneSelect/XmTimeZoneSelect';
import { GLOB } from 'src/util/Glob';
import { croppingStringForDayMonth, setRRules } from '../../reporter/helpers/functions';
import {
  CONTENT_FREQUENCY,
  CONTENT_MONTH,
  CONTENT_MONTH_DAY,
  CONTENT_SET_POS,
  CONTENT_WEEK,
  CONTENT_WEEK_DAY,
  CONTENT_YEAR_DAY,
} from '../constants/ExporterMailConst';
import {
  ContextRecurrenceModalExporter,
  ExporterRecurrenceStateContext,
} from '../context/ContextRecurrenceModalExporter';
import { DAYS_DATA, MONTHS_DATA } from '../helpers/ExporterDates';
import { DataType, RRuleData } from '../interfaces/interfacesForm';
import ExporterMailMultiTreeSelect from './ExporterMailMultiTreeSelect';

const layout = {
  labelCol: { span: 9, offset: 1 },
  wrapperCol: { span: 14, offset: 0 },
};

interface Props {
  setIsRecurrence: Dispatch<SetStateAction<boolean>>;
  rrulesData: RRuleData;
  setRrulesData: Dispatch<SetStateAction<RRuleData>>;
  isDisableSelect: boolean;
  setIsDisableSelect: Dispatch<SetStateAction<boolean>>;
  dataTableRecurrence: DataType[];
  isModalRecurrence: boolean;
  setIsModalRecurrence: Dispatch<SetStateAction<boolean>>;
  intervalText: string;
  setIntervalText: Dispatch<SetStateAction<string>>;
  setDataTableRecurrence: Dispatch<SetStateAction<DataType[]>>;
  isRecurrentDisabled: boolean;
}

const ExporterRecurrence: FC<Props> = (props) => {
  const {
    setIsRecurrence,
    rrulesData,
    setRrulesData,
    isDisableSelect,
    setIsDisableSelect,
    dataTableRecurrence,
    isModalRecurrence,
    setIsModalRecurrence,
    intervalText,
    setIntervalText,
    setDataTableRecurrence,
    isRecurrentDisabled,
  } = props;

  const { dataRecurrence, setDataRecurrence } = useContext<ExporterRecurrenceStateContext>(
    ContextRecurrenceModalExporter
  );

  const { readonly } = GLOB.userInfo;

  const form = Form.useFormInstance();
  const [formRecurrence] = Form.useForm();

  const [gs] = useState(() => new GridScope<DataType>());

  const columns: ColumnsType<DataType> = [
    {
      title: (
        <Tooltip title={intervalText}>Dates: {croppingStringForDayMonth(intervalText)}</Tooltip>
      ),
      dataIndex: 'date',
      width: 100,
    },
  ];

  useEffect(() => {
    if (!dataRecurrence.freq) {
      setDataTableRecurrence(null);
      setIntervalText('');
      return;
    }
    setRRules(rrulesData, setDataTableRecurrence, setIntervalText);
  }, [rrulesData, dataRecurrence.freq]);

  useEffect(() => {
    if (dataRecurrence.freq) {
      handleDaily(dataRecurrence.freq);
    }
  }, [dataRecurrence.freq]);

  useEffect(() => {
    if (!rrulesData?.tzid && GLOB?.userInfo?.timezone) {
      setRrulesData((state) => ({ ...state, tzid: GLOB.userInfo.timezone }));
    }
  }, []);

  useEffect(() => {
    if (dataRecurrence.weekday.length) {
      const newWeekday = dataRecurrence.weekday.map((e) => RRule[e]);
      setRrulesData((state) => {
        const data = { ...state, byweekday: newWeekday };
        return data;
      });
    } else {
      const newData = { ...rrulesData };
      delete newData.byweekday;
      setRrulesData({
        ...newData,
      });
    }
  }, [dataRecurrence.weekday]);

  useEffect(() => {
    if (dataRecurrence.month.length) {
      const newWeekday = dataRecurrence.weekday.map((e) => RRule[e]);
      if (dataRecurrence.weekday.length) {
        setRrulesData({
          ...rrulesData,
          bymonth: dataRecurrence.month,
          byweekday: newWeekday,
        });
      } else {
        setRrulesData({
          ...rrulesData,
          bymonth: dataRecurrence.month,
        });
      }
    } else {
      const newData = { ...rrulesData };
      delete newData.bymonth;
      setRrulesData({
        ...newData,
      });
    }
  }, [dataRecurrence.month]);

  const handleDaily = (value: MailFrequency): void => {
    const upValue = value.toUpperCase();
    const freqDay = RRule[upValue];
    const isDaily = value === 'daily';

    const dtstart = new Date();
    dtstart.setUTCHours(0, 0, 0, 0);

    if (isDaily) {
      setDataRecurrence((state) => ({
        ...state,
        freq: value,
        weekday: [],
        month: [],
        setpos: null,
        month_day: null,
        year_day: null,
        week_number: null,
      }));
      formRecurrence.setFieldsValue({
        weekday: undefined,
        month: undefined,
        setpos: undefined,
        month_day: undefined,
        year_day: undefined,
        week_number: undefined,
      });
      setIsDisableSelect(true);
      setRrulesData((state) => ({
        ...state,
        freq: freqDay,
        count: 99,
        interval: 1,
        dtstart,
      }));
    } else {
      setDataRecurrence((state) => ({ ...state, freq: value }));
      setIsDisableSelect(false);
      setRrulesData((state) => ({ ...state, freq: freqDay, dtstart }));
    }
  };

  const handleBySetPos = (value: number) => {
    setDataRecurrence((state) => ({ ...state, setpos: value || null }));
    if (!value) {
      const { bysetpos, ...rest } = rrulesData;
      setRrulesData(rest);
    } else {
      setRrulesData((state) => ({ ...state, bysetpos: value }));
    }
  };

  const handleByMonthDay = (value: number) => {
    setDataRecurrence((state) => ({ ...state, month_day: value || null }));
    if (!value) {
      const { bymonthday, ...rest } = rrulesData;
      setRrulesData(rest);
    } else {
      setRrulesData((state) => ({ ...state, bymonthday: value }));
    }
  };
  const handleByYearDay = (value: number) => {
    setDataRecurrence((state) => ({ ...state, year_day: value || null }));
    if (!value) {
      const { byyearday, ...rest } = rrulesData;
      setRrulesData(rest);
    } else {
      setRrulesData((state) => ({ ...state, byyearday: value }));
    }
  };
  const handleByWeekNumber = (value: number) => {
    setDataRecurrence((state) => ({ ...state, week_number: value || null }));
    if (!value) {
      const { byweekno, ...rest } = rrulesData;
      setRrulesData(rest);
    } else {
      setRrulesData((state) => ({ ...state, byweekno: value }));
    }
  };

  const handleOkRecurrence = () => {
    const recurrenceValues = formRecurrence.getFieldsValue();
    const { hour, tzid } = recurrenceValues;

    const processedHour = hour && !Array.isArray(hour) ? [hour] : hour ? hour : undefined;
    const processedTzid = tzid ? tzid : Intl.DateTimeFormat().resolvedOptions().timeZone;

    form.setFieldsValue({
      recurrence: {
        ...form.getFieldValue('recurrence'),
        ...recurrenceValues,
        hour: processedHour,
        tzid: processedTzid,
      },
    });
    setIsModalRecurrence(false);
    setIsRecurrence(true);
  };

  const handleCancelRecurrence = () => {
    if (isRecurrentDisabled) {
      handleOkRecurrence();
    } else {
      setIntervalText('');
      setIsModalRecurrence(false);
      setIsRecurrence(false);
    }
  };

  const handleCancelModal = (e: React.KeyboardEvent<HTMLElement> | React.MouseEvent<Element, MouseEvent>) => {
    const className = (e.target as Element).className;
    if (className !== 'ant-modal-wrap') {
      handleCancelRecurrence();
    }
  };

  const handleTimezoneChange = (value: string) => {
    setDataRecurrence((state) => ({ ...state, tzid: value }));
    setRrulesData((state) => ({ ...state, tzid: value }));
  };

  const handleByHourChange = (value: number | null) => {
    if (value === null || value === undefined) {
      setDataRecurrence((state) => ({ ...state, hour: [] }));
      setRrulesData((state) => ({ ...state, byhour: undefined }));
      return;
    }

    let newValue = value;
    if (newValue < 0) newValue = 23;
    if (newValue > 23) newValue = 0;

    if (newValue !== value) {
      formRecurrence.setFieldValue('hour', newValue);
    }

    setDataRecurrence((state) => ({ ...state, hour: [newValue] }));
    setRrulesData((state) => ({ ...state, byhour: [newValue] }));
  };


  useEffect(() => {
    if (isModalRecurrence) {
      formRecurrence.setFieldsValue({
        freq: dataRecurrence.freq,
        tzid: dataRecurrence.tzid,
        hour: Array.isArray(dataRecurrence.hour) ? dataRecurrence.hour[0] : dataRecurrence.hour,
        weekday: dataRecurrence.weekday,
        month: dataRecurrence.month,
        setpos: dataRecurrence.setpos,
        week_number: dataRecurrence.week_number,
        month_day: dataRecurrence.month_day,
        year_day: dataRecurrence.year_day,
      });
    }
  }, [isModalRecurrence]);

  return (
    <XmModal
      title='Recurrence rule'
      open={isModalRecurrence}
      onOk={() => formRecurrence.submit()}
      onCancel={handleCancelModal}
      footer={null}
      width={800}
    >
      <Row style={{ marginBottom: '10px' }} gutter={[24, 8]}>
        <Col span={12}>
          <Divider titlePlacement='left' plain style={{ marginTop: 10 }}>
            Definition
          </Divider>
          <Form
            form={formRecurrence}
            onFinish={handleOkRecurrence}
            autoComplete='off'
            {...layout}
          >
            <Form.Item noStyle>
              <Space.Compact block>
                <Form.Item
                  label='Frequency'
                  name='freq'
                  rules={[{ required: true, message: 'Please select Frequency!' }]}
                  style={{ width: '100%' }}
                  labelCol={{ span: 11 }}
                  wrapperCol={{ span: 13 }}
                >
                  <XmSelect
                    placeholder='Select Frequency'
                    onChange={handleDaily}
                    style={{ width: '100%' }}
                    options={[
                      { label: 'Daily', value: 'daily' },
                      { label: 'Weekly', value: 'weekly' },
                      { label: 'Monthly', value: 'monthly' },
                      { label: 'Yearly', value: 'yearly' },
                    ]}
                    ignoreReadonly
                  />
                </Form.Item>
                <Popover content={CONTENT_FREQUENCY} placement='right' trigger='click'>
                  <Button icon={<QuestionCircleOutlined />} />
                </Popover>
              </Space.Compact>
            </Form.Item>
            <Form.Item noStyle>
              <Space.Compact block>
                <Form.Item
                  label='Timezone'
                  name='tzid'
                  style={{ width: '100%' }}
                  required
                  labelCol={{ span: 11 }}
                  wrapperCol={{ span: 13 }}
                  initialValue={GLOB.userInfo.timezone}
                >
                  <XmTimeZoneSelect
                    local={GLOB.userInfo.timezone}
                    style={{ width: '100%' }}
                    onChange={handleTimezoneChange}
                  />
                </Form.Item>
                <Popover content={CONTENT_FREQUENCY} placement='right' trigger='click'>
                  <Button icon={<QuestionCircleOutlined />} />
                </Popover>
              </Space.Compact>
            </Form.Item>
            <Form.Item noStyle>
              <Space.Compact block>
                <Form.Item
                  label='By Hour'
                  name='hour'
                  style={{ width: '100%' }}
                  labelCol={{ span: 11 }}
                  wrapperCol={{ span: 13 }}
                >
                  <InputNumber
                    placeholder='0 to 23'
                    style={{ width: '100%' }}
                    onChange={handleByHourChange}
                  />
                </Form.Item>
                <Popover content={CONTENT_FREQUENCY} placement='right' trigger='click'>
                  <Button icon={<QuestionCircleOutlined />} />
                </Popover>
              </Space.Compact>
            </Form.Item>
            <Form.Item noStyle>
              <Form.Item label='By Weekday' {...layout} name='weekday'>
                <Space.Compact block>
                  <ExporterMailMultiTreeSelect
                    array={DAYS_DATA}
                    typeOfInput='day'
                    value={dataRecurrence.weekday}
                    isDisableSelect={isDisableSelect}
                  />
                  <Popover content={CONTENT_WEEK} placement='right' trigger='click'>
                    <Button icon={<QuestionCircleOutlined />} />
                  </Popover>
                </Space.Compact>
              </Form.Item>
            </Form.Item>
            <Form.Item noStyle>
              <Form.Item label='By Month' {...layout} name='month'>
                <Space.Compact block>
                  <ExporterMailMultiTreeSelect
                    array={MONTHS_DATA}
                    typeOfInput='month'
                    value={dataRecurrence.month}
                    isDisableSelect={isDisableSelect}
                  />
                  <Popover content={CONTENT_MONTH} placement='right' trigger='click'>
                    <Button icon={<QuestionCircleOutlined />} />
                  </Popover>
                </Space.Compact>
              </Form.Item>
            </Form.Item>
            <Form.Item label='By Setpos number' {...layout}>
              <Space.Compact block>
                <Form.Item noStyle name='setpos'>
                  <InputNumber
                    style={{ width: '100%' }}
                    value={dataRecurrence.setpos}
                    onChange={handleBySetPos}
                    min={-366}
                    max={366}
                    placeholder='-366 to 366'
                    disabled={readonly || isDisableSelect}
                  />
                </Form.Item>
                <Popover content={CONTENT_SET_POS} placement='right' trigger='click'>
                  <Button icon={<QuestionCircleOutlined />} />
                </Popover>
              </Space.Compact>
            </Form.Item>
            <Form.Item label='By Week number' {...layout}>
              <Space.Compact block>
                <Form.Item noStyle name='week_number'>
                  <InputNumber
                    style={{ width: '100%' }}
                    value={dataRecurrence.week_number}
                    onChange={handleByWeekNumber}
                    min={-53}
                    max={53}
                    placeholder='-53 to 53'
                    disabled={readonly || isDisableSelect}
                  />
                </Form.Item>
                <Popover content={CONTENT_WEEK_DAY} placement='right' trigger='click'>
                  <Button icon={<QuestionCircleOutlined />} />
                </Popover>
              </Space.Compact>
            </Form.Item>
            <Form.Item label='By Month day number' {...layout}>
              <Space.Compact block>
                <Form.Item noStyle name='month_day'>
                  <InputNumber
                    style={{ width: '100%' }}
                    value={dataRecurrence.month_day}
                    onChange={handleByMonthDay}
                    min={-31}
                    max={31}
                    placeholder='-31 to 31'
                    disabled={readonly || isDisableSelect}
                  />
                </Form.Item>
                <Popover content={CONTENT_MONTH_DAY} placement='right' trigger='click'>
                  <Button icon={<QuestionCircleOutlined />} />
                </Popover>
              </Space.Compact>
            </Form.Item>
            <Form.Item label='By Year day number' {...layout}>
              <Space.Compact block>
                <Form.Item noStyle name='year_day'>
                  <InputNumber
                    style={{ width: '100%' }}
                    value={dataRecurrence.year_day}
                    onChange={handleByYearDay}
                    min={-366}
                    max={366}
                    placeholder='-366 to 366'
                    disabled={readonly || isDisableSelect}
                  />
                </Form.Item>
                <Popover content={CONTENT_YEAR_DAY} placement='right' trigger='click'>
                  <Button icon={<QuestionCircleOutlined />} />
                </Popover>
              </Space.Compact>
            </Form.Item>
            <Form.Item style={{ float: 'right' }}>
              <Space>
                <Button htmlType='button' onClick={handleCancelRecurrence}>
                  Cancel
                </Button>
                <Button
                  htmlType='submit'
                  type='primary'
                  disabled={readonly}
                >
                  Use this rule
                </Button>
              </Space>
            </Form.Item>
          </Form>
        </Col>
        <Col span={12} style={{ height: '353px' }}>
          <Divider titlePlacement='left' plain style={{ marginTop: 10 }}>
            Nearest future occurrences
          </Divider>
          {dataRecurrence?.freq && (
            <gs.Grid
              size='small'
              columns={columns}
              dataSource={dataTableRecurrence?.filter((e) => {
                const dateStr = e.date.includes(' (') ? e.date.split(' (')[0] : e.date;
                return new Date(dateStr).getTime() >= Date.now();
              })}
              scroll={{ y: 400 }}
            />
          )}
        </Col>
      </Row>
    </XmModal>
  );
};

export default ExporterRecurrence;
