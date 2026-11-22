import { IMetric, ItemGroupMetricRequest, MetricsResponseDTO } from '@dto/architecture.dto';
import { ItemGroup } from '@dto/customGroup.dto';
import { CustomTopBox, CustomTopRequest, CustomTopResponseDTO, Tab } from '@dto/pageResponse.dto';
import { Button, Form } from 'antd';
import { RangePickerProps } from 'antd/es/date-picker';
import { useForm } from 'antd/es/form/Form';
import { AxiosError } from 'axios';
import dayjs from 'dayjs';
import { useEffect, useMemo, useRef, useState } from 'react';
import { TimeRange } from 'src/component/dataTimePicker/XmDateTimePicker';
import XmRangeDatePicker from 'src/component/dataTimePicker/XmRangeDatePicker';
import { XmModal } from 'src/component/modal/XmModal';
import { XmSelect } from 'src/component/select/XmSelect';
import { makePreviewApiData } from 'src/component/selectItems/comp/preview/CgPreviewHandler';
import { usePreviewModal } from 'src/component/selectItems/comp/preview/Preview';
import XmRule, { defaultRule, formatRuleDataForApi, validRule } from 'src/component/selectItems/XmRule';
import { RuleGroup } from 'src/component/selectItems/XmRuleList';
import { XmSpinner } from 'src/component/spinner/XmSpinner';
import BoxPage from 'src/content/basePage/BoxPage';
import { API_URL } from 'src/data/Api';
import { Log } from 'src/service/log.service';
import { postApi } from 'src/util/apiCalls';
import { GLOB } from 'src/util/Glob';
import { UnitHelper, UnitOption } from 'src/util/UnitHelper';
import './CustomTopPart.less';

interface Props {
  box: CustomTopBox;
  tabName: string;
}

type CustomTopType = 'max' | 'avg';

