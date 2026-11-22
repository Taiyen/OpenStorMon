import { AlertingIntegration } from '@dto/alerting.dto';
import { Class, IHwTypeBase, Subsystem } from '@dto/architecture.dto';
import { CustomGroup } from '@dto/customGroup.dto';
import { FindItem } from "@dto/dashboard.dto";
import { SettingKey, SettingsItem } from '@dto/settings.dto';
import { ZabbixIntegration } from '@dto/zabbix.dto';
import { DefaultOptionType } from 'antd/es/select';
import { createContext, ReactNode, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useAppGlobStore } from 'src/appGlobalStore';
import Zabbix from "src/content/tools/alerting/zabbix/Zabbix";
import { getSettings } from 'src/service/settings.service';
import { Deferred } from 'src/util/Deferred';
import { GLOB } from 'src/util/Glob';
import { XmEmailGroups } from '../../../component/emailGroups/XmEmailGroups';
import { AlertingSection, AlertingSectionPath } from './alertingMenu';
import './Alerting.less';
import { AlertingOptions } from './AlertingOptions';
import { alertingAbortCtrl, getAclHWtypes, getAlertIntegrations, getAlertsInDashboard, getAllSubsystems, getClasses, getCustomGroups, getZabbixIntegrations } from './alertingService';
import { emailGroupToOption, getIntegrationLabelWithShareGroup, IntegrationTarget, TargetOptionType } from './AlertingTypes';
import Alerts from './Alerts';
import { CG_CLASS, hasAlertHwType } from './cfg/AlertingCfgBase';
import HwEvents from './hwEvents/components/HwEvents';
import Integrations from './integrations/pages/Integrations';
import { ServiceNow } from './ServiceNow';

const SECTION_CONTENT: Record<AlertingSectionPath, ReactNode> = {
  '/alerts': <Alerts />,
  '/hw': <HwEvents />,
  '/email': <XmEmailGroups />,
  '/options': <AlertingOptions />,
  '/service-now': <ServiceNow />,
  '/integrations': <Integrations />,
  '/zabbix': <Zabbix />,
};

interface CgOptionType extends DefaultOptionType {
  cg: CustomGroup;
}

export class CtxType {
  settingsAll: SettingsItem = {};
  deferred: Deferred<CtxType>;
  settingsAlerting: SettingsItem = {};
  customIntegrations: AlertingIntegration[] = [];
  groupOptions: DefaultOptionType[] = [];
  subsystemsAll: Subsystem[] = [];
  customGroupsAll: CustomGroup[] = [];
  customGroupOptions: CgOptionType[] = [];
  classesAll: Class[] = [];
  classOptionsAll: DefaultOptionType[] = [];
  classOptionsActive: DefaultOptionType[] = [];
  hwTypesActiveLpar: IHwTypeBase[] = [];
  emailOptions: TargetOptionType[] = [];
  integrationOptions: TargetOptionType[] = [];
  zabbixIntegrations: ZabbixIntegration[] = [];
  zabbixOptions: TargetOptionType[] = [];
  alertsInDash: FindItem[] = [];
};
const deferred = new Deferred<CtxType>();
const defaultCtx = new CtxType();
defaultCtx.deferred = deferred;
export const AlertingGlobalContext = createContext<[CtxType, React.Dispatch<React.SetStateAction<CtxType>>]>([defaultCtx, () => undefined]);

