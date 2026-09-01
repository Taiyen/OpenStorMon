import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import { ALERT_CONST } from '@const/alerting.constants';
import { ClassKey } from "@const/class.constants";
import { AlertGroupFullAlert, CreateAlertGroupBaseDTO, FullAlertsResponseDTO, GetFullAlert, SaveFullAlert } from '@dto/alerting.dto';
import { Class, IHwTypeBase, IMetric, Item, Property, Subsystem } from '@dto/architecture.dto';
import { CustomGroup } from '@dto/customGroup.dto';
import { HtmlTextBox } from '@dto/pageResponse.dto';
import { DateUtil } from '@dto/util/DateUtil';
import { UnitUtil } from '@dto/util/UnitUtil';
import { uniqueArrayFilterFce } from '@dto/util/util';
import { Button, Card, Checkbox, Col, Form, FormListFieldData, FormListOperation, Input, Row, Space, Tabs } from 'antd';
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
import { XmSelect } from 'src/component/select/XmSelect';
import XmRule, { defaultRule } from 'src/component/selectItems/XmRule';
import { XmSpinner } from 'src/component/spinner/XmSpinner';
import { createAlert } from "src/content/tools/alerting/cfg/AlertingTableNested";
import { AlertStore, AlertTab } from 'src/content/tools/alerting/cfg/alertStore';
import { Log } from 'src/service/log.service';
import { UnitOption } from 'src/util/UnitHelper';
import { nameof } from 'ts-simple-nameof';
import { v4 as uuidv4 } from 'uuid';
import XmPreviewRuleForm from '../../../../component/previewRuleForm/XmPreviewRuleForm';
import { BasicFormProps } from '../../../../data/props';
import { GLOB } from '../../../../util/Glob';
import { AlertingGlobalContext, CtxType } from '../Alerting';
import { anomalyEnabled, getAclHWtypes, getAllSubsystems, getClasses } from '../alertingService';
import { AlertTableData, AlertTriggerOn, AlertType, IntegrationTarget } from '../AlertingTypes';
import './alertCfg.less';
import { AlertGroupTableData, AlertingTable, getHoursRangeEnd, getHoursRangeStart } from './AlertingTable';

function path(selector: (props: AlertGroupTableData) => unknown) {
  return nameof(selector).split('.') as NamePath<AlertGroupTableData>;
}

function subsys2Option(sub: Subsystem) {
  return { key: sub.subsystem, label: sub.label, value: sub.subsystem, };
}

function alertToTableItem(alert: GetFullAlert, defaultRepeat: number): AlertTableData {
  const last_run_time = alert.triggered;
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
  return 'at-' + (agd?.custom_group_id ? CUSTOM_HW_TYPE.class : agd?.class);
}

export function isStorClass(cls: string) {
  return cls === ClassKey.STORAGE || cls === ClassKey.LAN || cls === ClassKey.SAN;
}

function isCgClass(cls: string) {
  return cls === ALERT_CONST.CUSTOM_GROUP_ID;
}

export const CUSTOM_HW_TYPE: IHwTypeBase = { class: ALERT_CONST.CUSTOM_GROUP_ID, hw_type: ALERT_CONST.CUSTOM_GROUP_ID, label: ALERT_CONST.CUSTOM_GROUP_LABEL };
export const CG_CLASS: Class = { class: CUSTOM_HW_TYPE.class, label: CUSTOM_HW_TYPE.label };

type MetricGroupOptionsByTab = Record<string, Record<string, UnitOption<IMetric>[]>>;
interface AlertingState {
  metricGroupOptionsByTab: MetricGroupOptionsByTab;
  propertyGroupOptionsByTab: Record<string, Record<string, UnitOption<Property>[]>>;
  postAlertGroups: (dto: CreateAlertGroupBaseDTO<SaveFullAlert>) => Promise<AxiosResponse<FullAlertsResponseDTO, CreateAlertGroupBaseDTO<SaveFullAlert>[]>>;
  useStore: () => AlertStore;
  type: AlertType;
}
type AlertingStateContext = [AlertingState, (context: AlertingState) => void];
export const AlertingContext = createContext<AlertingStateContext>([{
  metricGroupOptionsByTab: {}, propertyGroupOptionsByTab: {}, postAlertGroups: () => undefined, useStore: () => undefined, type: null
}, () => undefined]);

const initialAlert = {
  alerting_group_id: null, alerts: [], key: null, label: null, items: []
} as AlertGroupTableData;

