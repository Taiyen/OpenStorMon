import { DeleteOutlined, PlayCircleOutlined, PlusOutlined } from "@ant-design/icons";
import { ALERT_LEVEL, DETECTION_MODE, PREDICTIVE_MODEL } from "@const/alerting.constants";
import { STATUS } from "@const/healthStatus.constants";
import { AlertLevel } from "@dto/alerting.dto";
import { ItemGroupConfigurationRequest, ItemGroupMetricRequest, MetricsResponseDTO, PropsResponseDTO } from "@dto/architecture.dto";
import { ItemGroup } from "@dto/customGroup.dto";
import { Form, InputNumber, Popconfirm, TimePicker, TimePickerProps, TimeRangePickerProps } from "antd";
import { DefaultOptionType } from "antd/es/select";
import { AxiosResponse } from "axios";
import * as KeyCode from 'keycode-js';
import { ComponentProps, FC, JSX, memo, useContext, useEffect, useRef, useState } from "react";
import { BsExclamationTriangle } from "react-icons/bs";
import { XmButton } from "src/component/button/XmButton";
import { XmSelect } from "src/component/select/XmSelect";
import type XmRule from "src/component/selectItems/XmRule";
import { XmSelectProperties } from "src/component/selectProperties/XmSelectProperties";
import { XmSpinner } from "src/component/spinner/XmSpinner";
import { XmTableScope } from "src/component/table/XmTable";
import { ColProps, XmTableEntry } from "src/component/table/tableTypes";
import { API_URL } from "src/data/Api";
import { Log } from "src/service/log.service";
import { ColorUtil } from 'src/util/ColorUtil';
import { GLOB } from 'src/util/Glob';
import { TextUtil } from "src/util/TextUtil";
import { UnitHelper } from "src/util/UnitHelper";
import { getApi, postApi } from "src/util/apiCalls";
import { v4 as uuidv4 } from 'uuid';
import { AlertingGlobalContext } from "../Alerting";
import { AlertTableData, AlertTriggerOn, AlertType, IntegrationTarget } from "../AlertingTypes";
import { checkAnomaly } from "../alertingService";
import { AlertItemTimelineButton } from "./AlertGroupTimelineModal";
import { AlertingContext } from "./AlertingCfgBase";
import { AlertGroupTableData, getHoursRangeEnd, getHoursRangeStart } from "./AlertingTable";

const { RangePicker } = TimePicker;

const ALERT_LEVEL_OPTIONS: DefaultOptionType[] = Object.values(ALERT_LEVEL).map(al => ({ value: al, label: al }));
const ALERT_MODE_OPTIONS: DefaultOptionType[] = Object.values(DETECTION_MODE).map(dm => ({ value: dm, label: dm }));
const ALERT_PREDICTIVE_MODEL_OPTIONS: DefaultOptionType[] = Object.entries(PREDICTIVE_MODEL).map(([value, label]) => ({ value, label }));
const ALERT_STATUS_OPTIONS: DefaultOptionType[] = [{ value: STATUS.CRITICAL, label: STATUS.CRITICAL }];

const TRIGGER_ON_OPTIONS: DefaultOptionType[] = Object.entries(AlertTriggerOn).map(([value, label]) => ({ value: label, label: <span title={value}>{label}</span> }));

export const ALERT_WARN_ICON = <BsExclamationTriangle color={ColorUtil.STATUS_COLOR.warn} />;

const HOURS_MASK = 'HH';
/** Mask format keeps rc-picker's keyboard editing - a plain string format attaches no key handlers. */
const HOURS_FORMAT = { type: 'mask', format: HOURS_MASK } as const;

const ARROW_REVERSE: Readonly<Partial<Record<string, string>>> = {
  [KeyCode.CODE_UP]: KeyCode.CODE_DOWN,
  [KeyCode.CODE_DOWN]: KeyCode.CODE_UP,
};

/** Hides the mask hint rc-picker writes into an empty focused field. */
const HoursInput = ({ value, ...props }: ComponentProps<'input'>) =>
  <input {...props} value={value === HOURS_MASK ? '' : value} />;

