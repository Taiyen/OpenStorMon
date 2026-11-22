import { ALERT_CONST, ALERT_ITEM_TYPE, ALERT_LEVEL, AlertType, DETECTION_MODE, CustomIp, PREDICTIVE_MODEL } from '@const/alerting.constants';
import { IMetric, OverlimitItem } from './architecture.dto';
import { BasicResponseDTO } from './basicResponse.dto';
import { ItemGroup, ItemGroupWithLabels } from './customGroup.dto';
import { AlertIntegrations } from './elements/alert.elements';
import { Status } from './healthStatus.dto';
import { MailGroup } from './mailGroup.dto';
import { HtmlTextBox } from './pageResponse.dto';
import { UserDTO } from './usersResponse.dto';
import { SaveZabbixAlertIntegrations, ZabbixAlertIntegrations } from './zabbix.dto';

export type AlertConst = typeof ALERT_CONST[keyof typeof ALERT_CONST];
export type AlertLevel = typeof ALERT_LEVEL[keyof typeof ALERT_LEVEL];
export type DetectionMode = typeof DETECTION_MODE[keyof typeof DETECTION_MODE];
export type PredictiveModel = typeof PREDICTIVE_MODEL[keyof typeof PREDICTIVE_MODEL];
//export type AlertGroupType = typeof ALERT_GROUP_TYPE[keyof typeof ALERT_GROUP_TYPE];
export type AlertItemType = typeof ALERT_ITEM_TYPE[keyof typeof ALERT_ITEM_TYPE];

interface IAlertGroup {
  alerting_group_id?: string; // if update
  alertType: AlertType;
  class?: string;
  hw_type?: string;
  subsystem?: string;
  custom_group_id?: string;
  label: string;
  disabled: boolean;
  created_by?: UserDTO;
}

export class CreateAlertGroupBaseDTO<T extends SaveAlertBase> extends ItemGroup implements IAlertGroup {
  alerting_group_id?: string; // if update
  class: string;
  hw_type?: string;
  subsystem?: string;
  custom_group_id?: string;
  label: string;
  alerts: T[];
  disabled: boolean;
  group_id?: number; // user group id
  excludeSubnets?: string[];
  custom_ips?: CustomIp[];
  alertType: AlertType;
}

export class CreateAlertGroupDTO extends CreateAlertGroupBaseDTO<SaveAlert> {
  alerts: SaveAlert[];
}

export class AlertGroup extends ItemGroupWithLabels implements IAlertGroup {
  alertType: AlertType;
  alerting_group_id: string;
  class?: string;
  hw_type?: string;
  subsystem?: string;
  custom_group_id?: string;
  custom_group_label?: string;
  label: string;
  alerts: GetAlert[];
  disabled: boolean;
  created_by?: UserDTO;
  group?: {
    group_id: number;
    name: string;
  };
}

export class AlertGroupFullAlert extends ItemGroupWithLabels implements IAlertGroup {
  alerting_group_id: string;
  alertType: AlertType;
  class?: string;
  hw_type?: string;
  subsystem?: string;
  custom_group_id?: string;
  custom_group_label?: string;
  label: string;
  alerts: GetFullAlert[];
  disabled: boolean;
  created_by?: UserDTO;
  group?: {
    group_id: number;
    name: string;
  };
  excludeSubnets?: string[];
  custom_ips?: CustomIp[];
}

export class CreatePredictiveAlertGroupDTO extends CreateAlertGroupBaseDTO<SavePredictiveAlert> {
  alerts: SavePredictiveAlert[];
}
export class CreateAnomalyAlertGroupDTO extends CreateAlertGroupBaseDTO<SaveAnomalyAlert> {
  alerts: SaveAnomalyAlert[];
}
export class CreatePingAlertGroupDTO extends CreateAlertGroupBaseDTO<SavePingAlert> {
  alerts: SavePingAlert[];
  excludeSubnets?: string[];
}
export class PredictiveAlertGroup extends ItemGroupWithLabels implements IAlertGroup {
  alerting_group_id: string;
  alertType: AlertType;
  class?: string;
  hw_type?: string;
  subsystem?: string;
  custom_group_id?: string;
  custom_group_label?: string;
  label: string;
  alerts: GetAnomalyAlert[];
  disabled: boolean;
  created_by?: UserDTO;
  group?: {
    group_id: number;
    name: string;
  };
}
export class AnomalyAlertGroup extends ItemGroupWithLabels implements IAlertGroup {
  alerting_group_id: string;
  alertType: AlertType;
  class?: string;
  hw_type?: string;
  subsystem?: string;
  custom_group_id?: string;
  custom_group_label?: string;
  label: string;
  alerts: GetAnomalyAlert[];
  disabled: boolean;
  created_by?: UserDTO;
  group?: {
    group_id: number;
    name: string;
  };
}
export class PingAlertGroup extends ItemGroupWithLabels implements IAlertGroup {
  alerting_group_id: string;
  alertType: AlertType;
  class?: string;
  hw_type?: string;
  subsystem?: string;
  custom_group_id?: string;
  custom_group_label?: string;
  label: string;
  alerts: GetPingAlert[];
  disabled: boolean;
  created_by?: UserDTO;
  group?: {
    group_id: number;
    name: string;
  };
  excludeSubnets?: string[];
}


