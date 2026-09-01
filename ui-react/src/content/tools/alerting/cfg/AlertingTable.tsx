import { DeleteOutlined, EditOutlined, EyeOutlined } from '@ant-design/icons';
import { ALERT_CONST } from '@const/alerting.constants';
import { AlertGroupFullAlert, CreateAlertGroupDTO } from '@dto/alerting.dto';
import { ItemGroupPreview } from '@dto/architecture.dto';
import { ItemGroupExcludeWithLabels, ItemGroupParents } from '@dto/customGroup.dto';
import { UnitUtil } from '@dto/util/UnitUtil';
import { BodyRowProps } from '@rc-component/table/es/Body/BodyRow';
import { Button, ButtonProps, Form, FormInstance, Popconfirm, Switch } from 'antd';
import { FormProviderProps } from 'antd/es/form/context';
import dayjs from "dayjs";
import { FC, Key, PropsWithChildren, ReactElement, useContext, useEffect, useState } from 'react';
import { FaCheck } from 'react-icons/fa';
import { XmButton } from 'src/component/button/XmButton';
import { ColProps, IGridEntry } from "src/component/grid/gridTypes";
import XmSaveButton from 'src/component/saveButton/XmSaveButton';
import { RuleGroup } from 'src/component/selectItems/XmRuleList';
import cgPreviewHandler, { makePreviewApiData } from 'src/component/selectItems/comp/preview/CgPreviewHandler';
import { usePreviewModal } from 'src/component/selectItems/comp/preview/Preview';
import { groups2Rules } from "src/content/configuration/cg/cgTypes";
import { GLOB } from 'src/util/Glob';
import { TextUtil } from 'src/util/TextUtil';
import { UnitHelper } from 'src/util/UnitHelper';
import { GridScope } from '../../../../component/grid/Grid';
import { usePrompt } from '../../../../hook/usePrompt';
import { Log } from '../../../../service/log.service';
import { AlertingGlobalContext } from '../Alerting';
import { AlertTableData, AlertTriggerOn, IntegrationTarget } from '../AlertingTypes';
import { deleteAlertGroups } from '../alertingService';
import { AlertingCfgBaseProps, AlertingContext } from './AlertingCfgBase';
import { ALERT_WARN_ICON, AlertTableNested, getItemGroup } from './AlertingTableNested';

const noWarnIcon = <FaCheck className='text-success' />;

export function getHoursRangeStart() {
  return dayjs('2020-02-02');
}
export function getHoursRangeEnd() {
  return dayjs('2020-02-20');
}

function isAlert(record: AlertGroupTableData | AlertTableData): record is AlertTableData {
  return "level" in record;
}

interface AlertingTableProps {
  tabIndex: number;
  edit(alertGroup: AlertGroupTableData, form: FormInstance<AlertGroupTableData>): void;
  buildGroupsData(alertGroups: AlertGroupFullAlert[]): AlertGroupTableData[];
  putAlertGroup: AlertingCfgBaseProps['putAlertGroup'];
}

export class AlertGroupTableData extends AlertGroupFullAlert {
  key: string;
  alerts: AlertTableData[];
  sourceLabel: string;
  deviceTypeLabel: string;
  rule: RuleGroup;
  enabled: boolean;
  touched: boolean;
  isUserGroup: boolean;

  static getParents(parents: ItemGroupParents) {
    return parents?.items || parents?.regex || parents?.tags ? parents : null;
  }

  static getExclude(exclude: ItemGroupExcludeWithLabels) {
    return exclude?.items || exclude?.regex || exclude?.tags ? exclude : null;
  }
}

