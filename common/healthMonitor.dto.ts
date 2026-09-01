export type ServiceStatus = 'up' | 'down';

export class HealthServiceStatus {
  status: ServiceStatus;
  message?: string;
}

export class HealthStatusResponse {
  statusCode?: number;
  message?: string;
  error?: string;
  status: 'ok' | 'error';
  info?: Record<string, HealthServiceStatus>;
  details: Record<string, HealthServiceStatus>;
}

export class HealthMonitorEmail {
  mail_group_id: number;
  _mail_group: {
    mail_group_id: number;
    label: string;
    mails: string[];
    user_id: number;
    send_ok: boolean;
  };
}

export class HealthMailGroupsResponseDTO {
  data: HealthMonitorEmail[];
}

export class MailGroupsPayload {
  mail_groups: number[];
}

export class MailGroupIdArrayDTO {
  data: number[];
}

export class HealthMonitorSettings {
  send_to_admins: boolean;
  send_to_groups: boolean;
  filesystem_threshold: number;
}