// @deprecated
// export class AlertTree {
//   label: string;
//   id: string;
//   alerting_group_type: AlertGroupType;
//   hw_type?: string;
//   alerting_groups: AlertGroup[];
// }

export class AlertingData {
  lastAlertOverride: number;
  url: string;
  hoursInGraphOverride: number;
  width: number;
}

class AlertBase {
  repeat: number;
  exclude_start: number;
  exclude_end: number;
  ignore_start: number;
  ignore_end: number;
  mail_groups: MailGroup[];
  level?: AlertLevel;
  integrations: AlertIntegrations;
  limitGreaterThan?: boolean;
  data?: AlertingData;
}

export class Alert {
  repeat: number;
  exclude_start: number;
  exclude_end: number;
  ignore_start: number;
  ignore_end: number;
  mail_groups: MailGroup[];
  level?: AlertLevel;
  integrations: AlertIntegrations;
  limitGreaterThan?: boolean;
  data?: AlertingData;
  limit: number;
  peak: number;
  alerting_group_id: string;
  alerting_id: string;
  triggered: number;
  detectionMode: DetectionMode;
  sensitivity: number;
  status?: Status;
  property_keys?: string[];
  predictiveModel?: PredictiveModel;
  daysToThreshold?: number;
  runAt?: number;
}

export class AlertItem {
  item_id: string;
  label: string;
  metric: string;
  isActive: boolean;
  alerting_id: string;
  alerting_group_id: string;
  triggered: number;
  value: string;
  level: AlertLevel;
}

export class PartialAlert implements Pick<Alert, 'alerting_id' | 'alerting_group_id' | 'peak' | "limit" | "repeat"> {
  alerting_id: string;
  alerting_group_id: string;
  peak: number;
  limit: number;
  repeat: number;
  metric: string;
  isAlertActive?: boolean;
  activeItemsCount?: number;
}

export class AlertWithAlertItems extends PartialAlert {
  items: AlertItem[];
  level: AlertLevel;
}

export class PartialAlertGroup implements Pick<AlertGroup, 'alerting_group_id' | 'class' | 'hw_type' | 'subsystem' | 'created_by' | 'label' | 'disabled' | 'alertType'> {
  alerting_group_id: string;
  class?: string;
  hw_type?: string;
  subsystem?: string;
  created_by?: UserDTO;
  label: string;
  disabled: boolean;
  alertType: AlertType;
  activeAlertsCount?: number;
}

export class AlertGroupWithActiveItems extends PartialAlertGroup {
  alerts: AlertWithAlertItems[];
}

export class AlertStatus extends PartialAlert {
  isAlertActive: boolean;
  lastCheck: Date;
}
export class AlertWithIds extends AlertBase {
  alerting_group_id: string;
  alerting_id: string;
  triggered: number;
}
export class NormalAlert extends AlertWithIds {
  limit: number;
  peak: number;
}

export class PredictiveAlert extends AlertWithIds {
  predictiveModel: PredictiveModel;
  limit?: number;
  daysToThreshold: number;
  runAt?: number;
}
export class AnomalyAlert extends AlertWithIds {
  detectionMode: DetectionMode;
  sensitivity: number;
}
export class PingAlert extends AlertWithIds {
  peak: number;
}
class SaveAlertBase extends AlertWithIds {
  metric: string;
  integrations: AlertIntegrations & SaveCustomAlertIntegrations & SaveZabbixAlertIntegrations;
}

export class SaveAlert extends SaveAlertBase implements NormalAlert {
  limit: number;
  peak: number;
}

export class SavePredictiveAlert extends SaveAlertBase implements PredictiveAlert {
  predictiveModel: PredictiveModel;
  limit?: number;
  daysToThreshold: number;
  runAt?: number;
}

export class SaveAnomalyAlert extends SaveAlertBase implements AnomalyAlert {
  detectionMode: DetectionMode;
  sensitivity: number;
}

export class SavePingAlert extends SaveAlertBase implements PingAlert {
  peak: number;
}
export class SaveFullAlert extends SaveAlertBase implements Partial<NormalAlert>, Partial<AnomalyAlert> {
  detectionMode?: DetectionMode;
  sensitivity?: number;
  limit?: number;
  peak?: number;
  status?: Status;
}

export class GetAlert extends NormalAlert {
  metric: IMetric;
  integrations: AlertIntegrations & CustomAlertIntegrations & ZabbixAlertIntegrations;
}

