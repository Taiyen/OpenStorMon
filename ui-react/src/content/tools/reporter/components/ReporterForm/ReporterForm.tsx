import { PlayCircleOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { MailGroup } from '@dto/mailGroup.dto';
import { UpdateReport } from '@dto/report.dto';
import { Button, Checkbox, Col, Divider, Form, Input, Popover, Row, Space, Spin, Typography } from 'antd';
import { CheckboxChangeEvent } from 'antd/es/checkbox';
import axios, { AxiosError } from 'axios';
import { uniqBy } from 'lodash-es';
import { Dispatch, FC, SetStateAction, useContext, useEffect, useState } from 'react';
import { RRule } from 'rrule';
import { useAppGlobStore } from 'src/appGlobalStore';
import { saveBlobToFile } from 'src/component/apiDownloader/XmApiDownloader';
import { appendShareGroupToEmails } from 'src/component/emailGroups/XmEmailGroups';
import { XmSelect } from 'src/component/select/XmSelect';
import { isValidateWhiteSpace } from 'src/content/configuration/userManagement/groups/helpers/functions';
import { isValidateLabel } from 'src/content/tools/exporter/helpers/ExporterFunctions';
import { DataType, RRuleData } from 'src/content/tools/exporter/interfaces/interfacesForm';
import { Log } from 'src/service/log.service';
import { GLOB } from 'src/util/Glob';
import { usePrompt } from '../../../../../hook/usePrompt';
import {
  createReportAPI,
  editReportAPI,
  getPDFbyAPI,
  getReportByIdAPI,
} from '../../api/ReporterAPI';
import { FormContext, ReporterContext } from '../../context/contextReporter';
import { setRRules, showUnSaveModal } from '../../helpers/functions';
import { NAMEPATH_REPORTER_FORM } from '../../interface/constants';
import { ISavedReport } from '../../interface/iReporterItemsModal';
import ReporterRecurrence from '../ReporterRecurrenceForm';
import './ReporterForm.less';
import ReporterFormSkeleton from './ReporterFormSkeleton';

const { Text } = Typography;

const fileStorageContent = (
  <div>
    <p>Reporter files are stored in:</p>
    <p>
      <Text code>
        &lt;NG-HOME&gt;/server-nest/files/reporter/report-&lt;LABEL&gt;-&lt;TIMESTAMP&gt;.pdf
      </Text>
    </p>
    <p>
      (<Text code>NG-HOME</Text> is usually <Text code>/home/xormon/xormon-ng</Text>)
    </p>
  </div>
);

const formItemLayout = {
  labelCol: { span: 6 },
  wrapperCol: { span: 16 },
};

export const currentDate = new Date(new Date().setHours(0, 0, 0));

const ReportForm: FC = () => {
  const { formReporter, formRecurrence, dataSaveReport, setDataSaveReport, setIsFormValidate } =
    useContext(FormContext);

  const {
    dataReports,
    dataReport,
    setDataReport,
    isEditForm,
    setIsEditForm,
    setIsOpenForm,
    isSkeleton,
    setIsSkeleton,
    isGenerate,
    setIsGenerate,
    isLoadingEditReport,
    setIsLoadingEditReport,
    setIsLoadingReporterData,
  } = useContext(ReporterContext);

  const mailGroupOptions = useAppGlobStore(s => s.emailGroups);
  const mailGroupData = isEditForm && dataReport?.mail_groups?.length ? uniqBy([...dataReport.mail_groups, ...mailGroupOptions], 'mail_group_id') : mailGroupOptions;

  const sharedGroupOptions = GLOB.userInfo.groups;

  useEffect(() => {
    if (!isEditForm) {
      setIsGenerate(false);
    }
  }, [isEditForm]);

  usePrompt({ message: 'All changes will be lost.' }, isGenerate);

  const [isModalRecurrence, setIsModalRecurrence] = useState(false);
  const [intervalText, setIntervalText] = useState('');
  const [dataTableRecurrence, setDataTableRecurrence] = useState<DataType[]>([]);

  //RrulesState
  const [rrulesData, setRrulesData] = useState<RRuleData>({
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
    count: 99,
    interval: 1,
  });

  const reportLabelValue = Form.useWatch<string>(NAMEPATH_REPORTER_FORM.label, formReporter);
  const reportRecurrenceValue = Form.useWatch<boolean>(
    NAMEPATH_REPORTER_FORM.recurrence,
    formReporter
  );
  const emailGroups = Form.useWatch<number[]>(NAMEPATH_REPORTER_FORM.mailGroupIds, formReporter);
  const saveToHistory = Form.useWatch<boolean>(NAMEPATH_REPORTER_FORM.file, formReporter);

  const checkRecurrence = (recurrence: boolean, emailGroups: number[], saveToHistory: boolean) => {
    if (recurrence && !emailGroups?.length && !saveToHistory) {
      Log.warn(
        'No mailgroup is selected. Report will be generated, but it will not be sent nor saved, so it will be inaccessible. Are you sure you want to continue?'
      );
    }
  };

  const checkRecRules = () => {
    checkRecurrence(reportRecurrenceValue, emailGroups, saveToHistory);
  };

  useEffect(() => {
    reportLabelValue?.length ? setIsFormValidate(true) : setIsFormValidate(false);
  }, [reportLabelValue]);

  useEffect(() => {
    if (isModalRecurrence && dataReport?.recurrence?.freq?.length) {
      setRRules(rrulesData, setDataTableRecurrence, setIntervalText);
    }
  }, [isModalRecurrence]);

  const updObjToSaveReport = (
    dataReport: ISavedReport,
    setDataSaveReport: Dispatch<SetStateAction<ISavedReport>>
  ) => {
    const tmdDataReport: ISavedReport & {
      mail_groups: string;
      time_range: string;
    } = JSON.parse(JSON.stringify(dataReport));
    delete tmdDataReport.last_run_at;
    delete tmdDataReport.created_at;
    delete tmdDataReport.report_files;
    delete tmdDataReport.mail_groups;
    delete tmdDataReport.report_items;
    delete tmdDataReport.time_range;
    delete tmdDataReport.updated_at;
    setDataSaveReport(tmdDataReport);
  };

  const timeOutSkeleton = (
    setState: Dispatch<SetStateAction<boolean>>,
    param: boolean,
    ms: number
  ) => setTimeout(() => setState(param), ms);

  useEffect(() => {
    if (dataReport) {
      if (mailGroupOptions?.length && dataReport?.mail_groups?.length) {
        const tmpMailGroup: Record<number, MailGroup> = {};
        for (const globMailGroup of mailGroupOptions) {
          tmpMailGroup[globMailGroup.mail_group_id] = globMailGroup;
        }
        for (const mailGroup of dataReport.mail_groups) {
          if (!tmpMailGroup[mailGroup.mail_group_id]) {
            tmpMailGroup[mailGroup.mail_group_id] = mailGroup;
          }
        }
        // setAllMailGroups([...Object.values(tmpMailGroup).map(emailGroupToOption)])

      }
      updObjToSaveReport(dataReport, setDataSaveReport);
      timeOutSkeleton(setIsSkeleton, false, 100);
    }
    if (dataReport?.recurrence?.freq?.length) {
      //formReporter.setFieldValue(NAMEPATH_RECURRENCE_FORM.recurrence, true)
      const upValue = dataReport.recurrence.freq.toUpperCase();
      const freqDay = RRule[upValue];
      setRrulesData((state) => ({
        ...state,
        freq: freqDay,
        byhour: dataReport?.recurrence?.hour,
        byweekday: dataReport?.recurrence?.weekday?.map((e) => RRule[e]),
        bymonth: dataReport?.recurrence?.month,
        bysetpos: dataReport?.recurrence?.setpos,
        byweekno: dataReport?.recurrence?.week_number,
        bymonthday: dataReport?.recurrence?.month_day,
        byyearday: dataReport?.recurrence?.year_day,
        tzid: dataReport?.recurrence?.tzid
          ? dataReport.recurrence.tzid
          : Intl.DateTimeFormat().resolvedOptions().timeZone,
      }));
      setRRules(rrulesData, setDataTableRecurrence, setIntervalText);
    }
  }, []);

  useEffect(() => {
    // if (dataReport?.recurrence?.freq?.length || formRecurrence.getFieldsValue()?.freq?.length) {
    //   formReporter.setFieldValue(NAMEPATH_REPORTER_FORM.mode, NAMEPATH_RECURRENCE_FORM.recurrence)
    // }
    setRRules(rrulesData, setDataTableRecurrence, setIntervalText);
  }, [rrulesData]);

  useEffect(() => {
    if (dataSaveReport) {
      setDataSaveReport((state) => {
        return {
          ...state,
          recurrence: state?.recurrence?.freq ? { ...state.recurrence, rrule: intervalText } : null,
        };
      });
    }
  }, [intervalText]);

  const onSubmitFormReporter = async (values: UpdateReport) => {
    const payload: UpdateReport = {
      ...dataSaveReport,
      recurrence: reportRecurrenceValue ? dataSaveReport.recurrence : null,
      group_id: values?.group_id || null,
    };

    setIsLoadingReporterData(true);

    try {
      let responseData: ISavedReport;

      if (isEditForm) {
        await editReportAPI(dataReport.report_id, payload);
        Log.success('Report edited successfully!');
        const response = await getReportByIdAPI(dataReport.report_id);
        responseData = response.data.data;
      } else {
        const response = await createReportAPI(payload);
        Log.success('Report created successfully!');
        responseData = response.data.data;
        setIsEditForm(true);
      }

      const processedData: ISavedReport = {
        ...responseData,
        report_items: responseData?.report_items?.map((item) => ({
          ...item,
          parents: {
            ...item.parents,
            item_ids: item?.parents?.items?.map((subItem) => subItem.item_id),
          },
        })),
      };

      setDataReport(processedData);
      setDataSaveReport(processedData);
      setIsGenerate(false);
    } catch (error) {
      if (axios.isCancel(error)) return;
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
      Log.error(axiosError.response?.data?.message || 'An error occurred', axiosError);
    } finally {
      setIsLoadingReporterData(false);
    }
  };

  const onCancel = () => {
    if (isGenerate) {
      showUnSaveModal(setIsOpenForm, setIsGenerate, setDataReport);
      return;
    }
    setIsOpenForm(false);
    setDataReport(null);
    setIsGenerate(false);
  };

  const handleRecurrence = (e: CheckboxChangeEvent) => {
    const { checked } = e.target;
    setIsGenerate(true);
    if (!(checked && !emailGroups?.length && !saveToHistory)) {
      checkRecurrence(checked, emailGroups, saveToHistory);
    }
    if (checked) {
      setIsModalRecurrence(true);
      return;
    }

    setIntervalText('');
    formReporter.setFieldsValue({ recurrence: undefined });
    setDataSaveReport((prevData) => ({
      ...prevData,
      recurrence: undefined,
    }));
  };

  const onFormChange = (_, allValues: ISavedReport) => {
    setDataSaveReport((state) => ({
      ...state,
      label: allValues?.label,
      disabled: allValues?.disabled,
      mail_group_ids: allValues?.mail_group_ids,
      group_id: allValues?.group_id,
      on_generate_create_report_file: allValues?.on_generate_create_report_file,
    }));
  };

  const onSharedGroup = (value: number) => {
    if (value === undefined) {
      setDataSaveReport((prevData) => ({
        ...prevData,
        group_id: null,
      }));
    }
    setIsGenerate(true);
  };

  const onEmailGroups = (value: number[]) => {
    setIsGenerate(true);
    checkRecurrence(reportRecurrenceValue, value, saveToHistory);
  };

  const onSaveHistory = ({ target: { checked } }: CheckboxChangeEvent) => {
    setIsGenerate(true);
    checkRecurrence(reportRecurrenceValue, emailGroups, checked);
  };

  const handleGetPDF = async () => {
    setIsLoadingEditReport(true);
    const { report_id, label } = dataSaveReport;
    try {
      const responsePdf = await getPDFbyAPI(report_id, {
        responseType: 'blob',
      });
      void saveBlobToFile(responsePdf.data, `${label}.pdf`);
      const responseReport = await getReportByIdAPI(report_id);
      const { data } = responseReport.data;
      setDataReport(data);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      setIsLoadingEditReport(false);
    }
  };

  const onValidation = (_, value: string) => {
    if (isValidateWhiteSpace(value)) {
      return Promise.reject(new Error('Please, no white spaces'));
    }
    if (dataReport?.label !== value && isValidateLabel(value, dataReports)) {
      return Promise.reject(new Error('Please provide a unique name for your Report'));
    }
    return Promise.resolve();
  };

  const { readonly } = GLOB.userInfo;

  return (
    <Spin spinning={isLoadingEditReport}>
      <Divider className='xm-reporter-form-divider' titlePlacement='left' plain>
        Properties
      </Divider>
      <Form<ISavedReport>
        onFinish={onSubmitFormReporter}
        form={formReporter}
        {...formItemLayout}
        layout='horizontal'
        autoComplete='off'
        initialValues={{
          disabled: false,
          on_generate_create_report_file: true,
        }}
        onValuesChange={onFormChange}
        className='xm-reporter-form'
      >
        {isSkeleton ? (
          <ReporterFormSkeleton />
        ) : (
          <>
            <Form.Item
              label='Report label'
              name={NAMEPATH_REPORTER_FORM.label}
              className='xm-reporter-form-before_checkbox'
              rules={[
                {
                  required: true,
                  message: 'Please enter name of report',
                },
                {
                  validator: onValidation,
                },
                GLOB.TitleCharactersValidatorRule,
              ]}
            >
              <Input
                placeholder='Enter name of Report'
                onChange={() => setIsGenerate(true)}
                allowClear
                maxLength={70}
                disabled={readonly}
              />
            </Form.Item>
            <Form.Item
              label='Recurrence'
              name={NAMEPATH_REPORTER_FORM.recurrence}
              className='xm-reporter-form-recurrences'
              valuePropName='checked'
            >
              <Checkbox data-testid="reporter-form-recurrence-checkbox" onChange={handleRecurrence} disabled={readonly}>
                <span>{reportRecurrenceValue ? intervalText : ''}</span>
              </Checkbox>
            </Form.Item>
            {reportRecurrenceValue && (
              <Form.Item
                wrapperCol={{
                  offset: 6,
                  span: 16,
                }}
              >
                <Button
                  disabled={readonly}
                  htmlType='button'
                  onClick={() => setIsModalRecurrence(true)}
                >
                  Edit Recurrence
                </Button>
              </Form.Item>
            )}
            <ReporterRecurrence
              isModalRecurrence={isModalRecurrence}
              setIsModalRecurrence={setIsModalRecurrence}
              intervalText={intervalText}
              setIntervalText={setIntervalText}
              dataTableRecurrence={dataTableRecurrence}
              setDataTableRecurrence={setDataTableRecurrence}
              rrulesData={rrulesData}
              setRrulesData={setRrulesData}
              setDataSaveReport={setDataSaveReport}
              checkRecRules={checkRecRules}
            />
            <Form.Item label='Email groups'>
              <Row style={{ flexWrap: 'nowrap' }}>
                <Col data-testid="reporter-email-groups">
                  <Form.Item name={NAMEPATH_REPORTER_FORM.mailGroupIds} noStyle>
                    <XmSelect
                      style={{ width: '317px' }}
                      onChange={onEmailGroups}
                      options={appendShareGroupToEmails(mailGroupData)}
                      placeholder='Select Email groups'
                      maxTagCount="responsive"
                      allowClear
                      showSearch
                      mode='multiple'
                      fieldNames={{ value: 'mail_group_id' }}
                    />
                  </Form.Item>
                </Col>
                <Col style={{ display: 'flex', alignItems: 'center', marginLeft: '8px' }}>
                  <Popover
                    content={'You can create a new Email group in Reporter -> Email.'}
                    trigger='hover'
                    placement='top'
                  >
                    <QuestionCircleOutlined style={{ cursor: 'help' }} />
                  </Popover>
                </Col>
              </Row>
            </Form.Item>
            <Form.Item label='Sharing Group'>
              <Input.Group className='xm-reporter-form-mail' compact>
                <Form.Item name={NAMEPATH_REPORTER_FORM.groupId} noStyle>
                  <XmSelect
                    style={{ width: '100%' }}
                    options={sharedGroupOptions}
                    placeholder='Select one of your user groups'
                    allowClear
                    showSearch
                    onChange={onSharedGroup}
                    fieldNames={{ value: 'group_id', label: 'name' }}
                  />
                </Form.Item>
              </Input.Group>
            </Form.Item>
            <Form.Item label='Save to history' style={{ marginBottom: 5 }}>
              <Row style={{ flexWrap: 'nowrap' }}>
                <Col>
                  <Form.Item
                    name={NAMEPATH_REPORTER_FORM.file}
                    valuePropName='checked'
                    className='xm-reporter-checkbox'
                    noStyle
                  >
                    <Checkbox data-testid="reporter-save-to-history-checkbox" disabled={readonly} onChange={onSaveHistory} />
                  </Form.Item>
                </Col>
                <Col style={{ display: 'flex', alignItems: 'center', marginLeft: '4px' }}>
                  <Popover content={fileStorageContent} trigger='hover'>
                    <Button
                      type='text'
                      size='small'
                      icon={<QuestionCircleOutlined />}
                      style={{ padding: 0, cursor: 'help' }}
                    />
                  </Popover>
                </Col>
              </Row>
            </Form.Item>
            <Form.Item
              label='Disabled'
              name={NAMEPATH_REPORTER_FORM.disabled}
              className='xm-reporter-form-last_item'
              valuePropName='checked'
            >
              <Checkbox
                disabled={readonly}
                defaultChecked={false}
                onChange={() => setIsGenerate(true)}
              />
            </Form.Item>
            <Form.Item wrapperCol={{ offset: 6 }} style={{ textAlign: 'right', marginRight: 43 }}>
              <Space>
                <Button onClick={onCancel} htmlType='button'>
                  Cancel
                </Button>
                <Button
                  type='primary'
                  shape='round'
                  icon={<PlayCircleOutlined />}
                  htmlType='button'
                  onClick={handleGetPDF}
                  disabled={isGenerate || !reportLabelValue}
                >
                  Run
                </Button>
                <Button type='primary' htmlType='submit' disabled={!isGenerate}>
                  {isEditForm ? 'Save' : 'Create'}
                </Button>
              </Space>
            </Form.Item>
          </>
        )}
      </Form>
    </Spin>
  );
};

export default ReportForm