export default function Alerting({ section }: { section: AlertingSection; }) {

  const emailGroups = useAppGlobStore(s => s.emailGroups);
  const [context, setContext] = useState<CtxType>(defaultCtx);
  const ctx = useMemo<[CtxType, (ctx: CtxType) => void]>(() => [context, setContext], [context]);

  useLayoutEffect(() => {
    alertingAbortCtrl.current = new AbortController();

    const keysAlerting = SettingKey.ALERTING;

    Promise.all([
      getSettings(), // 0
      getAlertIntegrations(), // 1
      getAllSubsystems('alerting'), // 2
      getCustomGroups(), // 3
      GLOB.menuService.hwTypesLoaded.promise, // 4
      getAclHWtypes(), // 5
      getClasses(), // 6
      GLOB.xormonReady.promise, // 7
      getZabbixIntegrations(), // 8
      getAlertsInDashboard(), // 9
      //alertingContext[0].deferred.promise, //
    ]).then(responses => {
      const settingsAll = responses[0].data.data;
      const settingsAlerting = Object.fromEntries(Object.entries(settingsAll).filter(([key, val]) => key.startsWith(keysAlerting.PREFIX)));
      keysAlerting.reType(settingsAlerting);

      const customIntegrations = responses[1].data.data;

      const subsystemsAll = responses[2].data.data;

      const customGroupsAll = responses[3].data.data;
      const customGroupOptions: CgOptionType[] = customGroupsAll.map(cg => ({ key: cg.custom_group_id, value: cg.custom_group_id, label: cg.label, cg }));

      const activeHwTypes = responses[4];

      const aclHwTypes = responses[5].data.data;

      const hwTypesActiveLpar = activeHwTypes.filter(ht => hasAlertHwType(ht.class) && ht.active && aclHwTypes.some(ah => ah.hw_type === ht.hw_type))
        .sort((a, b) => GLOB.naturalSort(a.label, b.label));

      const classesAll = responses[6].data.data;
      CG_CLASS.active = !!customGroupsAll.length;
      classesAll.push(CG_CLASS);
      const classOptionsAll = classesAll.map(c => ({ label: c.label, value: c.class }));
      const classOptionsActive = classOptionsAll.filter(o => classesAll.some(c => c.active && c.class === o.value
        && (aclHwTypes.some(ah => activeHwTypes.find(ht => ht.hw_type === ah.hw_type)?.class === c.class) || c.class === CG_CLASS.class)));

      const groupOptions = GLOB.userInfo.groups?.map(g => ({ label: g.name, value: g.group_id }));

      const emailOptions = emailGroups.map(emailGroupToOption);

      const configuredIntegrations = IntegrationTarget.fromSettings(settingsAll);
      const integrationOptions = IntegrationTarget.toOptions({
        ...configuredIntegrations,
        alerting_integrations: customIntegrations
      });

      const zabbixIntegrations = responses[8].data.data;
      const zabbixOptions: TargetOptionType[] = zabbixIntegrations.map(zi => ({ textLabel: zi.label, label: getIntegrationLabelWithShareGroup(zi), value: zi.zabbix_integration_id }));

      const alertsInDash = responses[9].data.data;

      const result = {
        settingsAlerting, deferred, settingsAll, customIntegrations, groupOptions, subsystemsAll,
        customGroupsAll, customGroupOptions,
        classesAll, classOptionsAll, classOptionsActive,
        hwTypesActiveLpar, emailOptions, integrationOptions,
        zabbixIntegrations, zabbixOptions, alertsInDash
      };
      setContext(prev => ({ ...prev, ...result }));
      deferred.resolve(result);

    }).catch(reason => deferred.reject(reason));

    return () => {
      deferred.reset();
      alertingAbortCtrl.current.abort();
    };

  }, []);

  useEffect(() => {
    const configuredIntegrations = IntegrationTarget.fromSettings(context.settingsAll);
    setContext(prev => ({
      ...prev, integrationOptions: IntegrationTarget.toOptions({
        ...configuredIntegrations,
        alerting_integrations: context.customIntegrations
      })
    }));
  }, [context.customIntegrations]);

  useEffect(() => {
    setContext(prev => ({ ...prev, emailOptions: emailGroups.map(emailGroupToOption) }));
  }, [emailGroups]);

  useEffect(() => {
    setContext(prev => ({
      ...prev,
      zabbixOptions: context.zabbixIntegrations.map(zi => ({ textLabel: zi.label, label: getIntegrationLabelWithShareGroup(zi), value: zi.zabbix_integration_id }))
    }));
  }, [context.zabbixIntegrations]);

  return <AlertingGlobalContext.Provider value={ctx}>
    <div className="xm-alerting">{SECTION_CONTENT[section.path as AlertingSectionPath]}</div>
  </AlertingGlobalContext.Provider>;
}