const HOURS_COMPONENTS = { input: HoursInput } as const;
const HOURS_POPUP_CLASS = 'xm-alert-hours-pop';

/** rc-picker keeps a time panel open after a pick (multi-column semantics); close it on any panel click. */
const HourPicker = (props: TimePickerProps) => {
  const [open, setOpen] = useState(false);
  return <TimePicker {...props} format={HOURS_MASK} showNow={false} needConfirm={false}
    classNames={{ popup: { root: HOURS_POPUP_CLASS } }}
    onCalendarChange={() => setOpen(false)}
    open={open} onOpenChange={setOpen}
  //panelRender={panel => <div onClick={() => setOpen(false)}>{panel}</div>}
  />;
};

/**
 * Convert UI ItemGroup into BE notation
 * @param ag UI {@link AlertGroupTableData} extension of AlertGroup
 * @returns Selector {@link ItemGroup} for {@link XmRule}
 */
export function getItemGroup(ag: AlertGroupTableData): ItemGroup {
  return {
    item_ids: ag.items?.map(ai => ai.item_id),
    regex: ag.regex,
    tags: ag.tags?.map(t => t.tag_id),
    exclude: AlertGroupTableData.getExclude(ag.exclude) ?
      { ...ag.exclude, tags: ag.exclude?.tags?.map(t => t.tag_id), item_ids: ag.exclude?.items?.map(i => i.item_id) } : null,
    parents: AlertGroupTableData.getParents(ag.parents) ?
      { ...ag.parents, tags: ag.parents?.tags?.map(t => ({ tag_id: t.tag_id, subsystem: t.subsystem })), item_ids: ag.parents?.items?.map(i => i.item_id) } : null,
  };
}

interface NestedAlertProps {
  group: AlertGroupTableData;
  tabIndex: number;
}

