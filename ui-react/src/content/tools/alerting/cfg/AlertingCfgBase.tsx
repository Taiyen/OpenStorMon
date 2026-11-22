import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import { ALERT_CONST, ALERTING_DATA_DELAY_S } from '@const/alerting.constants';
import { ClassKey } from '@const/class.constants';
import { AlertGroupFullAlert, CreateAlertGroupBaseDTO, FullAlertsResponseDTO, GetFullAlert, SaveFullAlert } from '@dto/alerting.dto';
import { Class, IHwTypeBase, IMetric, Item, Property, Subsystem } from '@dto/architecture.dto';
import { CustomGroup } from '@dto/customGroup.dto';
import { HtmlTextBox } from '@dto/pageResponse.dto';
import { DateUtil } from '@dto/util/DateUtil';
import { UnitUtil } from '@dto/util/UnitUtil';
import { uniqueArrayFilterFce } from '@dto/util/util';
import { Button, Card, Checkbox, Col, Form, FormListFieldData, FormListOperation, Input, Row, Space } from 'antd';
import { FormInstance } from 'antd/es/form';
import { NamePath } from "antd/es/form/interface";
import { DefaultOptionType, SelectProps } from 'antd/es/select';
import { AxiosRequestConfig, AxiosResponse } from 'axios';
import * as _ from 'lodash-es';
import { createContext, FC, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { BsExclamationTriangle } from 'react-icons/bs';
import { XmButton } from 'src/component/button/XmButton';
import { XmHelp } from 'src/component/help/XmHelp';
import { XmModal } from "src/component/modal/XmModal";
import { XmHwTypeSelect } from 'src/component/select/XmHwTypeSelect';
import { XmSelect } from 'src/component/select/XmSelect';
import XmRule, { defaultRule } from 'src/component/selectItems/XmRule';
import { XmSpinner } from 'src/component/spinner/XmSpinner';
import XmTabsSticky from 'src/component/stickyTab/XmTabsSticky';
import { createAlert } from "src/content/tools/alerting/cfg/AlertingTableNested";
import { AlertStoreHook, AlertTab } from 'src/content/tools/alerting/cfg/alertStore';
import { isClassSTOR, isLegacyLanSelection } from "src/data/Class";
import { useHashTab } from 'src/routing/tabHash';
import { Log } from 'src/service/log.service';
import { ColorUtil } from 'src/util/ColorUtil';
import { UnitOption } from 'src/util/UnitHelper';
import { nameof } from 'ts-simple-nameof';
import { v4 as uuidv4 } from 'uuid';
import { useStoreWithEqualityFn } from 'zustand/traditional';
import XmPreviewRuleForm from '../../../../component/previewRuleForm/XmPreviewRuleForm';
import { BasicFormProps } from '../../../../data/props';
import { GLOB } from '../../../../util/Glob';
import { AlertingGlobalContext, CtxType } from '../Alerting';
import { anomalyEnabled, getAclHWtypes, getAllSubsystems, getClasses } from '../alertingService';
import { AlertTableData, AlertTriggerOn, AlertType, IntegrationTarget } from '../AlertingTypes';
import './alertCfg.less';
import { AlertGroupTableData, AlertingTable, getHoursRangeEnd, getHoursRangeStart } from './AlertingTable';
import { CustomIps } from './CustomIps';

function path(selector: (props: AlertGroupTableData) => unknown) {
  return nameof(selector).split('.') as NamePath<AlertGroupTableData>;
}

function subsys2Option(sub: Subsystem) {
  return { key: sub.subsystem, label: sub.label, value: sub.subsystem, };
}

function alertToTableItem(alert: GetFullAlert, defaultRepeat: number): AlertTableData {
  const last_run_time = alert.triggered + ALERTING_DATA_DELAY_S;
  let human_last_run = "Not triggered";
  if (last_run_time != null) {
    human_last_run = DateUtil.convertUnixToHuman(last_run_time);
  }
  const timestamp = Date.now() / 1000;
  let active = false;
  if (timestamp - last_run_time < ((alert.repeat || defaultRepeat) * 60)) {
    active = true;
  }
  return {
    ...alert, key: alert.alerting_id || alert['key'], active: active, last_run_time: human_last_run,
    targets: IntegrationTarget.toTargets(alert.integrations).concat(alert.mail_groups.toSorted((a, b) => a.label.length - b.label.length).map(mg => mg.mail_group_id)),
    exclude: alert.exclude_end == null ? null : [getHoursRangeStart().hour(alert.exclude_start), getHoursRangeEnd().hour(alert.exclude_end)],
    ignore: alert.ignore_end == null ? null : [getHoursRangeStart().hour(alert.ignore_start), getHoursRangeEnd().hour(alert.ignore_end)],
    runAtTime: getHoursRangeStart().hour(alert.runAt),
    limit: alert.limit != null && alert.metric ? UnitUtil.convertSImetric(alert.limit, alert.metric) : null,
    triggerOn: alert.limitGreaterThan == null || alert.limitGreaterThan ? AlertTriggerOn.greater : AlertTriggerOn.lower
  };
}

function isAlertGroupInTree(tree: AlertTab, alertGroup: AlertGroupTableData) {
  return tree.class === alertGroup.class;
}

function getTabKey(agd: Pick<AlertGroupTableData, 'class' | 'custom_group_id'>) {
  return 'at-' + (agd?.custom_group_id ? CG_CLASS.class : agd?.class);
}

function isCgClass(cls: string) {
  return cls === ALERT_CONST.CUSTOM_GROUP_ID;
}

function isCIP(alert: AlertGroupTableData) {
  return alert.class === CIP_HW_TYPE.class;
}

/** Class whose alert group is bound to a HW type; LAN only outside ping. */
export function hasAlertHwType(cls: string, type?: AlertType) {
  return !isClassSTOR(cls) || cls === ClassKey.LAN && type !== AlertType.ping;
}

// export const CUSTOM_HW_TYPE: IHwTypeBase = { class: ALERT_CONST.CUSTOM_GROUP_ID, hw_type: ALERT_CONST.CUSTOM_GROUP_ID, label: ALERT_CONST.CUSTOM_GROUP_LABEL };
export const CG_CLASS: Class = { class: ALERT_CONST.CUSTOM_GROUP_ID, label: ALERT_CONST.CUSTOM_GROUP_LABEL };
export const CIP_HW_TYPE: IHwTypeBase = { class: ALERT_CONST.CIP_CLASS, label: ALERT_CONST.CIP_LABEL, hw_type: ALERT_CONST.CIP_HW_TYPE };

/** Sort rank for a class tab: custom groups first, then top-menu order, unknown classes last. */
function getClassSortRank(cls: string | undefined): number {
  if (cls === CG_CLASS.class) return -1;
  const index = GLOB.menuService.allClasses.findIndex(mi => mi.class === cls);
  return index === -1 ? Number.MAX_SAFE_INTEGER : index;
}

type MetricGroupOptionsByTab = Record<string, Record<string, UnitOption<IMetric>[]>>;
interface AlertingState {
  metricGroupOptionsByTab: MetricGroupOptionsByTab;
  propertyGroupOptionsByTab: Record<string, Record<string, UnitOption<Property>[]>>;
  postAlertGroups: (dto: CreateAlertGroupBaseDTO<SaveFullAlert>) => Promise<AxiosResponse<FullAlertsResponseDTO, CreateAlertGroupBaseDTO<SaveFullAlert>[]>>;
  /**
   * Needs to be called as hook for react-compiler detection, i.e. useStore() alias or Context.useStore() PascalCase
   */
  useStore: AlertStoreHook;
  type: AlertType;
}
type AlertingStateContext = [AlertingState, (context: AlertingState) => void];
export const AlertingContext = createContext<AlertingStateContext>([{
  metricGroupOptionsByTab: {}, propertyGroupOptionsByTab: {}, postAlertGroups: () => undefined, useStore: (() => undefined) as unknown as AlertStoreHook, type: null
}, () => undefined]);

const initialAlert = {
  alerting_group_id: null, alerts: [], key: null, label: null, items: []
} as AlertGroupTableData;

export interface AlertingCfgBaseProps {
  type: AlertType;
  useStore: AlertStoreHook;
  getAlertGroups: () => Promise<AxiosResponse<FullAlertsResponseDTO>>;
  postAlertGroups: (dto: CreateAlertGroupBaseDTO<SaveFullAlert>) => Promise<AxiosResponse<FullAlertsResponseDTO, CreateAlertGroupBaseDTO<SaveFullAlert>[]>>;
  putAlertGroup: (dto: CreateAlertGroupBaseDTO<SaveFullAlert>) => Promise<AxiosResponse<FullAlertsResponseDTO, CreateAlertGroupBaseDTO<SaveFullAlert>>>;
}

/**
 * Check only tab label and group order, to skip group change re-render
 */
function tabsStructEqual(a: AlertTab[], b: AlertTab[]) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].key !== b[i].key || a[i].label !== b[i].label) return false;
    const ga = a[i].alertGroups, gb = b[i].alertGroups;
    if (ga.length !== gb.length) return false;
    for (let j = 0; j < ga.length; j++) if (ga[j].key !== gb[j].key) return false;
  }
  return true;
}

