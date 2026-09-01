import { GetAlert, SaveCustomAlertIntegrations } from "./alerting.dto";
import { BasicResponseDTO } from "./basicResponse.dto";
import { ItemGroup } from "./customGroup.dto";
import { AlertIntegrations } from "./elements/alert.elements";
import { MailGroup } from "./mailGroup.dto";
import { SaveZabbixAlertIntegrations } from "./zabbix.dto";

export class DeviceGroupHwAlertingDTO {
  device_group_id: string;
  label: string;
  class: string;
  hw_type: string;
  enabled: boolean;
  user_id: number;
  group_id?: number;
  mail_groups: number[] | null;
  integrations: AlertIntegrations;
  include_mirrors?: boolean;
  include_snapshots?: boolean;
}

export class UpdateDeviceGroupHwAlertingBody extends DeviceGroupHwAlertingDTO {
  regex?: string[] | null;
  items?: string[];
  exclude_items?: string[] | null;
  exclude_regex?: string[] | null;
  integrations: AlertIntegrations & SaveCustomAlertIntegrations & SaveZabbixAlertIntegrations;
}

export interface CreateDeviceGroupHwAlertingBody {
  class: string;
  hw_type: string;
  label: string;
  enabled: boolean;
  group_id?: number;
  regex?: string[] | null;
  items?: string[] | null;
  exclude_items?: string[] | null;
  exclude_regex?: string[] | null;
  mail_groups: number[];
  integrations: AlertIntegrations & SaveCustomAlertIntegrations & SaveZabbixAlertIntegrations;
}

// deprecated
export interface DeviceGroupHwAlerting {
  device_group_id: string;
  label: string;
  class: string;
  hw_type: string;
  enabled: boolean;
  user_id: number;
  mail_groups: number[];
}

export class DeviceGroup {
  device_group_id: string;
  label: string;
  class: string;
  hw_type: string;
  subsystem?: string;
  regex?: string[] | null;
  items?: DeviceGroupObjectItems[];
  exclude_items?: DeviceGroupObjectItems[] | null;
  exclude_regex?: string[] | null;
  enabled: boolean;
  include_mirrors?: boolean;
  include_snapshots?: boolean;
  mailGroups: MailGroup[];
  integrations: GetAlert['integrations'];
  created_by?: { user_id: number; username: string };
  group?: {
    group_id: number;
    name: string;
  };

}

export class DeviceGroupsResponseDTO extends BasicResponseDTO {
  data?: DeviceGroup[];
}

export class DeviceGroupResponseDTO extends BasicResponseDTO {
  data?: DeviceGroup;
}

export class DeviceGroupSave extends ItemGroup {
  enabled: boolean;
  mailGroupIds: number[];
}

export interface DeviceGroupObjectItems {
  item_id: string,
  label: string;
  hw_type: string;
  className: string;
}

export interface DeviceGroupObjectItemsDTO extends BasicResponseDTO {
  data?: DeviceGroupObjectItems[];
}