const CustomTopPart = ({ box }: Props) => {
  const [range, setRange] = useState<TimeRange>({ start: new Date(new Date().getTime() - 86400000), end: new Date() });
  const [type, setType] = useState<CustomTopType>('avg');
  const [isError, setIsError] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [metricOptions, setMetricOptions] = useState<UnitOption<IMetric>[]>([]);
  const [selectedMetrics, setSelectedMetrics] = useState<string[]>([]);
  const [metricsLoading, setMetricsLoading] = useState(false);
  const [rule, setRule] = useState<RuleGroup>();
  const [isItemSelectOpen, setIsItemSelectOpen] = useState(false);
  const cls = useMemo(() => GLOB.menuService.hwTypes.find(ht => ht.hw_type === box.hw_type)?.class, [box.hw_type]);
  const controller = useRef<AbortController>(undefined);
  const tab = useRef<Tab>(undefined);
  const [form] = useForm<{ rule: RuleGroup; }>();
  const [showPreview, contextHolderRegex] = usePreviewModal();

  useEffect(() => {
    const rule = { ...defaultRule, items: undefined, regex: ['.*'] } as RuleGroup;
    setRule(rule);
    loadMetrics(rule);
    return () => controller.current?.abort();
  }, []);

  const handleChange = (value: CustomTopType) => setType(value);

  const handleClick = () => {
    if (!range.end || !range.start) {
      setIsError(true);
      return;
    }

    setIsLoading(true);
    if (controller.current)
      controller.current.abort();

    controller.current = new AbortController();
    postApi<CustomTopResponseDTO, CustomTopRequest>('/api/menu/v1/top', {
      ...box,
      type,
      itemGroup: box.showItemGroupSelect ? getRuleDTO() : undefined,
      metrics: box.showMetricsSelect ? selectedMetrics : box.metrics,
      start: toSeconds(range.start),
      end: toSeconds(range.end)
    },
      { signal: controller.current.signal }).then(
        ({ data }) => { tab.current = data.data; },
        (reason: AxiosError) => Log.error('Failed to get CustomTop data', reason)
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

  function getRuleDTO(rg: RuleGroup = rule): ItemGroup {
    return formatRuleDataForApi(rg);
  }

  function loadMetrics(rg: RuleGroup = rule) {
    setMetricsLoading(true);
    postApi<MetricsResponseDTO, ItemGroupMetricRequest>(API_URL.ARCHITECTURE + "/metrics", {
      class: cls,
      hw_type: box.hw_type,
      subsystem: box.subsystem,
      ...getRuleDTO(rg)
    }).then(resp => {
      setMetricOptions(resp.data.data.map(UnitHelper.metric2option));
    }, reason => Log.error('Failed to get metrics!', reason)).finally(() => setMetricsLoading(false));
  }

  const showItemSelect = () => {
    form.setFieldValue('rule', rule);
    setIsItemSelectOpen(true);
  };

  const handleItemSelectOk = () => {
    form.validateFields().then(() => {
      const validatedRule = form.getFieldValue('rule');
      setRule(validatedRule);
      loadMetrics(validatedRule);
      setIsItemSelectOpen(false);
    }, reason => Log.error('Form is invalid!', reason));
  };

  return (
    <>
      <div className='xm-top-custom-control-container'>
        {box.showItemGroupSelect && <Button onClick={showItemSelect}>Select Items</Button>}
        {box.showMetricsSelect && <XmSelect className='xm-top-custom-metric' placeholder="Select metrics"
          mode='multiple' maxTagCount="responsive" allowClear ignoreReadonly
          options={metricOptions} value={selectedMetrics} onChange={(value) => setSelectedMetrics(value)}
          loading={metricsLoading}
        />}
        <XmRangeDatePicker
          className={isError ? 'error-select' : ''}
          defaultValue={[dayjs(range.start), dayjs(range.end)]}
          onChange={handleRangeChange}
        />
        <XmSelect
          style={{ width: 60 }}
          value={type}
          options={selectOptions}
          onChange={handleChange}
          ignoreReadonly
        />
        <Button onClick={handleClick}>Show</Button>
      </div>
      {box.showItemGroupSelect && <div className='xm-top-custom-info'>All items are selected by default. Adjust the selection as needed.</div>}
      {isLoading ? <XmSpinner /> : tab.current ? <div className='box-page-wrapper'><BoxPage tab={{ ...tab.current }} renderBreadcrumb={false} /></div> : null}
      <XmModal
        title='Select items'
        width={550}
        open={isItemSelectOpen}
        onOk={handleItemSelectOk}
        onCancel={() => setIsItemSelectOpen(false)}
        mask={XmModal.MASK_NOT_CLOSABLE}
        destroyOnHidden
      >
        <Form form={form}>
          <XmRule cls={cls || box.hw_type} hw_type={cls ? box.hw_type : undefined} subsystem={box.subsystem} mountPoint={['rule']} />
          <Form.Item shouldUpdate>
            {({ getFieldValue }) => {
              const currentRule = getFieldValue('rule');
              const handlePreviewClick = () => {
                showPreview({
                  subsystem: box.subsystem,
                  hw_type: cls ? box.hw_type : undefined,
                  data: makePreviewApiData({
                    cls: cls || box.hw_type,
                    hwType: cls ? box.hw_type : undefined,
                    subsystem: box.subsystem,
                    ...currentRule
                  }),
                });
              };
              return <Button className='xm-custom-top xm-btn-preview' disabled={!validRule(currentRule)} onClick={handlePreviewClick}>Preview</Button>;
            }}
          </Form.Item>
          {contextHolderRegex}
        </Form>
      </XmModal>
    </>
  );
};

const selectOptions: { value: CustomTopType, label: 'Avg' | 'Max'; }[] = [{ value: 'avg', label: 'Avg' }, { value: 'max', label: 'Max' }];
const toSeconds = (data: Date) => data.getTime() / 1000;

export default CustomTopPart;