export interface AlertingCfgBaseProps {
  type: AlertType;
  useStore: () => AlertStore;
  getAlertGroups: () => Promise<AxiosResponse<FullAlertsResponseDTO>>;
  postAlertGroups: (dto: CreateAlertGroupBaseDTO<SaveFullAlert>) => Promise<AxiosResponse<FullAlertsResponseDTO, CreateAlertGroupBaseDTO<SaveFullAlert>[]>>;
  putAlertGroup: (dto: CreateAlertGroupBaseDTO<SaveFullAlert>) => Promise<AxiosResponse<FullAlertsResponseDTO, CreateAlertGroupBaseDTO<SaveFullAlert>>>;
}

export const AlertingCfgBase: FC<AlertingCfgBaseProps> = ({ useStore, type, ...props }) => {

  const { alertTabs, setRowKeyToExpand, addTab, addGroup, setGroup, replaceStore } = useStore();

  const [form] = Form.useForm<AlertGroupTableData>();
  const [globCtx] = useContext(AlertingGlobalContext);

  const [alertInEdit, setAlertInEdit] = useState<AlertGroupTableData>(() => ({ ...initialAlert }));
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [subsysOptions, setSubsysOptions] = useState<DefaultOptionType[]>([]);
  const [classHwOpts, setClassHwOpts] = useState<DefaultOptionType[]>([]);
  const [activeTabKey, setActiveTabKey] = useState<string>();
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
  const ctx = useMemo<AlertingStateContext>(() => [context, setContext], [context]);
  const clsHwSubs = useRef<{ classesOpts: DefaultOptionType[]; classes: Class[], hwTypes: IHwTypeBase[]; subsystems: Subsystem[]; }>(); // depend on context state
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
          const hwTypesActive = hwTypesAll.filter(ht => !isStorClass(ht.class) && ht.active && hwTypes.some(ah => ah.hw_type === ht.hw_type)).sort((a, b) => GLOB.naturalSort(a.label, b.label));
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

      tabs.sort((a, b) => GLOB.naturalSort(a.label, b.label));
      replaceStore(tabs);
      setContext(prev => ({ ...prev, ...Object.fromEntries(Object.entries(context).filter(([key, val]) => val?.length)) }));
      if (tabs.length)
        setActiveTabKey(tabs[0].key);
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
      let str = GLOB.menuService.hwTypes.find(ht => ht.hw_type === hwType).label + ' / ';
      str += clsHwSubs.current.subsystems.find(s => s.subsystem === subsystem && hwType === s.hw_type)?.label || subsystem;
      return str;
    }
    // stor
    let cls = '';
    if (record.custom_group_id)
      cls = clsHwSubs.current.classes?.length ? clsHwSubs.current.classes.find(c => c.class === record.class).label + ' / ' : record.class.charAt(0).toUpperCase() + record.class.slice(1) + ' / '; //tmp fix
    // without hwType subsystem label can be ambiguous, e.g. vmax volume label is 'Storage group'
    const sub = clsHwSubs.current.subsystems.find(s => s.subsystem === subsystem && s.class === record.class)?.label || subsystem;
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
      class: alertGroup.custom_group_id ? CUSTOM_HW_TYPE.class : alertGroup.class,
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
    const alertGroup = _.merge({}, alertGroupSrc);
    setAlertInEdit(alertGroup);
    setClassHwOpts(GLOB.menuService.hwTypes.filter(ht => ht.class === alertGroup.class).map(ht => ({ label: ht.label, value: ht.hw_type })));
    if (isStorClass(alertGroup.class)) {
      setSubsysOptions(clsHwSubs.current.subsystems.filter(s => s.class === alertGroup.class && GLOB.menuService.hwTypes.filter(ht => ht.active).some(ht => ht.hw_type === s.hw_type))
        .filter(uniqueArrayFilterFce((a, b) => a.subsystem === b.subsystem)).map(subsys2Option));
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

    if (isEdit) {
      alertGroup.touched = state.formTouched;// form.isFieldsTouched(); form is always touched
      setGroup(tabIndex, alertGroup);
      state.currentForm?.setFieldsValue(alertGroup);
    }
    else {
      const alert = createAlert(type, alertGroup);
      alertGroup.alerts = [alert];
      alertGroup = buildAlertGroupData(alertGroup, globCtx.customGroupsAll);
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

  const onGroupSelect: SelectProps['onSelect'] = (value, option) => {
    form.setFieldValue(path(t => t.group.name), option.label);
    form.setFieldValue(path(t => t.custom_group_id), null);
  };

  if (loading)
    return <XmSpinner />;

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
              <Form.Item name={path(t => t.group.group_id)} wrapperCol={{ span: 24 }} rules={[{ required: alertInEdit.isUserGroup, message: 'User group is required!' }]}>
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
                if (isStorClass(value)) {
                  setSubsysOptions(clsHwSubs.current.subsystems.filter(s => s.class === value && GLOB.menuService.hwTypes.filter(ht => ht.active).some(ht => ht.hw_type === s.hw_type))
                    .filter(uniqueArrayFilterFce((a, b) => a.subsystem === b.subsystem)).map(subsys2Option));
                } else {
                  setSubsysOptions([]);
                }
              }} showSearch>
            </XmSelect>
          </Form.Item>

          {isCgClass(alertInEdit.class) || isStorClass(alertInEdit.class) ? null
            : <Form.Item label='HW type' name={path(t => t.hw_type)} rules={[{ required: true, message: 'Please select alert HW type!' }]}>
              <XmSelect<string> placeholder="Select HW type" ignoreReadonly showSearch={true} disabled={isEdit || !alertInEdit.class}
                onChange={(value, option: DefaultOptionType) => {
                  form.setFieldsValue({ subsystem: null, hw_type: value, sourceLabel: option.label as string, rule: defaultRule });
                  filterSubsys(value);
                }}
                options={classHwOpts}>
              </XmSelect>
            </Form.Item>}

          {isCgClass(alertInEdit.class) ? <Form.Item label="Custom group" name={path(t => t.custom_group_id)}
            rules={[{ required: true, message: 'Please choose alert custom groups!' }]}>
            <XmSelect placeholder="Select custom group" ignoreReadonly disabled={isEdit}
              options={globCtx.customGroupOptions.filter(o => !alertInEdit.group?.group_id || o.cg.group_id === alertInEdit.group.group_id)} />
          </Form.Item>
            : <Form.Item label='Subsystem' name={path(t => t.subsystem)} rules={[{ required: true, message: 'Please choose alert subsystem!' }]}>
              <XmSelect placeholder="Select subsystem" ignoreReadonly disabled={!subsysOptions?.length || isEdit}
                options={subsysOptions} onChange={(value, option) => {
                  form.setFieldsValue({ items: [], parents: undefined, rule: defaultRule });
                }} />
            </Form.Item>}

          {!isCgClass(alertInEdit.class) && (
            <div className="xm-alert-config-rule">
              <XmRule cls={alertInEdit.class} hw_type={alertInEdit.hw_type} subsystem={alertInEdit.subsystem} mountPoint={['rule']} />
              <XmPreviewRuleForm />
            </div>
          )}

          {type === AlertType.ping && <Form.List name={path(t => t.excludeSubnets)}>
            {(fields: FormListFieldData[], op: FormListOperation, meta: { errors: React.ReactNode[]; warnings: React.ReactNode[]; }) => <Card style={{ marginBottom: '1em' }}
              size='small' bodyStyle={{ paddingLeft: '1em' }}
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
      <div>
        <div className='xm-alerting-header'>
          <XmButton disabled={formDisabled.disabled} onClick={newAlertGroup} >New Alert Group</XmButton>
          {formDisabled.box && <div><BsExclamationTriangle color='darkorange' style={{ padding: '0 1em' }} /><span dangerouslySetInnerHTML={{ __html: formDisabled.box.html }} /></div>}
        </div>
        <AlertingContext.Provider value={ctx}>
          <Tabs activeKey={activeTabKey} tabPlacement="start" className='xm-alerting-cfg' onChange={activeKey => setActiveTabKey(activeKey)}
            items={alertTabs.map((tab, index) => ({
              key: tab.key,
              label: tab.label,
              children: (
                <div className='xm-alerting-tab-content'>
                  <XmHelp href={alertingHelpLinks[type] ? alertingHelpLinks[type] : alertingHelpLinks[AlertType.limit]} style={{ alignSelf: 'flex-end' }} />
                  <AlertingTable
                    tabIndex={index}
                    edit={editAlertGroup}
                    buildGroupsData={wrapBuildGroupsData()}
                    putAlertGroup={props.putAlertGroup}
                  />
                </div>
              )
            }))}>
          </Tabs>
        </AlertingContext.Provider>
      </div>
    </>
  );
};

const alertingHelpLinks = {
  [AlertType.limit]: "https://xormon.com/alerting.php",
  [AlertType.ping]: "https://xormon.com/alerting.php#Ping",
  [AlertType.anomaly]: "https://xormon.com/alerting.php#Anomaly",
  [AlertType.prediction]: "https://xormon.com/alerting.php#Prediction",
};
