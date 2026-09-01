import { QuestionCircleOutlined } from '@ant-design/icons';
import { MAIL_FREQUENCY } from '@const/report.constants';
import { RecurrenceElement } from '@dto/elements/report.elements';
import { MailFrequency, Recurrence, UpdateReport } from '@dto/report.dto';
import {
  Button,
  Col,
  Divider,
  Form,
  FormInstance,
  InputNumber,
  Popover,
  Row,
  Space,
  Tooltip,
  TreeSelect
} from 'antd';
import { ColumnsType } from 'antd/es/table/interface';
import { Dispatch, FC, SetStateAction, useContext, useEffect, useState } from 'react';
import { RRule } from 'rrule';
import { GridScope } from 'src/component/grid/Grid';
import { XmModal } from "src/component/modal/XmModal";
import { XmSelect } from 'src/component/select/XmSelect';
import XmTimeZoneSelect from 'src/component/timezoneSelect/XmTimeZoneSelect';
import { ISavedReport } from "src/content/tools/reporter/interface/iReporterItemsModal";
import { GLOB } from 'src/util/Glob';
import {
  CONTENT_BY_HOUR,
  CONTENT_BY_TIMEZONE,
  CONTENT_FREQUENCY,
  CONTENT_MONTH,
  CONTENT_MONTH_DAY,
  CONTENT_SET_POS,
  CONTENT_WEEK,
  CONTENT_WEEK_DAY,
  CONTENT_YEAR_DAY,
} from '../../exporter/constants/ExporterMailConst';
import { DataType, RRuleData } from '../../exporter/interfaces/interfacesForm';
import { FormContext, ReporterContext } from '../context/contextReporter';
import { croppingStringForDayMonth, setRRules } from '../helpers/functions';
import { treeDayProps, treeMonthProps } from '../helpers/treeProps';
import { NAMEPATH_RECURRENCE_FORM, NAMEPATH_REPORTER_FORM } from '../interface/constants';

const layout = {
  labelCol: { span: 10 },
  wrapperCol: { span: 16 },
};

const frequencyOptionsRecurrenceForm = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
];

interface Props {
  isModalRecurrence: boolean;
  setIsModalRecurrence: Dispatch<SetStateAction<boolean>>;
  intervalText: string;
  setIntervalText: Dispatch<SetStateAction<string>>;
  dataTableRecurrence: DataType[];
  setDataTableRecurrence: Dispatch<SetStateAction<DataType[]>>;
  rrulesData: RRuleData;
  setRrulesData: Dispatch<SetStateAction<RRuleData>>;
  setDataSaveReport: Dispatch<SetStateAction<UpdateReport>>;
  checkRecRules: () => void;
}

