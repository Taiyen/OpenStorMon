import { PlayCircleOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { MailGroup } from '@dto/mailGroup.dto';
import { UpdateReport } from '@dto/report.dto';
import { Button, Checkbox, Col, Divider, Form, Input, Row, Space, Spin, Tooltip } from 'antd';
import { CheckboxChangeEvent } from 'antd/es/checkbox';
import axios, { AxiosError } from 'axios';
import { uniqBy } from 'lodash-es';
import { CSSProperties, Dispatch, FC, SetStateAction, useContext, useEffect, useState } from 'react';
import { useAppGlobStore } from 'src/appGlobalStore';
import { saveBlobToFile } from 'src/component/apiDownloader/XmApiDownloader';
import { appendShareGroupToEmails } from 'src/component/emailGroups/XmEmailGroups';
import { toFormValues } from 'src/component/recurrence/recurrenceValues';
import { RecurrenceResultValues } from 'src/component/recurrence/types';
import useRecurrenceRule from 'src/component/recurrence/useRecurrenceRule';
import XmRecurrenceModal from 'src/component/recurrence/XmRecurrenceModal';
import { XmSelect } from 'src/component/select/XmSelect';
import { isValidateWhiteSpace } from 'src/content/configuration/userManagement/groups/helpers/functions';
import {
  XmFileStorageHelp,
  XmHelpTooltip,
} from 'src/content/tools/exporter/components/ExporterSaveModuleForm';
import { isValidateLabel } from 'src/content/tools/exporter/helpers/ExporterFunctions';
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
import { showUnSaveModal } from '../../helpers/functions';
import { NAMEPATH_REPORTER_FORM } from '../../interface/constants';
import { ISavedReport } from '../../interface/iReporterItemsModal';
import './ReporterForm.less';
import ReporterFormSkeleton from './ReporterFormSkeleton';

const formItemLayout = {
  labelCol: { span: 6 },
  wrapperCol: { span: 16 },
};

const RULE_TEXT: CSSProperties = {
  display: 'inline-block',
  maxWidth: 320,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  verticalAlign: 'bottom',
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

  const { ruleText } = useRecurrenceRule(
    toFormValues(dataSaveReport?.recurrence ?? dataReport?.recurrence ?? {})
  );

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
      }
      updObjToSaveReport(dataReport, setDataSaveReport);
      timeOutSkeleton(setIsSkeleton, false, 100);
    }
  }, []);

  const onSubmitFormReporter = async (values: UpdateReport) => {
    const recurrence = dataSaveReport?.recurrence;
    const payload: UpdateReport = {
      ...dataSaveReport,
      recurrence:
        reportRecurrenceValue && recurrence?.freq
          ? { ...recurrence, rrule: ruleText || recurrence.rrule || '' }
          : null,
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
    formRecurrence.resetFields();
    if (checked) {
      setIsModalRecurrence(true);
      return;
    }

    formReporter.setFieldsValue({ recurrence: undefined });
    setDataSaveReport((prevData) => ({
      ...prevData,
      recurrence: undefined,
    }));
  };

  const handleRecurrenceSubmit = (values: RecurrenceResultValues) => {
    setIsGenerate(true);
    setIsModalRecurrence(false);
    checkRecRules();
    setDataSaveReport((state) => ({
      ...state,
      recurrence: { ...state?.recurrence, ...values },
    }));
  };

  const handleRecurrenceCancel = () => {
    setIsModalRecurrence(false);
    const confirmed = dataSaveReport?.recurrence;
    if (confirmed?.freq) {
      formRecurrence.setFieldsValue(toFormValues(confirmed));
      return;
    }
    formReporter.setFieldsValue({ recurrence: undefined });
    formRecurrence.resetFields();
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
                {reportRecurrenceValue && (
                  <Tooltip title={ruleText}>
                    <span style={RULE_TEXT}>{ruleText}</span>
                  </Tooltip>
                )}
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
            <XmRecurrenceModal
              open={isModalRecurrence}
              form={formRecurrence}
              onSubmit={handleRecurrenceSubmit}
              onCancel={handleRecurrenceCancel}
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
                  <XmHelpTooltip
                    content='You can create a new Email group in Reporter -> Email.'
                    placement='top'
                  >
                    <QuestionCircleOutlined style={{ cursor: 'help' }} />
                  </XmHelpTooltip>
                </Col>
              </Row>
            </Form.Item>
            <Form.Item label='Sharing Group'>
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
                  <XmHelpTooltip
                    content={
                      <XmFileStorageHelp
                        tool='Reporter'
                        path='<NG-HOME>/server-nest/files/reporter/report-<LABEL>-<TIMESTAMP>.pdf'
                      />
                    }
                  />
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


