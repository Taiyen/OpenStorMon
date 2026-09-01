import { GetAlert, GetFullAlert, SaveAlert } from "@dto/alerting.dto";
import { AlertIntegrations } from "@dto/elements/alert.elements";
import { MailGroup } from "@dto/mailGroup.dto";
import { SettingsItem } from "@dto/settings.dto";
import { uniqueArrayFilterFce } from "@dto/util/util";
import { DefaultOptionType } from "antd/es/select";
import { Dayjs } from "dayjs";
import { getEmailLabelWithShareGroup } from "src/component/emailGroups/XmEmailGroups";
import MiddleEllipsisLabel from "src/component/select/MiddleEllipsisLabel";
import { GLOB } from "src/util/Glob";

export function emailGroupToOption(mg: MailGroup): TargetOptionType {
  return {
    textLabel: mg.label, label: <div title={mg.mails.join(', ')}><MiddleEllipsisLabel label={getEmailLabelWithShareGroup(mg)} /></div>,
    value: mg.mail_group_id
  };
}

function findUsername(userId: number): string | undefined {
  if (userId === GLOB.userInfo.user_id) return GLOB.userInfo.username;
  for (const group of GLOB.userInfo.groups ?? []) {
    const user = group.users?.find(u => u.user_id === userId);
    if (user) return user.username;
  }
  return undefined;
}

/**
 * Appends share source to integration label: `[group]` for group-shared,
 * `[u: username]` for user-shared. Mirrors {@link getEmailLabelWithShareGroup}.
 */
export function getIntegrationLabelWithShareGroup(integration: { label: string; user_id?: number; group_id?: number; group?: { name: string; }; }): string {
  const groupName = integration.group?.name
    ?? (integration.group_id == null ? undefined : GLOB.userInfo.groups?.find(g => g.group_id === integration.group_id)?.name);
  if (groupName)
    return `${integration.label} [${groupName}]`;
  if (integration.user_id != null && integration.user_id !== GLOB.userInfo.user_id) {
    const username = findUsername(integration.user_id);
    if (username) return `${integration.label} [u: ${username}]`;
  }
  return integration.label;
}

export interface TargetOptionType extends DefaultOptionType {
  textLabel: string;
  type?: 'email' | 'integration' | 'zabbix' | 'servicenow' | 'snmp';
}

export type IntegrationTargets = (string | number)[];

const SERVICE_NOW = 'Service Now';
const SNMP = 'SNMP';
export class IntegrationTarget {
  static readonly [SERVICE_NOW] = -1;
  static readonly [SNMP] = -2;

  private static isEmail(target: string | number): target is number {
    return typeof target === 'number' && target >= 0;
  }

  private static isCoreIntegration(tot: TargetOptionType) {
    return typeof tot === 'number' && tot < 0;
  }

  private static isCustomIntegration(target: string | number) {
    return typeof target === 'string';
  }

  static toIntegrations(targets: IntegrationTargets, integrations: TargetOptionType[], zabbixOptions: TargetOptionType[] = []): SaveAlert['integrations'] {
    return {
      servicenow: targets?.some(t => t === IntegrationTarget[SERVICE_NOW]), snmp: targets?.some(t => t === IntegrationTarget.SNMP),
      alerting_integration_ids: targets.filter(IntegrationTarget.isCustomIntegration).filter(v => integrations.some(tot => tot.value === v)),
      zabbix_integration_ids: targets.filter(IntegrationTarget.isCustomIntegration).filter(v => zabbixOptions.some(tot => tot.value === v)),
    };
  }

  static toTargets(integrations: GetAlert['integrations']): IntegrationTargets {
    const targets: IntegrationTargets = [];

    if (integrations?.servicenow) targets.push(IntegrationTarget[SERVICE_NOW]);

    if (integrations?.snmp) targets.push(IntegrationTarget.SNMP);

    if (integrations?.alerting_integrations?.length) {
      targets.push(...integrations.alerting_integrations.map(cai => cai.alerting_integration_id));
    }

    if (integrations?.zabbix_integrations?.length) {
      targets.push(...integrations.zabbix_integrations.map(zi => zi.zabbix_integration_id));
    }

    return targets;
  }

  /** Optional id → current label lookup; falls back to embedded label when absent. */
  static toTaggedLabels(integrations: GetAlert['integrations'], nameById?: Map<string, string>): { label: string; type: string; }[] {
    if (!integrations) return [];
    const result: { label: string; type: string; }[] = [];
    if (integrations.servicenow) result.push({ label: SERVICE_NOW, type: 'Service Now' });
    if (integrations.snmp) result.push({ label: SNMP, type: 'SNMP' });
    if (integrations.alerting_integrations) {
      result.push(...integrations.alerting_integrations.map(cai => ({ label: nameById?.get(cai.alerting_integration_id) ?? cai.label, type: 'Integration' })));
    }
    if (integrations.zabbix_integrations) {
      result.push(...integrations.zabbix_integrations.map(zi => ({ label: nameById?.get(zi.zabbix_integration_id) ?? zi.label, type: 'Zabbix' })));
    }
    return result;
  }