const ReporterRecurrenceForm: FC<Props> = ({
  isModalRecurrence,
  setIsModalRecurrence,
  intervalText,
  setIntervalText,
  dataTableRecurrence,
  setDataTableRecurrence,
  rrulesData,
  setRrulesData,
  setDataSaveReport,
  checkRecRules,
}) => {
  const { formReporter, formRecurrence } = useContext(FormContext);
  const [gs] = useState(() => new GridScope<DataType>());

  const freqValue = Form.useWatch<MailFrequency>(NAMEPATH_RECURRENCE_FORM.freq, formRecurrence);

  const { dataReport, setDataReport, setIsGenerate } = useContext(ReporterContext);

  const [isDisableSelect, setIsDisableSelect] = useState(false);

  const columns: ColumnsType<DataType> = [
    {
      title: (
        <Tooltip title={freqValue && intervalText}>
          Dates: {croppingStringForDayMonth(freqValue && intervalText)}
        </Tooltip>
      ),
      dataIndex: 'date',
    },
  ];

  useEffect(() => {
    if (!freqValue) {
      setDataTableRecurrence(null);
      // setIntervalText("")
    }
  }, [freqValue]);

  const onChangeRecurrenceForm = (
    freq: MailFrequency,
    formRecurrence: FormInstance<Recurrence>,
    setDataSaveReport: Dispatch<SetStateAction<UpdateReport>>
  ) => {
    // if (freq === MAIL_FREQUENCY.daily) {
    //   formRecurrence.setFieldValue(NAMEPATH_RECURRENCE_FORM.weekdayRec, undefined);
    //   formRecurrence.setFieldValue(NAMEPATH_RECURRENCE_FORM.monthRec, undefined);
    // }

    let byHour = formRecurrence.getFieldValue(NAMEPATH_RECURRENCE_FORM.hour);
    byHour = byHour && !Array.isArray(byHour) ? [byHour] : byHour ? byHour : undefined;
    setDataSaveReport((state) => ({
      ...state,
      recurrence: {
        ...state.recurrence,
        freq: formRecurrence.getFieldValue(NAMEPATH_RECURRENCE_FORM.freq),
        hour: byHour,
        weekday: formRecurrence.getFieldValue(NAMEPATH_RECURRENCE_FORM.weekday),
        month: formRecurrence.getFieldValue(NAMEPATH_RECURRENCE_FORM.month),
        setpos: formRecurrence.getFieldValue(NAMEPATH_RECURRENCE_FORM.setpos),
        week_number: formRecurrence.getFieldValue(NAMEPATH_RECURRENCE_FORM.week_number),
        month_day: formRecurrence.getFieldValue(NAMEPATH_RECURRENCE_FORM.month_day),
        year_day: formRecurrence.getFieldValue(NAMEPATH_RECURRENCE_FORM.year_day),
      },
    }));
  };

  const onFormChange = ({ freq }: { freq: MailFrequency; }) => {
    onChangeRecurrenceForm(freq, formRecurrence, setDataSaveReport);
  };

  const checkFreq = (value: MailFrequency, setState: Dispatch<SetStateAction<boolean>>) => {
    if (value === MAIL_FREQUENCY.daily) {
      setState(true);
    }
  };

  useEffect(() => {
    checkFreq(freqValue, setIsDisableSelect);
  }, [onFormChange]);

  const handleFrequency = (value: MailFrequency) => {
    const upValue = value.toUpperCase();
    const freqDay = RRule[upValue];
    if (value === MAIL_FREQUENCY.daily) {
      setIsDisableSelect(true);
      formRecurrence.setFieldsValue({
        weekday: undefined,
        month: undefined,
      });
    } else {
      setIsDisableSelect(false);
    }
    setRrulesData((state) => ({
      ...state,
      freq: freqDay,
      dtstart: new Date(
        Date.UTC(
          new Date().getUTCFullYear(),
          new Date().getUTCMonth(),
          new Date().getUTCDate(),
          0,
          0,
          0
        )
      ),
    }));
  };

  const onChangeByWeek = (value: string[]) => {
    setRrulesData((state) => ({
      ...state,
      byweekday: value?.length ? value.map((e) => RRule[e]) : undefined,
    }));
  };

  const onChangeByMonth = (value: number[]) => {
    setRrulesData((state) => ({
      ...state,
      bymonth: value?.length ? value : undefined,
    }));
  };

  const onChangeTimezone = (value: string) => {
    setRrulesData((state) => ({
      ...state,
      tzid: value,
    }));
  };

  const onChangeSetpos = (value: number) => {
    if (value !== 0) {
      setRrulesData((state) => ({
        ...state,
        bysetpos: value,
      }));
    } else {
      formRecurrence.setFieldValue(NAMEPATH_RECURRENCE_FORM.setpos, undefined);
    }
  };

  const onChangeWeekNumber = (value: number) => {
    if (value !== 0) {
      setRrulesData((state) => ({
        ...state,
        byweekno: value,
      }));
    } else {
      formRecurrence.setFieldValue(NAMEPATH_RECURRENCE_FORM.week_number, undefined);
    }
  };

  const onChangeMonthNumber = (value: number) => {
    if (value !== 0) {
      setRrulesData((state) => ({
        ...state,
        bymonthday: value,
      }));
    } else {
      formRecurrence.setFieldValue(NAMEPATH_RECURRENCE_FORM.month_day, undefined);
    }
  };

  const onChangeYearNumber = (value: number) => {
    if (value !== 0) {
      setRrulesData((state) => ({
        ...state,
        byyearday: value,
      }));
    } else {
      formRecurrence.setFieldValue(NAMEPATH_RECURRENCE_FORM.year_day, undefined);
    }
  };

  const handleOkRecurrence = () => {
    setIsModalRecurrence(false);
  };

  const handleCancelModal = (e: React.MouseEvent<Element, MouseEvent> | React.KeyboardEvent<HTMLElement>) => {
    const className = (e.target as Element).className;
    if (className !== 'ant-modal-wrap') {
      handleCancelRecurrence();
    }
  };

  const onChangeByHour = (value: number | null) => {
    if (value === null || value === undefined) {
      setRrulesData((state) => ({
        ...state,
        byhour: undefined,
      }));
      return;
    }

    let newValue = value;
    if (newValue < 0) newValue = 23;
    if (newValue > 23) newValue = 0;

    if (newValue !== value) {
      formRecurrence.setFieldValue(NAMEPATH_RECURRENCE_FORM.hour, newValue);
    }

    setRrulesData((state) => ({
      ...state,
      byhour: [newValue],
    }));
  };

  const deleteRecurrenceData = (form: FormInstance<ISavedReport>) => {
    const tmpData: RecurrenceElement = form.getFieldValue(NAMEPATH_REPORTER_FORM.recurrence);
    delete tmpData?.rrule;
    delete tmpData?.freq;
    delete tmpData?.weekday;
    delete tmpData?.month;
    delete tmpData?.setpos;
    delete tmpData?.month_day;
    delete tmpData?.year_day;
    delete tmpData?.week_number;
    delete tmpData?.month_day;
    form.setFieldValue(NAMEPATH_REPORTER_FORM.recurrence, tmpData);
  };

  const handleCancelRecurrence = () => {
    // setIntervalText('')
    setIsModalRecurrence(false);
    //formReporter.setFieldValue(NAMEPATH_RECURRENCE_FORM.recurrence, false);
    deleteRecurrenceData(formReporter);
    setIsGenerate(true);
  };

  const onSub = () => {
    setIsGenerate(true);
    setRRules(rrulesData, setDataTableRecurrence, setIntervalText);
    handleOkRecurrence();
    let byHour = formRecurrence.getFieldValue(NAMEPATH_RECURRENCE_FORM.hour);
    byHour = byHour && !Array.isArray(byHour) ? [byHour] : byHour ? byHour : undefined;
    let tzid = formRecurrence.getFieldValue(NAMEPATH_RECURRENCE_FORM.tzid);
    tzid = tzid ? tzid : Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (dataReport) {
      setDataSaveReport((state) => ({
        ...state,
        recurrence: {
          ...state.recurrence,
          ...formRecurrence.getFieldsValue(),
          hour: byHour,
          tzid: tzid,
          rrule: intervalText,
        },
      }));
      setDataReport((state) => ({
        ...state,
        recurrence: {
          ...state.recurrence,
          ...formRecurrence.getFieldsValue(),
          hour: byHour,
          tzid: tzid,
        },
      }));
    }
  };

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
            onFinish={onSub}
            autoComplete='off'
            onValuesChange={onFormChange}
            {...layout}
          >
            <Form.Item noStyle>
              <Space.Compact block>
                <Form.Item
                  label='Frequency'
                  name={NAMEPATH_RECURRENCE_FORM.freq}
                  rules={[
                    {
                      required: true,
                      message: 'Please select Frequency!',
                    },
                  ]}
                  style={{ width: '100%' }}
                >
                  <XmSelect
                    placeholder='Select Frequency'
                    onChange={handleFrequency}
                    options={frequencyOptionsRecurrenceForm}
                    ignoreReadonly
                  />
                </Form.Item>
                <Popover content={CONTENT_FREQUENCY} trigger='click' placement='right'>
                  <Button icon={<QuestionCircleOutlined />} />
                </Popover>
              </Space.Compact>
            </Form.Item>
            <Form.Item noStyle>
              <Space.Compact block>
                <Form.Item
                  label='Timezone'
                  name={NAMEPATH_RECURRENCE_FORM.tzid}
                  style={{ width: '100%' }}
                  required
                >
                  <XmTimeZoneSelect
                    local={GLOB.userInfo.timezone}
                    style={{ width: '100%' }}
                    onChange={onChangeTimezone}
                  />
                </Form.Item>
                <Popover content={CONTENT_BY_TIMEZONE} trigger='click' placement='right'>
                  <Button icon={<QuestionCircleOutlined />} />
                </Popover>
              </Space.Compact>
            </Form.Item>
            <Form.Item noStyle>
              <Space.Compact block>
                <Form.Item
                  label='By Hour'
                  name={NAMEPATH_RECURRENCE_FORM.hour}
                  style={{ width: '100%' }}
                >
                  <InputNumber
                    placeholder='0 to 23'
                    style={{ width: '100%' }}
                    onChange={onChangeByHour}
                  />
                </Form.Item>
                <Popover content={CONTENT_BY_HOUR} trigger='click' placement='right'>
                  <Button icon={<QuestionCircleOutlined />} />
                </Popover>
              </Space.Compact>
            </Form.Item>
            <Form.Item noStyle>
              <Space.Compact block>
                <Form.Item
                  label='By Weekday'
                  name={NAMEPATH_RECURRENCE_FORM.weekday}
                  style={{ width: '100%' }}
                >
                  <TreeSelect
                    {...treeDayProps}
                    allowClear
                    virtual={false}
                    treeNodeFilterProp='title'
                    disabled={isDisableSelect}
                    onChange={onChangeByWeek}
                  />
                </Form.Item>
                <Popover content={CONTENT_WEEK} trigger='click' placement='right'>
                  <Button
                    style={{ height: '26px', marginTop: '1px' }}
                    icon={<QuestionCircleOutlined />}
                  />
                </Popover>
              </Space.Compact>
            </Form.Item>
            <Form.Item noStyle>
              <Space.Compact block>
                <Form.Item
                  label='By Month'
                  name={NAMEPATH_RECURRENCE_FORM.month}
                  style={{ width: '100%' }}
                >
                  <TreeSelect
                    {...treeMonthProps}
                    allowClear
                    virtual={false}
                    treeNodeFilterProp='title'
                    disabled={isDisableSelect}
                    onChange={onChangeByMonth}
                  />
                </Form.Item>
                <Popover content={CONTENT_MONTH} trigger='click' placement='right'>
                  <Button
                    style={{ height: '26px', marginTop: '1px' }}
                    icon={<QuestionCircleOutlined />}
                  />
                </Popover>
              </Space.Compact>
            </Form.Item>
            <Form.Item noStyle>
              <Space.Compact block>
                <Form.Item
                  label='By Setpos number'
                  name={NAMEPATH_RECURRENCE_FORM.setpos}
                  style={{ width: '100%' }}
                >
                  <InputNumber
                    min={-366}
                    max={366}
                    placeholder='-366 to 366'
                    disabled={isDisableSelect}
                    onChange={onChangeSetpos}
                    style={{ width: '100%' }}
                  />
                </Form.Item>
                <Popover content={CONTENT_SET_POS} trigger='click' placement='right'>
                  <Button icon={<QuestionCircleOutlined />} />
                </Popover>
              </Space.Compact>
            </Form.Item>
            <Form.Item noStyle>
              <Space.Compact block>
                <Form.Item
                  label='By Week number'
                  name={NAMEPATH_RECURRENCE_FORM.week_number}
                  style={{ width: '100%' }}
                >
                  <InputNumber
                    min={-53}
                    max={53}
                    placeholder='-53 to 53'
                    disabled={isDisableSelect}
                    onChange={onChangeWeekNumber}
                    style={{ width: '100%' }}
                  />
                </Form.Item>
                <Popover content={CONTENT_WEEK_DAY} trigger='click' placement='right'>
                  <Button icon={<QuestionCircleOutlined />} />
                </Popover>
              </Space.Compact>
            </Form.Item>
            <Form.Item noStyle>
              <Space.Compact block>
                <Form.Item
                  label='By Month day number'
                  name={NAMEPATH_RECURRENCE_FORM.month_day}
                  style={{ width: '100%' }}
                >
                  <InputNumber
                    min={-31}
                    max={31}
                    placeholder='-31 to 31'
                    disabled={isDisableSelect}
                    onChange={onChangeMonthNumber}
                    style={{ width: '100%' }}
                  />
                </Form.Item>
                <Popover content={CONTENT_MONTH_DAY} trigger='click' placement='right'>
                  <Button icon={<QuestionCircleOutlined />} />
                </Popover>
              </Space.Compact>
            </Form.Item>
            <Form.Item noStyle>
              <Space.Compact block>
                <Form.Item
                  label='By Year day number'
                  name={NAMEPATH_RECURRENCE_FORM.year_day}
                  style={{ width: '100%' }}
                >
                  <InputNumber
                    min={-366}
                    max={366}
                    placeholder='-366 to 366'
                    disabled={isDisableSelect}
                    onChange={onChangeYearNumber}
                    style={{ width: '100%' }}
                  />
                </Form.Item>
                <Popover content={CONTENT_YEAR_DAY} trigger='click' placement='right'>
                  <Button icon={<QuestionCircleOutlined />} />
                </Popover>
              </Space.Compact>
            </Form.Item>
            <Form.Item style={{ marginLeft: 130, float: 'right' }}>
              <Space>
                <Button htmlType='button' onClick={handleCancelRecurrence}>
                  Cancel
                </Button>
                <Button htmlType='submit' type='primary' onClick={checkRecRules}>
                  Use this rule
                </Button>
              </Space>
            </Form.Item>
          </Form>
        </Col>
        <Col span={12}>
          <Divider titlePlacement='left' plain style={{ marginTop: 10 }}>
            Nearest future occurrences
          </Divider>
          <gs.Grid
            size='small'
            pagination={false}
            columns={columns}
            dataSource={
              freqValue &&
              dataTableRecurrence?.filter((e) => {
                const date = new Date(e.date).getTime();
                return date >= new Date().getTime();
              })
            }
            scroll={{ y: 400 }}
          />
        </Col>
      </Row>
    </XmModal>
  );
};

export default ReporterRecurrenceForm;