const AlertTableNestedInner: FC<NestedAlertProps> = ({ group, ...props }) => {
  const aborter = useRef<AbortController>(undefined);

  const [context, setContext] = useContext(AlertingContext);
  const [globCtx] = useContext(AlertingGlobalContext);

  const [tscope] = useState(() => new XmTableScope<AlertTableData>('plain'));
  const [metricsLoading, setMetricsLoading] = useState(false);
  const [propsLoading, setPropsLoading] = useState(false);

  const form = Form.useFormInstance<AlertGroupTableData>();

  const useStore = context.useStore;
  const tabKey = useStore(s => s.alertTabs[props.tabIndex]?.key);
  const mergeGroup = useStore(s => s.mergeGroup);
  const setGroup = useStore(s => s.setGroup);

  const metricOptions = context.metricGroupOptionsByTab?.[tabKey]?.[group?.key];
  const propertyOptions = context.propertyGroupOptionsByTab?.[tabKey]?.[group?.key];

  useEffect(() => {
    aborter.current = new AbortController();
    loadMetrics();
    loadProperties();
    return () => {
      aborter.current.abort();
    };
  }, [JSON.stringify(group.rule)]);

  if (!group) return;

  function getMetricOption(metric: string) {
    return metricOptions?.find(mo => mo.value === metric);
  }

  function loadMetrics() {
    setMetricsLoading(true);
    let promise: Promise<AxiosResponse<MetricsResponseDTO>>;
    if (group.custom_group_id) {
      promise = getApi<MetricsResponseDTO>(`${API_URL.CUSTOM_GROUPS}/${group.custom_group_id}/metrics`, aborter.current.signal);
    }
    else {
      promise = postApi<MetricsResponseDTO, ItemGroupMetricRequest>(API_URL.ARCHITECTURE + `/metrics?type=${context.type != AlertType.ping ? "alerting" : "alertingPing"}`, {
        class: group.class,
        hw_type: group.hw_type,
        subsystem: group.subsystem,
        ...getItemGroup(group)
      });
    }
    promise.then(resp => {
      if (!context.metricGroupOptionsByTab[tabKey]) {
        context.metricGroupOptionsByTab[tabKey] = {};
      }
      context.metricGroupOptionsByTab[tabKey][group.key] = resp.data.data.map(UnitHelper.metric2option);
      setContext({ ...context });
    }, (reason) => Log.error('Failed to get metrics!', reason)).finally(() => setMetricsLoading(false));
  }

  function loadProperties() {
    if (context.type !== AlertType.limit) return;
    setPropsLoading(true);
    let promise: Promise<AxiosResponse<PropsResponseDTO>>;
    if (group.custom_group_id) {
      promise = getApi<PropsResponseDTO>(`${API_URL.CUSTOM_GROUPS}/${group.custom_group_id}/properties`, aborter.current.signal);
    }
    else {
      promise = postApi<PropsResponseDTO, ItemGroupConfigurationRequest>(API_URL.CONFIGURATION + `/props?type=alerting`, {
        class: group.class,
        hw_type: group.hw_type,
        subsystem: group.subsystem,
        ...getItemGroup(group)
      }, { signal: aborter.current.signal });
    }
    promise.then(resp => {
      if (!context.propertyGroupOptionsByTab[tabKey]) {
        context.propertyGroupOptionsByTab[tabKey] = {};
      }
      context.propertyGroupOptionsByTab[tabKey][group.key] = resp.data.data.map(UnitHelper.property2option);
      setContext({ ...context });
    }, (reason) => Log.error('Failed to get properties!', reason)).finally(() => setPropsLoading(false));
  }

  function checkForAnomaly(idx: number) {
    const group: AlertGroupTableData = form.getFieldsValue(true);
    const alert = group.alerts[idx];
    const modal = GLOB.app.modal.info({
      className: 'xm-anomaly-check-modal',
      title: 'Anomaly Check',
      content: <XmSpinner />,
    });
    return checkAnomaly({
      className: group.class, hwType: group.hw_type, subsystem: group.subsystem, custom_group_id: group.custom_group_id,
      group: getItemGroup(group),
      detectionMode: alert.detectionMode, sensitivity: alert.sensitivity, metric: alert.metric.metric, repeat: alert.repeat
    }).then(resp => {
      modal.update({ content: <div dangerouslySetInnerHTML={{ __html: resp.data.data }} /> });
    }, reason => modal.update({ content: <pre>{TextUtil.formatJSON(reason)}</pre> }));
  }

  function getMetricOptions() {
    return metricOptions;
  }

  const { readonly } = GLOB.userInfo;

  function hoursRangeCol(field: 'exclude' | 'ignore', title: JSX.Element): ColProps<AlertTableData & XmTableEntry> {
    return {
      key: field, title, width: "8em",
      render: (value, record) => {
        const namePath: ['alerts', number, typeof field] = ['alerts', getIndex(record), field];
        const getRange = (): TimeRangePickerProps['value'] => form.getFieldValue(namePath);
        return <Form.Item name={namePath} rules={[{
          validator: (rule, value: TimeRangePickerProps['value']) =>
            !value || (!value[0] && !value[1]) || (value[0] && value[1]) ? Promise.resolve() : Promise.reject(new Error('Set both hours')),
        }]}>
          <RangePicker placeholder={[null, null]} format={HOURS_FORMAT} components={HOURS_COMPONENTS}
            classNames={{ popup: { root: `xm-alert-range-pop ${HOURS_POPUP_CLASS}` } }} order={false} disabled={readonly}
            allowEmpty
            disabledTime={(date, type) => {
              return {
                disabledHours: () => {
                  const range = getRange();
                  if (!range) return [];
                  if (type === 'start') {
                    if (range[1])
                      return [range[1].hour()];
                  } else if (range[0])
                    return [range[0].hour()];
                  return [];
                }
              };
            }}
            onFocus={event => setTimeout(() => {
              (event.target as HTMLInputElement).readOnly = true;
            })}
            onKeyDown={(event) => {
              // rc-picker reads event.key after this callback, so rewriting it flips the arrow direction.
              const reversed = ARROW_REVERSE[event.key];
              if (reversed) event.key = reversed;
              if (event.key === KeyCode.CODE_DELETE || event.key === KeyCode.CODE_BACK_SPACE) {
                const range = getRange();
                if (range?.[0] || range?.[1]) {
                  form.setFieldValue(namePath, null);
                }
              }
            }}
            onCalendarChange={(values) => {
              if (!values) return;
              if (values[0])
                values[0] = getHoursRangeStart().hour(values[0].hour());
              if (values[1])
                values[1] = getHoursRangeEnd().hour(values[1].hour());
              if (values[0] == null || values[1] == null) // workaround for disable
                form.setFieldValue(namePath, values);
            }}
            onOpenChange={open => {
              if (!open) {
                return;
              }
              setTimeout(() => {
                const popup = document.querySelector<HTMLDivElement>('.xm-alert-range-pop:not(.ant-picker-dropdown-hidden)');
                const panels = popup.querySelector<HTMLDivElement>('.ant-picker-panel');
                if (!panels.onclick) {
                  const okBtn = popup.querySelector<HTMLButtonElement>('.ant-picker-footer .ant-btn');
                  panels.onclick = () => setTimeout(() => {
                    okBtn.click();
                  });
                }
              });
            }}
          />
        </Form.Item>;
      }
    };
  }
  const minPeak = context.type === AlertType.ping ? 1 : 5;

  const cols: ColProps<AlertTableData & XmTableEntry>[] = ([
    {
      key: 'active', dataIndex: 'active', width: '2em', render: (active, record) => !group.disabled && active
        && <div title={record.last_run_time}>{ALERT_WARN_ICON}</div>
    },

    {
      key: "metric", title: "Metric", dataIndex: "metric", width: "8em", render: (metric, record) =>
        <Form.Item name={['alerts', getIndex(record), "metric", 'metric']} data-testid="alert-metric-select" rules={[{ required: true },
        {
          validator: (rule, value: string, callback) => {
            if (!value || getMetricOptions()?.some(o => o.value === value)) return Promise.resolve();
            return Promise.reject(new Error("Metric not found"));
          }
        }]}>
          <XmSelect placeholder="Select metric" style={{ width: '100%' }}
            options={getMetricOptions()}
            loading={metricsLoading}
            onSelect={(value, option) => {
              const idx = getIndex(record);

              const minRepeat: number = context.type === AlertType.anomaly ? AlertTableData.MIN_REPEAT : option.base?.minInterval || AlertTableData.MIN_REPEAT;
              const currentRepeat = form.getFieldValue(['alerts', idx, 'repeat']);
              if (currentRepeat != null && Number(currentRepeat) < minRepeat)
                form.setFieldValue(['alerts', idx, 'repeat'], minRepeat);

              form.setFieldValue(['alerts', idx, 'metric'], option.base);
              mergeGroup(props.tabIndex, form.getFieldsValue(true));
            }}
          />
        </Form.Item>
    },

    context.type === AlertType.ping && {
      key: 'status', dataIndex: 'status', width: "8em",
      title: 'Status',
      render: (mode, record) =>
        <Form.Item name={['alerts', getIndex(record), "status"]} data-testid="alert-status-select" rules={[{ required: true }]}>
          <XmSelect options={ALERT_STATUS_OPTIONS} style={{ width: '100%' }} />
        </Form.Item>
    },

    (context.type === AlertType.limit) && {
      key: 'triggerOn',
      title: <abbr title='Alert for a higher ("≥") or ("≤") lower value than the specified threshold'>&lt;&gt;</abbr>,
      dataIndex: "triggerOn", render: (direction, record) =>
        <Form.Item name={['alerts', getIndex(record), "triggerOn"]}>
          <XmSelect placeholder="Select trigger on direction" suffix={null}
            options={TRIGGER_ON_OPTIONS} />
        </Form.Item>
    },
    (context.type === AlertType.limit || context.type === AlertType.prediction) && {
      key: "limit", title: <abbr title='Threshold limit value'>Threshold</abbr>, dataIndex: "limit", width: "6em",
      render: (limit, record) =>
        <Form.Item name={['alerts', getIndex(record), "limit"]} data-testid="alert-threshold-input"
          rules={[{ required: true, min: 0, type: 'number' }]}>
          <InputNumber disabled={readonly} title={UnitHelper.getMetricShortcut(record.metric)}
            min={0} style={{ width: '100%' }} />
        </Form.Item>
    },

    context.type === AlertType.prediction && {
      key: 'daysToThreshold',
      dataIndex: "daysToThreshold",
      width: "6em",
      title: <abbr title='Trigger alert if threshold limit value will be reached within the specified number of days'>Days to Threshold</abbr>,
      render: (daysToThreshold, record) =>
        <Form.Item name={['alerts', getIndex(record), "daysToThreshold"]} data-testid="alert-days-to-threshold-input" rules={[{ required: true, min: 1, type: 'number' }]}>
          <InputNumber disabled={readonly} title="Days" min={1} style={{ width: '100%' }} />
        </Form.Item>
    },

    context.type === AlertType.prediction && {
      key: 'predictiveModel',
      dataIndex: "predictiveModel",
      width: "8em",
      title: <abbr title='Predictive model'>Model</abbr>,
      render: (predictiveModel, record) =>
        <Form.Item name={['alerts', getIndex(record), "predictiveModel"]} data-testid="alert-predictive-model-select" rules={[{ required: true }]}>
          <XmSelect options={ALERT_PREDICTIVE_MODEL_OPTIONS} style={{ width: '100%' }} />
        </Form.Item>
    },

    context.type === AlertType.prediction && {
      key: 'runAt',
      dataIndex: "runAt",
      width: "8em",
      title: <abbr title='Hour to recompute a prediction'>Hour to run</abbr>,
      render: (predictiveModel, record) =>
        <Form.Item name={['alerts', getIndex(record), "runAtTime"]} data-testid="alert-run-at-input" rules={[{ required: true }]}>
          <HourPicker />
        </Form.Item>
    },

    context.type !== AlertType.anomaly && context.type !== AlertType.prediction && {
      key: "peak", dataIndex: "peak", width: "6em",
      title: <abbr title={`How long the threshold must be exceeded to trigger the alert (in minutes, ${minPeak}-120).
If not specified, the default value is used (see Options).`}>Duration</abbr>,
      render: (peak, record) =>
        <Form.Item name={['alerts', getIndex(record), 'peak']} rules={[{ min: minPeak, max: 120, type: 'number' }]}>
          <InputNumber disabled={readonly} title="minutes" min={minPeak} max={120} style={{ width: '100%' }} />
        </Form.Item>
    },

    context.type === AlertType.anomaly && {
      key: 'mode', dataIndex: 'detectionMode', width: "8em",
      title: <abbr title='Mode'>Mode</abbr>,
      render: (mode, record) =>
        <Form.Item name={['alerts', getIndex(record), "detectionMode"]} data-testid="alert-mode-select" rules={[{ required: true }]}>
          <XmSelect options={ALERT_MODE_OPTIONS} style={{ width: '100%' }} />
        </Form.Item>
    },
    context.type === AlertType.anomaly && {
      key: 'sensitivity', dataIndex: 'sensitivity', width: "6em",
      title: <abbr title='Sensitivity'>Sensitivity</abbr>,
      render: (sensitivity, record) =>
        <Form.Item name={['alerts', getIndex(record), 'sensitivity']} data-testid="alert-sensitivity-input" rules={[{ min: 0, max: 100, type: 'number', required: true }]}>
          <InputNumber disabled={readonly} min={0} max={100} style={{ width: '100%' }} />
        </Form.Item>
    },

    context.type !== AlertType.prediction && {
      key: "repeat",
      title: <abbr title={`Minimum time in minutes between 2 alerts for the same rule [5-∞]. ${context.type === AlertType.anomaly ? '' : '\nWhen not specified in alert, default value from options is used.'}`}>
        {context.type === AlertType.anomaly ? 'Interval' : 'Repeat'}
      </abbr>,
      dataIndex: "repeat",
      width: "6em",
      render: (repeat, record) => {
        const min = context.type === AlertType.anomaly ? AlertTableData.MIN_REPEAT
          : (record.metric?.minInterval || getMetricOption(record.metric?.metric)?.base.minInterval || AlertTableData.MIN_REPEAT);
        return <Form.Item name={['alerts', getIndex(record), 'repeat']} rules={[{ min, type: 'number', required: context.type === AlertType.anomaly }]}>
          <InputNumber disabled={readonly} title="minutes" min={min}
            style={{ width: '100%' }} />
        </Form.Item>;
      }
    },

    context.type !== AlertType.prediction &&
    hoursRangeCol('exclude', <abbr title="During this time window, threshold evaluation is suspended. Metric values are ignored and do not contribute to alert triggering or duration calculation.">Exclude hours</abbr>),

    context.type !== AlertType.prediction &&
    hoursRangeCol('ignore', <abbr title="Thresholds continue to be evaluated during this period, but alert notifications are temporarily suppressed.">Quiet hours  </abbr>),

    {
      key: "level", title: "Severity", dataIndex: "level", width: "7em",
      filters: Object.entries(ALERT_LEVEL).map(value => ({ text: value[0], value: value[1] })),
      onFilter: (value: AlertLevel, record) => record.level === value,
      filterDropdownProps: { onOpenChange: open => open && mergeGroup(props.tabIndex, form.getFieldsValue(true)) },
      render: (value, record) =>
        <Form.Item name={['alerts', getIndex(record), "level"]} rules={[{ required: true }]}>
          <XmSelect options={ALERT_LEVEL_OPTIONS} style={{ width: '100%' }} />
        </Form.Item>
    },

    context.type === AlertType.anomaly && {
      key: 'check', title: 'Check',
      render: (value, record) => <XmButton title="Check for anomalies" type="text"
        onClick={e => checkForAnomaly(getIndex(record))} disabled={!record.metric || !record.detectionMode || record.sensitivity == null}>
        <PlayCircleOutlined />
      </XmButton>
    },

    context.type === AlertType.limit && {
      key: "properties", title: "Properties", dataIndex: "property_keys", width: "30em", render: (props, record) => <Form.Item
        name={['alerts', getIndex(record), "property_keys"]}>
        <XmSelectProperties propertyOptions={propertyOptions} maxTagCount="responsive" loading={propsLoading} />
      </Form.Item>
    },

    {
      key: "email", title: "Targets", dataIndex: "targets", width: "30em", render: (mailGroups, record) => {
        const opts = IntegrationTarget.toOptionGroups(globCtx.emailOptions, record.mail_groups, globCtx.integrationOptions, record.integrations, globCtx.zabbixOptions);
        // Fixed wrapper width: the Grid table is auto-layout (column width is
        // ignored), so a 100%-wide select would grow with its tags and the
        // matched dropdown would grow with it.
        return <div style={{ width: '30em' }}>
          <Form.Item name={['alerts', getIndex(record), "targets"]} data-testid="alert-targets-select">
            <XmSelect mode="multiple" options={opts} maxTagCount="responsive" allowClear
              style={{ width: '100%' }} showSearch={{ optionFilterProp: 'textLabel' }} placeholder="Select targets"
              popupMatchSelectWidth={true}
            />
          </Form.Item>
        </div>;
      }
    },

    {
      key: "actions", dataIndex: "alerting_id", render: (alertId, record) => <div style={{ textAlign: 'end' }}>

        <AlertItemTimelineButton record={record} showGraph={context.type === AlertType.limit || context.type === AlertType.anomaly} />

        <Popconfirm title={<span>
          Delete alert<strong>{record.metric ? ` ${record.metric.label}` : ''}</strong>?
          <br /><span style={{ fontSize: '0.9em' }}>Note that you need to press &apos;Save alert&apos; button to persist changes.</span>
        </span>}
          placement="left" disabled={readonly || (group.alerts.length < 2)}
          onCancel={e => {
            e.preventDefault();
            e.stopPropagation();
          }} onConfirm={e => {
            e.preventDefault();
            e.stopPropagation();
            const formGroup: AlertGroupTableData = { ...form.getFieldsValue(true), touched: true };
            formGroup.alerts = [...formGroup.alerts];
            formGroup.alerts.splice(getIndex(record), 1);
            setGroup(props.tabIndex, formGroup);
            form.setFieldsValue(formGroup);
          }}>
          <XmButton className={readonly || (group.alerts.length < 2) ? '' : 'hover-danger'} type='text' icon={<DeleteOutlined />}
            disabled={(group.alerts.length < 2)}
            title='Delete alert'
            onClick={e => {
              e.stopPropagation();
              e.preventDefault();
            }} />
        </Popconfirm>
      </div>
    }
  ] as ColProps<AlertTableData & XmTableEntry>[]).filter(c => c);

  function getIndex(record: AlertTableData) {
    return group.alerts.indexOf(record);
  }

  return <div className="xm-alerting-nested">
    <tscope.XmTable
      className="xm-table-fit"
      renderProps={{ noClipboard: true, noTooltip: true }}
      bordered={false}
      dataSource={[...group.alerts]}
      columns={cols}
    />
    {context.type !== AlertType.ping && <div className="xm-first-col-offset">
      <AddAlertButton mergeGroup={(group) => mergeGroup(props.tabIndex, group)} record={group} />
    </div>}
  </div>;
};

