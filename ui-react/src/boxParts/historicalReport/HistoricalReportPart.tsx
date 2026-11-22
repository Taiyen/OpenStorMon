import { EyeOutlined } from '@ant-design/icons';
import { IMetric, Item, ItemGroupMetricRequest, MetricsResponseDTO, Subsystem, SubsystemsResponseDTO } from '@dto/architecture.dto';
import { HistoricalReportBox, Page, PageResponseDTO } from '@dto/pageResponse.dto';
import { LiveReport, LiveReportSubsystem } from '@dto/report.dto';
import { Button, Card, CardProps, Checkbox, Divider, Empty, Form, TabsProps } from 'antd';
import { RangePickerProps } from 'antd/es/date-picker';
import { useForm } from 'antd/es/form/Form';
import { AxiosError } from 'axios';
import dayjs from "dayjs";
import { PropsWithChildren, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { XmBreadcrumb } from 'src/component/breadcrumb/XmBreadcrumb';
import { TimeRange } from 'src/component/dataTimePicker/XmDateTimePicker';
import XmRangeDatePicker from 'src/component/dataTimePicker/XmRangeDatePicker';
import { RANGE_PICKER_PRESETS } from 'src/component/dataTimePicker/rangePickerPresets';
import { XmModal } from 'src/component/modal/XmModal';
import { XmSelect } from 'src/component/select/XmSelect';
import { CustomFormCompProps } from 'src/component/selectItems/comp/Items';
import cgPreviewHandler, { makePreviewApiData } from 'src/component/selectItems/comp/preview/CgPreviewHandler';
import { usePreviewModal } from 'src/component/selectItems/comp/preview/Preview';
import XmRule, { defaultRule, defaultRuleParent, formatRuleDataForApi } from 'src/component/selectItems/XmRule';
import { RuleGroup } from 'src/component/selectItems/XmRuleList';
import { XmSpinner } from 'src/component/spinner/XmSpinner';
import XmTabsSticky from 'src/component/stickyTab/XmTabsSticky';
import BoxPage from 'src/content/basePage/BoxPage';
import { API_URL } from 'src/data/Api';
import { useAbortController } from "src/hook/useAbortController";
import { Log } from 'src/service/log.service';
import { getApi, postApi } from 'src/util/apiCalls';
import { GLOB } from 'src/util/Glob';
import { UnitHelper } from 'src/util/UnitHelper';
import './HistoricalReportPart.less';

interface Props {
  box: HistoricalReportBox;
  tabName: string;
}

interface SubsystemData extends Omit<LiveReportSubsystem, 'items'> {
  items: RuleGroup;
  subsystemLabel: string;
}

interface FormData extends Omit<Required<LiveReport>, 'start' | 'end' | 'subsystems'> {
  time: TimeRange;
  subsystems: SubsystemData[];
};

const HistoricalReportPart = ({ box: { items } }: Props) => {
  const [isLoadingSubsystem, setIsLoading] = useState(false);
  const { signal } = useAbortController();
  const [form] = useForm<FormData>();
  const lastFetchedSubs = useRef<Record<'cls' | 'hwType', string>>({ cls: undefined, hwType: undefined });
  const [subsystems, setSubsystems] = useState<Subsystem[]>([]);
  const [isLoadingReport, setIsLoadingReport] = useState(false);
  const reportData = useRef<Page>(undefined);
  const [activeTab, setActiveTab] = useState<string>('config');

  const handleValuesChange = (changedValues: Partial<FormData>) => {
    if (changedValues.parent_id) {
      const item = items.find(item => item.item_id == changedValues.parent_id);
      form.setFieldsValue({
        class: item.class,
        hw_type: item.hw_type,
        subsystems: []
      });

      const { cls, hwType } = lastFetchedSubs.current;
      if (cls !== item.class || hwType !== item.hw_type) {
        lastFetchedSubs.current = { cls: item.class, hwType: item.hw_type };
        setIsLoading(true);
        getApi<SubsystemsResponseDTO>(`/api/architecture/v1/subsystems?hw_type=${item.hw_type}&type=timeseries`, signal).then(
          ({ data: { data } }) => setSubsystems(data.filter(s => s.subsystem !== item.subsystem)),
          reason => Log.error('Failed to get dashboard!', reason)
        ).finally(() => setIsLoading(false));
      }
    }
  };

  const handleGenerateReport = () => {
    const data: FormData = form.getFieldsValue(true);
    const { subsystems, time, ...restData } = data;
    const dataApi: LiveReport = {
      ...restData,
      start: Math.round(time.start.getTime() / 1000),
      end: Math.round(time.end.getTime() / 1000),
      subsystems: subsystems.map(s => ({
        ...s,
        items: formatRuleDataForApi(s.items)
      }))
    };

    setIsLoadingReport(true);
    postApi<PageResponseDTO, LiveReport>('/api/reporter/v1/live', dataApi, { signal }).then(
      response => {
        reportData.current = response.data.data;
        setActiveTab(reportData.current.tabs[0].title);
      },
      (reason: AxiosError) => Log.error('Failed to get report data', reason)
    ).finally(() => setIsLoadingReport(false));
  };

  const handleFormFail = () => Log.info('Fill in all required information first.');
  const handleTabChange = (tab: string) => setActiveTab(tab);
  const handleResetForm = () => {
    form.resetFields();
    setSubsystems([]);
    lastFetchedSubs.current = { cls: undefined, hwType: undefined };
  };

  const tabItems: TabsProps['items'] = [{
    key: 'config',
    label: 'Report Settings',
    children: <>
      <XmBreadcrumb key='xmBC' />
      <Form<FormData>
        form={form}
        initialValues={formInitData}
        onValuesChange={handleValuesChange}
        onFinish={handleGenerateReport}
        onFinishFailed={handleFormFail}
        labelCol={{ span: 7 }}
        disabled={isLoadingReport}
      >
        <Form.Item name='parent_id' label='Device' rules={[{ required: true, message: '' }]}>
          <XmSelect className='xm-device-select'
            placeholder='Select device'
            showSearch={{ filterSort: (a, b) => GLOB.naturalSort(a.label, b.label) }}
            options={items.map(item => ({
              label: item.label,
              value: item.item_id,
            }))}
            ignoreReadonly
          />
        </Form.Item>
        <Form.Item name='time' label='Time Range' rules={[{ required: true }]} >
          <RangeDataPickerFormItem />
        </Form.Item>
        <Form.Item name='aggregated' label='Data aggregation' className='xm-form-item-aggregated' valuePropName="checked">
          <Checkbox />
        </Form.Item>
        <Form.Item<FormData> shouldUpdate={(prevValues, curValues) => prevValues.parent_id !== curValues.parent_id}>
          <Form.List name='subsystems' rules={[
            {
              validator: (_, subsystems: SubsystemData[]) => {
                if (!subsystems.length)
                  return Promise.reject(new Error('Select at least one subsystem!'));

                return Promise.resolve();
              },
            },
          ]}>
            {(subs, { add, remove }, { errors }) => {
              const subsystemClassName = errors.length ? 'xm-error' : '';
              if (isLoadingSubsystem || !subsystems.length) {
                return <CardWithLabel label={'Subsystems:'} className={subsystemClassName}>
                  {isLoadingSubsystem ? <XmSpinner /> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description='No Device selected' />}
                </CardWithLabel>;
              }

              const old = (form.getFieldValue('subsystems') as SubsystemData[]).map(s => s.subsystem);
              const handleCheckBox = (checkedValue: string[]) => {
                if (checkedValue.length > old.length) {
                  const newSubs = checkedValue.find(s => !old.includes(s));
                  const subsystemLabel = subsystems.find(s => s.subsystem == newSubs).label;
                  add({
                    subsystem: newSubs,
                    subsystemLabel,
                    metrics: [],
                    items: {
                      ...defaultRule,
                      parents: {
                        ...defaultRuleParent,
                        items: [parent]
                      }
                    }
                  });

                  return;
                }

                for (let i = 0; i < old.length; i++) {
                  if (!checkedValue.includes(old[i])) {
                    remove(subs[i].name);
                    return;
                  }
                }
              };

              const parentId: string = form.getFieldValue(['parent_id']);

              return <>
                <CardWithLabel label={'Subsystems:'} className={subsystemClassName}>
                  <Checkbox.Group
                    options={subsystems.map(sub => ({ value: sub.subsystem, label: sub.label }))}
                    onChange={handleCheckBox}
                    value={old}
                  />
                </CardWithLabel>
                {subs.length ?
                  <div className='xm-subsystems-cards-container'>
                    {subs.map(field => {
                      const sub: SubsystemData = form.getFieldValue(['subsystems', field.name]);
                      const handleRuleChange = (rule: RuleGroup) => {
                        form.setFieldValue(['subsystems', field.name, 'items'], rule);
                      };

                      return <MetricsList key={field.key}
                        parent={items.find(item => item.item_id == parentId)}
                        {...lastFetchedSubs.current}
                        subsystem={sub.subsystem}
                        formPathIndx={field.name}
                        onRuleChange={handleRuleChange}
                        cardLabel={`${sub.subsystemLabel}:`}
                      />;
                    })}
                  </div> : <></>
                }
              </>;
            }}
          </Form.List>
        </Form.Item>
        <Button onClick={handleResetForm}>Reset</Button>
        <Button htmlType='submit' loading={isLoadingReport}>Create report</Button>
      </Form>
    </>
  }];

  if (reportData.current && !isLoadingReport) {
    reportData.current.tabs.forEach(t => {
      tabItems.push({
        key: t.title,
        label: t.title,
        children: <Suspense fallback={<XmSpinner />}><BoxPage tab={t} /></Suspense>
      });
    });
  }

  return <XmTabsSticky className='xm-historical-report-container' activeKey={activeTab} onTabClick={handleTabChange} items={tabItems} />;
};

interface MetricsListsProps {
  cardLabel: string;
  cls: string;
  hwType: string;
  subsystem: string;
  parent: Item;
  formPathIndx: number;
  onRuleChange: (rule: RuleGroup) => void;
}

const MetricsList = ({ cls, hwType, subsystem, parent, formPathIndx, cardLabel, onRuleChange }: MetricsListsProps) => {
  const [isLoading, setIsLoading] = useState(false);
  const [metricsOptions, setMetricsOptions] = useState<IMetric[]>([]);
  const [form] = useForm<{ rule: RuleGroup; }>();
  const controller = useRef<AbortController>(new AbortController());
  const [showModal, modalContextHolder] = usePreviewModal();
  const [isItemSelectOpen, setIsItemSelectOpen] = useState(false);

  const rule = Form.useWatch('rule', form);
  const handlePreview = cgPreviewHandler(cls, hwType, subsystem, showModal)([rule]);
  const loadMetrics = useCallback((rule: RuleGroup) => {
    onRuleChange(rule);
    setIsLoading(true);
    const dataApi = makePreviewApiData({
      ...rule, cls,
      hwType,
      subsystem,
    });

    void postApi<MetricsResponseDTO, ItemGroupMetricRequest>(API_URL.ARCHITECTURE + "/metrics", dataApi, { signal: controller.current.signal }).then(
      ({ data: { data: dataReceived } }) => {
        setMetricsOptions(dataReceived);
      },
      reason => Log.error(`Failed to get metrics for subsystem ${dataApi.subsystem}!`, reason)
    ).finally(() => setIsLoading(false));
  }, [cls, hwType, subsystem]);

  useEffect(() => {
    const abortController = controller.current = new AbortController();
    if (subsystem == 'device') {
      loadMetrics({
        ...defaultRule,
        items: [{ item_id: parent.item_id, disabled: false }]
      });
    }

    return () => abortController.abort();
  }, [parent, subsystem, loadMetrics]);

  const showItemSelect = () => {
    form.setFieldsValue({
      rule: {
        ...defaultRule,
        parents: {
          ...defaultRuleParent,
          items: [parent]
        }
      }
    });
    setIsItemSelectOpen(true);
  };

  const handleItemSelectOk = () => {
    form.validateFields().then(() => {
      const validatedRule: RuleGroup = {
        ...form.getFieldValue('rule'),
        parents: {
          ...defaultRuleParent,
          items: [parent]
        },
      };
      loadMetrics(validatedRule);
      setIsItemSelectOpen(false);
    }).catch(reason => {
      Log.error('Failed to finish form!', reason);
    });
  };

  return <>
    <Form.Item name={[formPathIndx, "metrics"]} rules={[{
      message: '',
      validator: (_, metrics: string[]) => {
        if (!metricsOptions.length)
          return Promise.reject(new Error('No Items selected!'));

        if (!metrics.length)
          return Promise.reject(new Error('Select at least one subsystem!'));

        return Promise.resolve();
      },
    }]}>
      <MetricsFormItem
        isLoading={isLoading}
        metricsOptions={metricsOptions}
        cardLabel={cardLabel}
      >
        {subsystem !== 'device' &&
          <div className='xm-controls-container'>
            <Button onClick={showItemSelect} className={'xm-btn '}>Select Items</Button>
            <Button
              size='middle'
              onClick={handlePreview}
              className={'xm-btn'}
              icon={<EyeOutlined />}
              disabled={!metricsOptions.length}
            />
          </div>}
      </MetricsFormItem>
    </Form.Item>
    {modalContextHolder}
    <XmModal
      title='Select items'
      width={550}
      open={isItemSelectOpen}
      onOk={handleItemSelectOk}
      onCancel={() => setIsItemSelectOpen(false)}
      mask={XmModal.MASK_NOT_CLOSABLE}
      destroyOnHidden
    >
      <Form<{ rule: RuleGroup; }> form={form}>
        <XmRule withoutParents cls={cls} hw_type={hwType} subsystem={subsystem} mountPoint={['rule']} />
      </Form>
    </XmModal>
  </>;
};

interface MetricsFormItemProps extends PropsWithChildren<CustomFormCompProps<string[]>> {
  cardLabel: string;
  isLoading: boolean;
  metricsOptions: IMetric[];
}

const MetricsFormItem = ({ children, cardLabel, isLoading, metricsOptions, ...formRest }: MetricsFormItemProps) => {
  return <CardWithLabel label={cardLabel} className='xm-card-metrics'>
    {children}
    {isLoading ? <XmSpinner /> : metricsOptions.length ? <span>
      <Checkbox.Group
        {...formRest}
        options={metricsOptions.map(m => {
          const prefix = UnitHelper.getMetricPrefix(m);
          const shortcut = UnitHelper.getMetricShortcut(m, prefix);
          return { value: m.metric, label: m.label.toLocaleLowerCase() !== shortcut.toLocaleLowerCase() ? `${m.label} [${shortcut}]` : m.label };
        })}
      />
    </span>
      : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description='No Items selected' />
    }
  </CardWithLabel>;
};

interface CardWithLabelProps extends CardProps {
  label: string;
}

const CardWithLabel = ({ label, children, ...rest }: PropsWithChildren<CardWithLabelProps>) => {
  return <Card {...rest}>
    <Divider titlePlacement='start'>
      <span>{label}</span>
    </Divider>
    {children}
  </Card>;
};

const formInitData: FormData = {
  time: { start: new Date(new Date().getTime() - 86400000), end: new Date() },
  parent_id: undefined,
  hw_type: undefined,
  class: undefined,
  aggregated: false,
  subsystems: []
};

interface RangeDataPickerFormItemProps extends CustomFormCompProps<TimeRange> {
  tmp?: boolean;
}

const RangeDataPickerFormItem = ({ onChange }: RangeDataPickerFormItemProps) => {
  const handleRangeChange: RangePickerProps['onChange'] = (values) => {
    if (!values) {
      onChange?.({ start: undefined, end: undefined });
      return;
    }

    onChange?.({ start: values[0].toDate(), end: values[1].toDate() });
  };

  const historicalReportPresets: NonNullable<RangePickerProps['presets']> = [
    RANGE_PICKER_PRESETS.lastHour,
    RANGE_PICKER_PRESETS.lastDay,
    RANGE_PICKER_PRESETS.lastWeek,
    RANGE_PICKER_PRESETS.lastYear,
  ];

  return <XmRangeDatePicker
    defaultValue={[dayjs(new Date(Date.now() - 86400000)), dayjs()]}
    onChange={handleRangeChange}
    presets={historicalReportPresets}
  />;
};

export default HistoricalReportPart;