export const AlertingTable: FC<AlertingTableProps> = (props: AlertingTableProps) => {
  const { tabIndex } = props;

  const [context, setContext] = useContext(AlertingContext);

  const { alertTabs, setGroup, removeGroup } = context.useStore();
  const tab = alertTabs[tabIndex];

  const alertGroupTableData = tab.alertGroups;
  const rowKeyToExpand = tab.expandRowKey;
  const [gs] = useState(() => new GridScope<AlertGroupTableData>('plain'));
  const [expandedRowKeys, setExpandedRowKeys] = useState<Key[]>(() => rowKeyToExpand ? [rowKeyToExpand] : []);
  const [submitting, setSubmitting] = useState<boolean[]>([]);
  const [globCtx] = useContext(AlertingGlobalContext);
  const [showModal, modalContextHolder] = usePreviewModal();

  useEffect(() => {
    if (!rowKeyToExpand || expandedRowKeys.includes(rowKeyToExpand)) return;
    setExpandedRowKeys([...expandedRowKeys, rowKeyToExpand]);
  }, [rowKeyToExpand]);

  if (!globCtx.classesAll?.length) return;

  function onExpand(expanded: boolean, record: AlertGroupTableData & IGridEntry) {
    if (expanded) {
      expandedRowKeys.push(record.key);
    }
    else {
      expandedRowKeys.splice(expandedRowKeys.indexOf(record.key), 1);
    }
  }

  function setLoading(index: number, value: boolean) {
    setSubmitting(prev => {
      const result = new Array<boolean>(alertGroupTableData.length);
      for (let i = 0; i < result.length; i++) {
        result[i] = i === index ? value : prev[i];
      }
      return result;
    });
  }

  function saveAlertGroup(form: FormInstance<AlertGroupTableData>) {
    const record: AlertGroupTableData = form.getFieldsValue(true);
    const dto = convertAlertGroupToDTO(record);
    const index = alertGroupTableData.findIndex(ag => ag.key === record.key);
    setLoading(index, true);
    if (record.alerting_group_id) {
      return props.putAlertGroup(dto).then(response => {
        const savedGroup = props.buildGroupsData(response.data.data)[0];
        setGroup(tabIndex, savedGroup);
        setTimeout(() => {
          form.resetFields();
        });
        Log.info('Alert group updated');
      }).finally(() => setLoading(index, false));
    } else {
      return context.postAlertGroups(dto).then(response => {
        const savedGroup = props.buildGroupsData(response.data.data)[0];
        savedGroup.key = record.key;
        setContext({ ...context });
        setGroup(tabIndex, savedGroup);
        setTimeout(() => {
          form.resetFields();
        });
        Log.info('Alert group saved');
      }).finally(() => setLoading(index, false));
    }
  }

  function convertAlertGroupToDTO(ag: AlertGroupTableData) {
    return ({
      ...ag, class: ag.class === ALERT_CONST.CUSTOM_GROUP_ID ? null : ag.class,
      rule: undefined,
      disabled: !ag.enabled,
      enabled: undefined,
      group_id: ag.isUserGroup ? ag.group?.group_id : null,
      ...getItemGroup(ag),
      alerts: ag.alerts.map(a => {
        const metric = a.metric.metric ? UnitHelper.metric2option(a.metric)
          : context.metricGroupOptionsByTab[tab.key][ag.key].find(mo => mo.value === (a.metric as unknown));
        return {
          ...a, exclude_start: a.exclude ? a.exclude[0].hour() : null, exclude_end: a.exclude ? a.exclude[1].hour() : null,
          ignore_start: a.ignore ? a.ignore[0].hour() : null, ignore_end: a.ignore ? a.ignore[1].hour() : null,
          runAt: a.runAtTime?.hour?.() ?? 0, runAtTime: undefined,
          integrations: IntegrationTarget.toIntegrations(a.targets, globCtx.integrationOptions, globCtx.zabbixOptions),
          mail_groups: IntegrationTarget.getEmails(a.targets, globCtx.emailOptions, a.mail_groups).map(id => ({ mail_group_id: id })),
          exclude: undefined, ignore: undefined, targets: undefined,
          limit: UnitUtil.convertSI(a.limit, metric.prefix, metric.unit, true), metric: metric.value as string,
          limitGreaterThan: a.triggerOn === AlertTriggerOn.greater, triggerOn: undefined
        };
      }), items: undefined, metricOptions: undefined, metrics: undefined
    }) as CreateAlertGroupDTO;
  }

  const handlePreview = ({ rule, custom_group_id, class: cls, hw_type, subsystem }: AlertGroupTableData): React.MouseEventHandler<HTMLElement> => e => {
    e.preventDefault();
    e.stopPropagation();

    if (custom_group_id) { // preview for CG Alert
      const { class: cls, hw_type, subsystem, groups } = globCtx.customGroupsAll.find(cg => cg.custom_group_id == custom_group_id);
      cgPreviewHandler(cls, hw_type, subsystem, showModal)(groups.map(groups2Rules))();
      return;
    }

    const igps: ItemGroupPreview[] = [];
    igps.push(makePreviewApiData({
      cls,
      hwType: hw_type,
      subsystem,
      parents: rule.parents,
      regex: rule.regex,
      tags: rule.tags,
      exclude: rule.exclude,
      items: rule.items
    }, false));

    showModal({
      hw_type,
      subsystem,
      data: igps,
    });
  };

  function getGroupLastRun(record: AlertGroupTableData) {
    const activeAlerts = record.alerts.filter(a => a.active);
    if (activeAlerts.length > 0) {
      return activeAlerts.reduce((prev, current) => prev < current.triggered ? current.triggered : prev, 0);
    }
    return 0;
  }

  const { readonly } = GLOB.userInfo;

  const grayoutCell: ColProps<AlertGroupTableData>['onCell'] = record => ({ className: (record.enabled ? '' : 'text-gray ') });

  const cols: ColProps<AlertGroupTableData & IGridEntry>[] = [
    {
      key: "name", title: "Name", dataIndex: "label", minWidth: "30em",
      sorter: (l, r) => l.label && r.label ? (GLOB.naturalSort(l.label, r.label)) : 0,
      filter: { field: ['label'] },
      onCell: grayoutCell,
      render: (value, record) => <span title={(record.custom_group_id ? 'Matching CG: ' + record.sourceLabel : value)}>{value}</span>,
    },
    {
      key: 'deviceType', title: 'Device Type', dataIndex: 'deviceTypeLabel',
      sorter: (l, r) => l.deviceTypeLabel.localeCompare(r.deviceTypeLabel),
      filter: { field: ['deviceTypeLabel'] },
      //filters: alertGroupTableData.map(g => g.deviceTypeLabel).filter(GLOB.uniqueArrayFilter).sort().map(label => ({ text: label, value: label })),
      //onFilter: (key, record) => key === record.deviceTypeLabel
      onCell: grayoutCell,
      minWidth: "5em"
    },
    {
      key: "active", title: "State", dataIndex: "active", width: "13em", plainRender: true,
      sorter: (a, b) => getGroupLastRun(a) - getGroupLastRun(b),
      filters: [
        {
          text: <span title='Alert run within last repeat period'>{ALERT_WARN_ICON} Triggered</span>,
          value: true
        },
        {
          text: <span title="Alert wasn't run within last repeat period">{noWarnIcon} Not triggered</span>,
          value: false
        }
      ],
      onFilter: (value: boolean, record) => isAlert(record) ? record.active === value : record.alerts.some(a => a.active === value),
      render: (value, record) => {
        if (record.disabled) return;
        const activeAlerts = record.alerts.filter(a => a.active);
        if (activeAlerts.length > 0) {
          const title = activeAlerts.length + ' active alerts';
          const text = activeAlerts.reduce((prev, current) => prev < current.last_run_time ? current.last_run_time : prev, '');
          return <div className='xm-alerting-active' title={title}>{ALERT_WARN_ICON}<span>{text}</span></div>;
        }
        else {
          return <div className='xm-alerting-check' title='Alerts not triggered within last repeat interval'>{noWarnIcon}</div>;
        }
      }
    },
    {
      key: 'group', title: 'Group Shared', dataIndex: ['group', 'name'], width: '6em', render: (value, record) => TextUtil.trimEnd(value, 16)
    },
    {
      key: "enabled", title: "Enabled", dataIndex: 'disabled', width: '2em', minWidth: '2em', className: 'text-center',
      render: (value, record, index) => <Form.Item name="enabled" valuePropName='checked'>
        <Switch size='small' disabled={readonly}
          onChange={(checked, event) => {
            event.preventDefault();
            event.stopPropagation();
          }} />
      </Form.Item>
    },
    {
      key: "actions", dataIndex: "alerting_id", width: '5em', render: (alertId, record, index) => <div style={{ textAlign: 'end' }}>

        <EditAlertGroupButton edit={(alertGroup, form) => props.edit(alertGroup, form)} record={record} />

        <Button className='hover-info' title="Preview items"
          type='text'
          icon={<EyeOutlined />}
          onClick={handlePreview(record)}
        />

        <SaveAlertGroupButton record={record} btn={{ loading: submitting[index] }} />

        <Popconfirm disabled={readonly} title={<span>
          Delete alert group definition <strong>{record.label}</strong> with all alerts?
          <br /><span style={{ fontSize: '0.9em' }}>Note: This action will persist immediately.</span>
        </span>}
          placement="left"
          onCancel={e => {
            e.preventDefault();
            e.stopPropagation();
          }} onConfirm={e => {
            e.preventDefault();
            e.stopPropagation();
            if (record.alerting_group_id) {
              setLoading(index, true);
              void deleteAlertGroups([record.alerting_group_id]).then(resp => {
                removeGroup(tabIndex, index);
              }).finally(() => setLoading(index, false));
            } else {
              removeGroup(tabIndex, index);
            }
            setExpandedRowKeys(expandedRowKeys.filter(k => k !== record.key));

          }}>
          <XmButton className={!readonly && 'hover-danger'} type='text' icon={<DeleteOutlined />}
            title='Delete alert group' disabled={submitting[index]}
            onClick={e => {
              e.stopPropagation();
              e.preventDefault();
            }} />
        </Popconfirm>
      </div>
    }
  ];

  const onFormFinish: FormProviderProps['onFormFinish'] = (name, info) => {
    const form = info.forms[name];
    void saveAlertGroup(form as FormInstance<AlertGroupTableData>);
  };

  const onFormChange: FormProviderProps['onFormChange'] = (name, info) => {
    setGroup(tabIndex, info.forms[name].getFieldsValue(true));
  };

  return <>
    <Form.Provider onFormFinish={onFormFinish} onFormChange={onFormChange}>
      <gs.Grid className='xm-alerting-table xm-form-no-message'
        dataSource={alertGroupTableData}
        renderProps={{ noClipboard: true }}
        expandable={{
          expandRowByClick: true, expandedRowKeys: expandedRowKeys, onExpand: onExpand,
          expandedRowRender: (record, index, indent, expanded) => <AlertTableNested
            group={record}
            tabIndex={tabIndex}
          />
        }}
        columns={cols}
        // scroll={{ x: 'max-content' }}
        components={{
          body: {
            wrapper: BodyWrapper
          }
        }}
      >
      </gs.Grid>
    </Form.Provider>
    {modalContextHolder}
  </>;
};

