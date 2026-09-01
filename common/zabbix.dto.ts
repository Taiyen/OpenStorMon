import { BasicResponseDTO } from "./basicResponse.dto";

export class SaveZabbixIntegration {
  label: string;
  zabbix_server: string;
  zabbix_port: number;
  zabbix_host: string;
  zabbix_key: string;
  zabbix_msg?: string;
  send_ok_integrations: boolean;
  send_per_item_integrations: boolean;
  group_id: number;
}

export class ZabbixIntegration extends SaveZabbixIntegration {
  zabbix_integration_id: string;
  user_id?: number;
  group?: {
    group_id: number;
    name: string;
  };

}

export class ZabbixIntegrationDTO extends BasicResponseDTO {
   data: ZabbixIntegration;
}

export class SaveZabbixAlertIntegrations {
  zabbix_integration_ids: string[];
}

export class ZabbixIntegrationsDTO extends BasicResponseDTO {
  data: ZabbixIntegration[];
}

export class ZabbixAlertIntegrations {
  zabbix_integrations: ZabbixAlertIntegration[]
}

export class ZabbixAlertIntegration {
  zabbix_integration_id: string;
  label: string;
}