export const AlertingCfgBase: FC<AlertingCfgBaseProps> = ({ useStore, type, ...props }) => {

  // Re-render only on structural changes (tabs/groups added/removed/relabeled)
  const alertTabs = useStoreWithEqualityFn(useStore, s => s.alertTabs, tabsStructEqual);
  const { setRowKeyToExpand, addTab, addGroup, setGroup, replaceStore } = useStore.getState();

  const [form] = Form.useForm<AlertGroupTableData>();
  const [_globCtx] = useContext(AlertingGlobalContext);
  const globCtx = useMemo(() => ({ ..._globCtx, classOptionsAll: [..._globCtx.classOptionsAll, { value: CIP_HW_TYPE.class, label: CIP_HW_TYPE.label }] }), [_globCtx]);

  const [alertInEdit, setAlertInEdit] = useState<AlertGroupTableData>(() => ({ ...initialAlert }));
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [subsysOptions, setSubsysOptions] = useState<DefaultOptionType[]>([]);
  const [classHwOpts, setClassHwOpts] = useState<DefaultOptionType[]>([]);
  // class tabs live in the URL hash so a link can open one; the hook falls back to the first tab
  const { activeKey: activeTabKey, onChange: setActiveTabKey } = useHashTab(alertTabs.map(t => t.key));
  const [state] = useState<{ currentForm: FormInstance<AlertGroupTableData>, formTouched: boolean; }>({
    currentForm: null,
    formTouched: false
  });
  const [isEdit, setIsEdit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [context, setContext] = useState<AlertingState>(() => ({
    metricGroupOptionsByTab: {},
    propertyGroupOptionsByTab: {},
    postAlertGroups: props.postAlertGroups,
    useStore,
    type
  }));
  // const allClassOpts = useMemo(() => globCtx.classOptionsAll.filter(o => o.value !== CIP_CLASS.class || type === AlertType.ping), [globCtx]);
  const ctx = useMemo<AlertingStateContext>(() => [context, setContext], [context]);
  const clsHwSubs = useRef<{ classesOpts: DefaultOptionType[]; classes: Class[], hwTypes: IHwTypeBase[]; subsystems: Subsystem[]; }>(undefined); // depend on context state
  const [formDisabled, setFormDisabled] = useState<{ disabled: boolean, box?: HtmlTextBox; }>({
    disabled: type === AlertType.anomaly,
  });


  useEffect(() => {
    void (async () => {
      if (!loading)
        setLoading(true);

      let ctx = new CtxType();
      let alertGroups: AlertGroupFullAlert[];
      try {
        if (type === AlertType.ping) {
          const apiConfig: AxiosRequestConfig = {
            params: {
              type: 'alertingPing'
            }
          };

          const [
            { data: { data: alertGroupsTmp } },
            ctxTmp,
            { data: { data: classes } },
            hwTypesAll,
            { data: { data: hwTypes } },
            { data: { data: subsystems } },
          ] = await Promise.all([
            props.getAlertGroups(),
            globCtx.deferred.promise,
            getClasses(apiConfig),
            GLOB.menuService.hwTypesLoaded.promise,
            getAclHWtypes(apiConfig),
            getAllSubsystems('alertingPing'),
          ]);
          const hwTypesActive = hwTypesAll.filter(ht => !isClassSTOR(ht.class) && ht.active && hwTypes.some(ah => ah.hw_type === ht.hw_type)).sort((a, b) => GLOB.naturalSort(a.label, b.label));
          ctx = ctxTmp;
          alertGroups = alertGroupsTmp;
          clsHwSubs.current = {
            classesOpts: classes.filter(c => c.active).map(c => ({ label: c.label, value: c.class })),
            classes,
            hwTypes: hwTypesActive,
            subsystems
          };
        } else {
          const [
            { data: { data: alertGroupsTmp } },
            ctxTmp,
          ] = await Promise.all([
            props.getAlertGroups(),
            globCtx.deferred.promise,
          ]);

          ctx = ctxTmp;
          alertGroups = alertGroupsTmp;
          clsHwSubs.current = {
            classesOpts: ctx.classOptionsActive,
            classes: ctx.classesAll,
            hwTypes: ctx.hwTypesActiveLpar,
            subsystems: ctx.subsystemsAll
          };

          if (type === AlertType.anomaly || type === AlertType.prediction) {
            const { data: { data: { detectionCapable, box } } } = await anomalyEnabled();

            setFormDisabled(() => {
              return detectionCapable ? { disabled: false } : { disabled: true, box };
            });
          }
        }
      } catch (error) {
        Log.error('Failed to initialize alerting configuration!', error);
        return;
      } finally {
        setLoading(false);
      }
      alertGroups.sort((a, b) => a.label.localeCompare(b.label));
      const tabs: AlertTab[] = [];
      for (const ag of alertGroups) {
        const agd = buildAlertGroupData(ag, ctx.customGroupsAll, ctx.settingsAlerting);
        const key = getTabKey(agd);
        let tab = tabs.find(at => at.class === CG_CLASS.class && agd.custom_group_id || !agd.custom_group_id && at.class === agd.class);
        if (!tab) {
          const cls = agd.custom_group_id ? CG_CLASS : clsHwSubs.current.classes.find(c => c.class === agd.class);
          tab = createTab(cls, key);
          tabs.push(tab);
          context.metricGroupOptionsByTab[key] = {};
          context.propertyGroupOptionsByTab[key] = {};
        }

        tab.alertGroups.push(agd);
      }

      tabs.sort((a, b) => getClassSortRank(a.class) - getClassSortRank(b.class) || GLOB.naturalSort(a.label, b.label));
      replaceStore(tabs);
      setContext(prev => ({ ...prev, ...Object.fromEntries(Object.entries(context).filter(([key, val]) => val?.length)) }));
    })();

    return () => {
      replaceStore([]);
    };
  }, []);

  function createTab(cls: Class, key = getTabKey(cls)): AlertTab {
    return {
      key: key,
      class: cls?.class,
      label: cls?.label,
      alertGroups: [],
      expandRowKey: null,
    };
  }

  function wrapBuildGroupsData(allCGs: CustomGroup[] = globCtx.customGroupsAll) {
    return function buildAlertGroupsData(alertGroups: AlertGroupFullAlert[]): AlertGroupTableData[] {
      return alertGroups.map(ag => buildAlertGroupData(ag, allCGs));
    };
  }

  function getDeviceTypeLabel(record: AlertGroupFullAlert) {
    const hwType = record.hw_type;
    const subsystem = record.subsystem;
    if (hwType) {
      const hwLabel = GLOB.menuService.hwTypes.find(ht => ht.hw_type === hwType).label;
      const subLabel = clsHwSubs.current.subsystems.find(s => s.subsystem === subsystem && hwType === s.hw_type)?.label || subsystem;
      return hwLabel + (subLabel ? ' / ' + subLabel : '');
    }
    // stor
    let cls = '';
    if (record.custom_group_id)
      cls = clsHwSubs.current.classes?.length ? clsHwSubs.current.classes.find(c => c.class === record.class).label + ' / ' : record.class.charAt(0).toUpperCase() + record.class.slice(1) + ' / '; //tmp fix
    // without hwType subsystem label can be ambiguous, e.g. vmax volume label is 'Storage group'
    const sub = clsHwSubs.current.subsystems.find(s => s.subsystem === subsystem && s.class === record.class)?.label || subsystem || '';
    return cls + sub;
  }

  function buildAlertGroupData(alertGroup: AlertGroupFullAlert, allCGs: CustomGroup[], options = globCtx.settingsAlerting): AlertGroupTableData {
    let sourceLabel: string;
    if (alertGroup.custom_group_id) {
      sourceLabel = alertGroup.custom_group_label;
    }
    if (alertGroup.group?.group_id && !alertGroup.group.name) {
      alertGroup.group.name = GLOB.userInfo.groups?.find(g => g.group_id === alertGroup.group.group_id)?.name;
    }
    return {
      ...alertGroup, key: alertGroup.alerting_group_id,
      deviceTypeLabel: getDeviceTypeLabel(alertGroup),
      class: alertGroup.custom_group_id ? CG_CLASS.class : alertGroup.class,
      sourceLabel,
      enabled: !alertGroup.disabled,
      touched: false,
      isUserGroup: !!alertGroup.group?.group_id,
      alerts: alertGroup.alerts.map(a => alertToTableItem(a, options.ALERTING_REPEAT_TIME as unknown as number)).sort((a, b) => a.metric?.metric.localeCompare(b.metric.metric)),
      rule: {
        exclude: AlertGroupTableData.getExclude(alertGroup.exclude),
        parents: AlertGroupTableData.getParents(alertGroup.parents),
        regex: alertGroup.regex,
        tags: alertGroup.tags,
        items: alertGroup.items?.map(i => ({ ...i, disabled: false }))
      }
    };
  }

  const newAlertGroup = () => {
    const cgTab = alertTabs.find(at => isCgClass(at.class));
    if (cgTab) {
      globCtx.customGroupOptions.forEach(o => { o.title = undefined; });
      globCtx.customGroupOptions.filter(o => cgTab.alertGroups.some(ag => ag.custom_group_id === o.value)).forEach(o => { o.title = `Custom group ${o.label as string} already has alert group`; });
    }
    const formData = { ...initialAlert };
    setIsEdit(false);
    setSubsysOptions([]);
    flushSync(() => setAlertInEdit(formData));
    form.resetFields();
    form.setFieldsValue(formData);
    form.setFieldValue('rule', defaultRule);
    setIsModalVisible(true);
  };

  const editAlertGroup = (alertGroupSrc: AlertGroupTableData, formRecord: FormInstance<AlertGroupTableData>) => {
    setIsEdit(true);
    // The store lags the row form by the sync debounce - the form is the fresh source.
    const alertGroup = _.merge({}, alertGroupSrc, formRecord.getFieldsValue(true));
    setAlertInEdit(alertGroup);
    setClassHwOpts(GLOB.menuService.hwTypes.filter(ht => ht.class === alertGroup.class).map(ht => ({ label: ht.label, value: ht.hw_type })));
    if (isClassSTOR(alertGroup.class) && !(hasAlertHwType(alertGroup.class, type) && alertGroup.hw_type)) {
      setClassSubsys(alertGroup.class);
    } else {
      filterSubsys(alertGroup.hw_type);
    }
    state.currentForm = formRecord;

    form.resetFields();
    form.setFieldsValue(alertGroup);
    setIsModalVisible(true);
  };

  const handleCancel = () => {
    setIsModalVisible(false);
  };

  const addAlertGroup = (changed: AlertGroupTableData) => {
    let alertGroup: AlertGroupTableData = form.getFieldsValue(true);
    const tabIndex = alertTabs.findIndex(ht => isAlertGroupInTree(ht, alertGroup));

    alertGroup.parents = AlertGroupTableData.getParents(alertGroup.rule.parents);
    alertGroup.regex = alertGroup.rule.regex;
    alertGroup.items = alertGroup.rule.items?.filter(ei => !ei.disabled) as unknown as Item[];
    alertGroup.tags = alertGroup.rule.tags;
    alertGroup.exclude = AlertGroupTableData.getExclude(alertGroup.rule.exclude);
    if (isCIP(alertGroup)) {
      alertGroup.hw_type = CIP_HW_TYPE.hw_type;
    }

    if (isEdit) {
      alertGroup.touched = state.formTouched;// form.isFieldsTouched(); form is always touched
      setGroup(tabIndex, alertGroup);
      state.currentForm?.setFieldsValue(alertGroup);
    }
    else {
      // createAlert output is table data already; keep it out of alertToTableItem
      alertGroup = buildAlertGroupData({ ...alertGroup, alerts: [] }, globCtx.customGroupsAll);
      alertGroup.alerts = [createAlert(type, alertGroup)];
      alertGroup.key = uuidv4();

      let tab: AlertTab;
      if (tabIndex >= 0) {
        tab = alertTabs[tabIndex];
        setRowKeyToExpand(tabIndex, alertGroup.key);
        setTimeout(() => {
          addGroup(tabIndex, alertGroup);
        });

      } else {
        tab = createTab(clsHwSubs.current.classes.find(c => c.class === alertGroup.class));
        tab.alertGroups = [alertGroup];
        tab.expandRowKey = alertGroup.key;
        addTab(tab);
      }

      setActiveTabKey(tab.key);

      setContext({ ...context });
    }
    setIsModalVisible(false);
  };

  function filterSubsys(hwType: string) {
    setSubsysOptions(clsHwSubs.current.subsystems.filter(s => s.hw_type === hwType).map(subsys2Option));
  }

  function setClassSubsys(cls: string) {
    setSubsysOptions(clsHwSubs.current.subsystems.filter(s => s.class === cls && GLOB.menuService.hwTypes.filter(ht => ht.active).some(ht => ht.hw_type === s.hw_type))
      .filter(uniqueArrayFilterFce((a, b) => a.subsystem === b.subsystem)).map(subsys2Option));
  }

  const onGroupSelect: SelectProps['onSelect'] = (value, option) => {
    form.setFieldValue(path(t => t.group.name), option.label);
    form.setFieldValue(path(t => t.custom_group_id), null);
  };

  if (loading)
    return <XmSpinner />;

  const tableHeader = (
    <div className='xm-alerting-buttons-header'>
      <XmButton disabled={formDisabled.disabled} onClick={newAlertGroup}>New Alert Group</XmButton>
      <XmHelp href={alertingHelpLinks[type] ?? alertingHelpLinks[AlertType.limit]} />
    </div>
  );

  return (
    <>
      <XmModal onOk={() => form.submit()} title={isEdit ? 'Edit Alert Group' : "New Alert Group"} open={isModalVisible} onCancel={handleCancel} footer={null}
        mask={XmModal.MASK_NOT_CLOSABLE}
        className='xm-alert-group-modal'
        destroyOnHidden={true} // selectItems rule cmp works only with values from first render
      >
        <Form name="editAlert" form={form} {...BasicFormProps} disabled={formDisabled.disabled} labelCol={{ span: 6 }} wrapperCol={{ span: 18 }} //initialValues={alertInEdit}
          onFinish={addAlertGroup} onValuesChange={() => {
            state.formTouched = true;
            setTimeout(() => {
              setAlertInEdit(form.getFieldsValue(true));
            });
          }}>

          <Form.Item label="Alert group name" name={path(t => t.label)} rules={[
            { required: true, whitespace: true, message: 'Please enter alert group name!' },
            GLOB.TitleCharactersValidatorRule,
            // {
            //   validator: (rule, value) => {
            //     if (isEdit && alertInEdit.label === value) return Promise.resolve();
            //     const tab = alertTabs.find(at => at.id === form.getFieldValue('source_id'));
            //     if (tab) {
            //       const group = tab.alerting_groups.find(ag => ag.label === value);
            //       if (group) {
            //         return Promise.reject(`Name ${value} already used!`);
            //       }
            //     }
            //     return Promise.resolve();
            //   }
            // }
          ]}>
            <Input placeholder='Enter name' />
          </Form.Item>

          <Row>
            <Col span={8}>
              <Form.Item labelCol={{ span: 18 }} wrapperCol={{ span: 5, offset: 1 }} label="Group alert" name={path(t => t.isUserGroup)}
                initialValue={!!alertInEdit.group?.group_id} valuePropName="checked">
                <Checkbox onChange={e => !e.target.checked && form.setFieldValue(path(t => t.group), null)} />
              </Form.Item>
            </Col>
            <Col span={16}>
              {/* `dependencies` re-validates the group when the checkbox toggles, the rule reads the checkbox at validation time */}
              <Form.Item name={path(t => t.group.group_id)} wrapperCol={{ span: 24 }} dependencies={[path(t => t.isUserGroup)]}
                rules={[({ getFieldValue }) => ({ required: !!getFieldValue(path(t => t.isUserGroup)), message: 'User group is required!' })]}>
                <XmSelect className='w-100' options={globCtx.groupOptions} ignoreReadonly disabled={!alertInEdit.isUserGroup} placeholder="Select one of your user groups"
                  onSelect={onGroupSelect} />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item label='Class' name={path(t => t.class)} rules={[{ required: true, message: 'Please select alert HW group!' }]}>
            <XmSelect<string> ignoreReadonly placeholder="Select device class" disabled={isEdit}
              options={isEdit ? globCtx.classOptionsAll : clsHwSubs.current?.classesOpts}
              onChange={value => {
                form.setFieldsValue({ hw_type: null, subsystem: null, rule: defaultRule });
                setClassHwOpts(clsHwSubs.current.hwTypes.filter(ht => ht.class === value).map(ht => ({ label: ht.label, value: ht.hw_type })));
                if (!hasAlertHwType(value, type)) {
                  setClassSubsys(value);
                } else {
                  setSubsysOptions([]);
                }
              }} showSearch>
            </XmSelect>
          </Form.Item>

          {isCgClass(alertInEdit.class) || !hasAlertHwType(alertInEdit.class, type) || isCIP(alertInEdit) ? null
            : <Form.Item label='HW type' name={path(t => t.hw_type)} rules={[{ required: !isLegacyLanSelection(alertInEdit), message: 'Please select alert HW type!' }]}>
              <XmHwTypeSelect placeholder="Select HW type" ignoreReadonly showSearch={true} disabled={isEdit || !alertInEdit.class}
                legacyCls={isLegacyLanSelection(alertInEdit) ? alertInEdit.class : undefined}
                onChange={(value, option: DefaultOptionType) => {
                  form.setFieldsValue({ subsystem: null, hw_type: value, sourceLabel: option.label as string, rule: defaultRule });
                  filterSubsys(value);
                }}
                options={classHwOpts} />
            </Form.Item>}

          {isCgClass(alertInEdit.class) ? <Form.Item label="Custom group" name={path(t => t.custom_group_id)}
            rules={[{ required: true, message: 'Please choose alert custom groups!' }]}>
            <XmSelect placeholder="Select custom group" ignoreReadonly disabled={isEdit}
              options={globCtx.customGroupOptions.filter(o => !alertInEdit.group?.group_id || o.cg.group_id === alertInEdit.group.group_id)} />
          </Form.Item>
            : !isCIP(alertInEdit) && <Form.Item label='Subsystem' name={path(t => t.subsystem)} rules={[{ required: true, message: 'Please choose alert subsystem!' }]}>
              <XmSelect placeholder="Select subsystem" ignoreReadonly disabled={!subsysOptions?.length || isEdit}
                options={subsysOptions} onChange={(value, option) => {
                  form.setFieldsValue({ items: [], parents: undefined, rule: defaultRule });
                }} />
            </Form.Item>}

          {!isCgClass(alertInEdit.class) && !isCIP(alertInEdit) && (
            <div className="xm-alert-config-rule">
              <XmRule cls={alertInEdit.class} hw_type={alertInEdit.hw_type} subsystem={alertInEdit.subsystem} mountPoint={['rule']} />
              <XmPreviewRuleForm />
            </div>
          )}

          {type === AlertType.ping && <>
            {isCIP(alertInEdit) ? <CustomIps name={path(t => t.custom_ips)} />

              : <Form.List name={path(t => t.excludeSubnets)}>
                {(fields: FormListFieldData[], op: FormListOperation, meta: { errors: React.ReactNode[]; warnings: React.ReactNode[]; }) => <Card style={{ marginBottom: '1em' }}
                  size='small' styles={{ body: { paddingLeft: '1em' } }}
                  title={<Button className="xm-card-button" onClick={() => op.add()}><PlusOutlined /> Exclude Subnet</Button>}>

                  {fields.map(({ key, name, ...restField }, indx) => <Row key={key} className="xm-form-smaller xm-form-no-message">
                    <Form.Item {...restField} wrapperCol={{ span: 23 }} name={[name]} rules={[{ required: true, whitespace: true }]} >
                      <Input placeholder="IP/Mask to exclude" />
                    </Form.Item>
                    <MinusCircleOutlined title="Remove Subnet" onClick={() => op.remove(name)} />
                  </Row>)}
                </Card>
                }
              </Form.List>}
          </>}

          <Form.Item labelCol={{ span: 0 }} wrapperCol={{ span: 24 }} style={{ marginBottom: 0 }}>
            <Space size={10} style={{ float: 'right' }}>
              <Button htmlType='button' onClick={handleCancel}>
                Cancel
              </Button>
              <Button type="primary" htmlType="submit" title='Changes will be persisted after save'>{isEdit ? 'OK' : 'Add'}</Button>
            </Space>
          </Form.Item>

        </Form>

      </XmModal>

      <div className='xm-alerting-cfg-root'>
        {formDisabled.box && (
          <div className='xm-alerting-warning'>
            <BsExclamationTriangle color={ColorUtil.STATUS_COLOR.warn} />
            <span dangerouslySetInnerHTML={{ __html: formDisabled.box.html }} />
          </div>
        )}
        <AlertingContext.Provider value={ctx}>
          {alertTabs?.length > 0
            ? <XmTabsSticky activeKey={activeTabKey} className='xm-alerting-cfg'
              onChange={setActiveTabKey}
              items={alertTabs.map((tab, index) => ({
                key: tab.key,
                label: tab.label,
                children: (
                  <div className='xm-alerting-table-block'>
                    {tableHeader}
                    <AlertingTable
                      tabIndex={index}
                      edit={editAlertGroup}
                      buildGroupsData={wrapBuildGroupsData()}
                      putAlertGroup={props.putAlertGroup}
                    />
                  </div>
                )
              }))} />
            // tabs exist only for classes that already have groups, so the header must render
            // on its own too - otherwise there is no way to create the first group
            : <div className='xm-alerting-table-block'>{tableHeader}</div>
          }
        </AlertingContext.Provider>
      </div>
    </>
  );
};

const alertingHelpLinks = {
  [AlertType.limit]: "https://xormon.com/alerting.php",
  [AlertType.ping]: "https://xormon.com/ping-test.php",
  [AlertType.anomaly]: "https://xormon.com/Anomaly-alerting.php",
  [AlertType.prediction]: "https://xormon.com/alerting.php#Prediction",
};