/**
 * Alert form fields not depended by other to avoid unnecessary re-renders.
 */
const FORM_ONLY_ALERT_FIELDS = new Set<string>([
  'peak', 'limit', 'daysToThreshold', 'predictiveModel', 'runAt', 'runAtTime',
  'repeat', 'exclude', 'status', 'triggerOn', 'targets', 'property_keys',
]);

function nestedGroupSignature(g: AlertGroupTableData): string {
  return JSON.stringify({
    key: g.key, disabled: g.disabled, class: g.class, hw_type: g.hw_type,
    subsystem: g.subsystem, custom_group_id: g.custom_group_id, rule: g.rule,
    alerts: g.alerts?.map(a => {
      const kept: Record<string, unknown> = {};
      for (const k in a) if (!FORM_ONLY_ALERT_FIELDS.has(k)) kept[k] = a[k];
      return kept;
    }),
  });
}

/**
 * Re-render only when a render-relevant field changes; pure form-input edits are skipped.
 */
export const AlertTableNested = memo(AlertTableNestedInner, (prev, next) =>
  prev.tabIndex === next.tabIndex && nestedGroupSignature(prev.group) === nestedGroupSignature(next.group)
);

const AddAlertButton: FC<{ record: AlertGroupTableData & XmTableEntry, mergeGroup: (group: AlertGroupTableData) => void; }> = ({ record, ...props }) => {
  const form = Form.useFormInstance<AlertGroupTableData>();
  const [context] = useContext(AlertingContext);

  const { readonly } = GLOB.userInfo;

  return <XmButton type='text' className={!readonly && 'hover-info'} icon={<PlusOutlined />} title="Add alert to this group" onClick={e => {
    e.preventDefault();
    e.stopPropagation();

    const alert = createAlert(context.type, record);

    const data: AlertGroupTableData = form.getFieldsValue(true);
    const group: AlertGroupTableData = { ...data, touched: true };
    group.alerts = [...group.alerts, alert];
    props.mergeGroup(group);
    form.setFieldsValue(group);
  }} >Add alert</XmButton>;
};

export function createAlert(type: AlertType, group: AlertGroupTableData) {
  const alert = new AlertTableData();
  alert.key = uuidv4();
  alert.alerting_group_id = group.alerting_group_id;
  alert.level = ALERT_LEVEL.undefined;
  if (type === AlertType.anomaly) {
    alert.repeat = 60;
  }
  if (type === AlertType.prediction) {
    alert.runAtTime = getHoursRangeStart();
  }
  return alert;
}