  static toLabels(integrations: GetAlert['integrations'], nameById?: Map<string, string>): string[] {
    return IntegrationTarget.toTaggedLabels(integrations, nameById).map(t => t.label);
  }

  static toOptions(integration: Partial<GetAlert['integrations']>) {
    const opts: TargetOptionType[] = [];
    if (integration?.servicenow) {
      opts.push({ textLabel: SERVICE_NOW, label: SERVICE_NOW, value: IntegrationTarget[SERVICE_NOW], type: 'servicenow' });
    }
    if (integration?.snmp) {
      opts.push({ textLabel: SNMP, label: SNMP, value: IntegrationTarget.SNMP, type: 'snmp' });
    }
    if (integration?.alerting_integrations) {
      opts.push(...(integration.alerting_integrations?.map<TargetOptionType>(cai => ({ textLabel: cai.label, label: getIntegrationLabelWithShareGroup(cai), value: cai.alerting_integration_id, type: 'integration' })) || []));
    }
    if (integration?.zabbix_integrations) {
      opts.push(...(integration.zabbix_integrations?.map<TargetOptionType>(cai => ({ textLabel: cai.label, label: getIntegrationLabelWithShareGroup(cai), value: cai.zabbix_integration_id, type: 'zabbix' })) || []));
    }

    return opts;
  }

  static toOptionGroups(activeEmailOpts: DefaultOptionType[], itemEmailGroups: MailGroup[],
    activeIntegrationOpts: DefaultOptionType[], itemIntegrations: GetAlert['integrations'],
    activeZabbixOpts: DefaultOptionType[] = []): DefaultOptionType[] {
    if (!activeEmailOpts || !activeIntegrationOpts) return [];
    const existingMails = itemEmailGroups?.filter(mg => !activeEmailOpts.some(o => o.value === mg.mail_group_id))
      .map(mg => ({ ...emailGroupToOption(mg), disabled: true })) || [];
    const optsMails = [...activeEmailOpts, ...existingMails].filter(uniqueArrayFilterFce((a, b) => a.value === b.value));
    const activeIntValues = new Set(activeIntegrationOpts.filter(opt => opt.type !== "zabbix").map(o => o.value));
    const existingInt: DefaultOptionType[] = itemIntegrations?.alerting_integrations
      ?.filter(ai => !activeIntValues.has(ai.alerting_integration_id))
      .map(ai => ({ textLabel: ai.label, label: getIntegrationLabelWithShareGroup(ai), value: ai.alerting_integration_id, type: 'integration', disabled: true })) || [];
    const optsInt = [...activeIntegrationOpts.filter(opt => opt.type !== "zabbix"), ...existingInt].filter(uniqueArrayFilterFce((a, b) => a.value === b.value)).sort((a, b) => GLOB.naturalSort(a.label, b.label));
    const existingZabbix = itemIntegrations?.zabbix_integrations
      ?.filter(zi => !activeZabbixOpts.some(o => o.value === zi.zabbix_integration_id))
      .map(zi => ({ textLabel: zi.label, label: getIntegrationLabelWithShareGroup(zi), value: zi.zabbix_integration_id, disabled: true })) || [];
    const optsZabbix = [...activeIntegrationOpts.filter(opt => opt.type === "zabbix"), ...activeZabbixOpts, ...existingZabbix].filter(uniqueArrayFilterFce((a, b) => a.value === b.value));
    const opts: DefaultOptionType[] = [
      optsInt.length ? { label: 'Integrations', options: optsInt } : null,
      optsZabbix.length ? { label: 'Zabbix', options: optsZabbix } : null,
      optsMails.length ? { label: 'Email groups', options: optsMails } : null].filter(o => o != null);
    return opts;
  }

  static fromSettings(settings: SettingsItem): AlertIntegrations {
    const isSnmp = !!(settings.GLOB_SNMP_TRAP_HOST?.length && settings.GLOB_SNMP_COMMUNITY?.length);
    const isNow = !!(settings.SERVICENOW_INSTANCE?.length && settings.SERVICENOW_USER?.length && settings.SERVICENOW_PASS?.length);
    return { servicenow: isNow, snmp: isSnmp };
  }

  static getEmails(targets: IntegrationTargets, emailOpts: TargetOptionType[], existingEmails: MailGroup[]) {
    return targets?.filter(IntegrationTarget.isEmail).filter(v => emailOpts.some(tot => tot.value === v) || existingEmails.some(mg => mg.mail_group_id === v));
  }
};

export enum AlertTriggerOn {
  greater = "≥", lower = "≤"
}

export class AlertTableData extends GetFullAlert {
  static readonly MIN_REPEAT = 5;

  key: string;
  last_run_time: string;
  active: boolean;
  exclude: [Dayjs, Dayjs];
  ignore: [Dayjs, Dayjs];
  runAtTime: Dayjs;
  targets: IntegrationTargets = [];
  triggerOn = AlertTriggerOn.greater;

  constructor() {
    super();
    this.mail_groups = [];
    this.sensitivity = 50;
    this.daysToThreshold = 30;
    this.detectionMode = "shift-basic";
    this.status = 'error';
  }
}

export enum AlertType {
  limit, anomaly, ping, prediction
}