type BodyEl = ReactElement<BodyRowProps<AlertGroupTableData>>;

const BodyWrapper: FC<PropsWithChildren> = props => {

  const result = { ...props };
  if (props.children && Array.isArray(props.children) && props.children.length > 1 && Array.isArray(props.children[1])) {
    result.children = [...props.children];
    result.children[1] = (props.children[1] as BodyEl[]).map(c => {
      return (
        <FormRow key={c.key}>
          {c}
        </FormRow>
      );
    });
  }

  return <tbody {...result} />;
};

const FormRow: FC<PropsWithChildren> = (props) => {
  const child = props.children as BodyEl;
  const [form] = Form.useForm<AlertGroupTableData>();
  const group = child?.props?.record;
  usePrompt({ message: 'You have unsaved Alert!' }, form.isFieldsTouched() || group?.touched || !group?.alerting_group_id);

  return <Form
    form={form}
    name={child.key}
    component={false}
    initialValues={child.props.record}
    onFinishFailed={errorInfo => Log.error('Form invalid!', errorInfo)}>
    {props.children}
  </Form>;
};

const SaveAlertGroupButton: FC<{ record: AlertGroupTableData, btn?: ButtonProps; }> = props => {
  const { readonly } = GLOB.userInfo;
  const form = Form.useFormInstance<AlertGroupTableData>();

  const onSave: React.MouseEventHandler<HTMLElement> = e => {
    e.preventDefault();
    e.stopPropagation();
    form.submit();
  };

  return <XmSaveButton
    {...props.btn}
    type='text'
    isTouched={form.isFieldsTouched() || props.record.touched || !props.record.alerting_group_id}
    className={readonly ? '' : 'hover-info'}
    title="Save alert group"
    onClick={onSave}
  />;
};

const EditAlertGroupButton: FC<{ record: AlertGroupTableData, edit: AlertingTableProps['edit']; }> = props => {
  const form = Form.useFormInstance<AlertGroupTableData>();

  const { readonly } = GLOB.userInfo;

  return <XmButton type="text" className={!readonly && 'hover-info'} icon={<EditOutlined />} title="Edit alert name/items" onClick={e => {
    e.preventDefault();
    e.stopPropagation();
    props.edit(props.record, form);
  }} />;
};