export class GetFullAlert extends Alert {
  metric: IMetric;
  integrations: AlertIntegrations & CustomAlertIntegrations & ZabbixAlertIntegrations;
}
// export class CreateAlertDTO extends AlertBase {
//   //item_ids: string[];
//   alerting_group_id: string;
// }

export class PublicAlertGroupsDTO extends BasicResponseDTO {
  data: IAlertGroup[];
}
export class AlertsOnlyResponseDTO extends BasicResponseDTO {
  data: Alert[];
}

export class AlertStatusResponseDTO extends BasicResponseDTO {
  data: AlertStatus;
}

export class AlertGroupStatusResponseDTO extends BasicResponseDTO {
  data: AlertStatus[];
}

export class AlertsResponseDTO extends BasicResponseDTO {
  data: AlertGroup[];
}

export class GetAnomalyAlert extends AnomalyAlert {
  metric: IMetric;
  integrations: AlertIntegrations & CustomAlertIntegrations & ZabbixAlertIntegrations;
}

export class GetPingAlert extends PingAlert {
  metric: IMetric;
  integrations: AlertIntegrations & CustomAlertIntegrations & ZabbixAlertIntegrations;
}

// export class CreateAlertDTO extends AlertBase {
//   //item_ids: string[];
//   alerting_group_id: string;
// }


export class PredictiveAlertsResponseDTO extends BasicResponseDTO {
  data: PredictiveAlertGroup[];
}

export class AnomalyAlertsResponseDTO extends BasicResponseDTO {
  data: AnomalyAlertGroup[];
}

export class PingAlertsResponseDTO extends BasicResponseDTO {
  data: PingAlertGroup[];
}

export class AlertResponseDTO extends BasicResponseDTO {
  data: NormalAlert;
}

export class FullAlertsResponseDTO extends BasicResponseDTO {
  data: AlertGroupFullAlert[];
}

// export class AlertTreeResponseDTO extends BasicResponseDTO {
//   data: AlertTree[];
// }

export class AlertItemsResponseDTO extends BasicResponseDTO {
  data: AlertItem[];
}

export class AlertWithItemsResponseDTO extends BasicResponseDTO {
  data: AlertWithAlertItems;
}

export class AlertGroupWithItemsResponseDTO extends BasicResponseDTO {
  data: AlertGroupWithActiveItems;
}



export class SaveCustomAlertIntegrations {
  alerting_integration_ids: string[];
}

export class CustomAlertIntegrations {
  alerting_integrations: CustomAlertIntegration[];
}

export class CustomAlertIntegration {
  alerting_integration_id: string;
  label: string;
}

export class AlertHistory {
  alerting_history_id: string;
  alerting_group_id: string;
  alerting_group_label: string;
  alerting_group_alert_type: string;
  group_label?: string; // user group
  group_id?: number; // user group id
  metric: IMetric;
  limit: number;
  level: string;
  targets: string[];
  items: OverlimitItem[];
  triggered: string;
  count?: number; // count of items in this history
}

export class AlertHistoryDTO extends BasicResponseDTO {
  data: AlertHistory[];
}

export class AlertActivity {
  alerting_group_id: string;
  alerting_group_label: string;
  alerting_group_alert_type: string;
  level: AlertLevel;
  triggered: number;
  trigger_value: string;
  item_label: string;
  item_id: string;
  item_url: string;
  parent_label: string;
  parent_id: string;
  parent_url: string;
  hw_type: string;
  hw_type_label: string;
  metric: IMetric;
}

export class AlertActivityDTO extends BasicResponseDTO {
  data: AlertActivity[];
}

export class AlertOverlimitItemsDTO extends BasicResponseDTO {
  data: OverlimitItem[];
}

export class SaveAlertingIntegration {
  method: string;
  label: string;
  url: string;
  headers: object;
  body?: object;
  body2?: object;
  body3?: object;
  body4?: object;
  send_ok_integrations: boolean;
  send_per_item_integrations: boolean;
  group_id?: number;
}

export class AlertingIntegration extends SaveAlertingIntegration {
  alerting_integration_id: string;
  user_id?: number;
  group?: {
    group_id: number;
    name: string;
  };

}

export class AlertingIntegrationsDTO extends BasicResponseDTO {
  data: AlertingIntegration[];
}

export class AlertingIntegrationDTO extends BasicResponseDTO {
  data: AlertingIntegration;
}


export class AnomalyCheckBody {
  detectionMode: DetectionMode;
  repeat: number;
  sensitivity: number;
  metric: string;
  group: ItemGroup;
  custom_group_id?: string;
  subsystem?: string;
  hwType?: string;
  className?: string;
}

export class AlertingIntegrationTest {
  message: string;
  success: "ok" | "error" | "warning";
  error?: string;
}

export class AlertingIntegrationTestResponse extends BasicResponseDTO {
  data: AlertingIntegrationTest;
}

export class AlertingDetectionCapabilityBox {
  detectionCapable: boolean;
  box: HtmlTextBox;
}
