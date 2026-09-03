import { SettingsItem } from '@dto/settings.dto';
import { BasicResponseDTO } from './basicResponse.dto';

export class BackendService {
  label: string;
  microservice: string;
  active: boolean;
  version: string;
  script?: string;
  pid?: number;
  monitor?: {
    memory_byte: number;
    cpu_percent: number;
  };
  debug?: boolean;
}

interface Tables {
  total: number;
  hw_types: Record<string, {
    total: number;
    subsystems: Record<string, {
      total: number;
      tables: Record<string, number>;
    }>;
  }>;
}

export class ILicenseTechnology {
  technology: string;
  expirationDate: string;
  limit: number;
}

export class BackendDTO {
  backend: {
    free: boolean;
    version: string;
    node_version: string;
    welcome_message: Record<
      Extract<keyof SettingsItem, 'GLOB_WELCOME_MESSAGE' | 'GLOB_WELCOME_MESSAGE_POSITION' | 'GLOB_WELCOME_MESSAGE_ENABLED'>,
      string | null | boolean
    >;
    demo?: boolean;
    production?: boolean;
    docker?: boolean;
    appliance?: string;
    premium?: {
      subject?: string;
      subjectId?: string;
      valid: boolean;
      expirationDate?: string;
      technologies: ILicenseTechnology[];
      isTrial?: boolean;
      edition?: 'openstormon' | 'upstream';
      officialSupport?: boolean;
    },
    limits?: HostcfgLimits;
    cert?: {
      crt: string;
      key: string;
      validTo?: string;
    };
    firstLogin?: boolean;
    isSSO?: boolean;
    instance_label?: string;
  };
  database: {
    server: string;
    port: number;
    database: string;
    version: string;
    edition: string;
    tables?: Tables;
  };
}

export class DeviceHwType {
  exceeded?: boolean;
  label: string;
  subsystems: {
    [subsystem: string]: {
      label: string;
      quantity: number;
    };
  };
}

export class DeviceClass {
  label: string;
  exceeded?: boolean;
  hw_types: {
    [hw_type: string]: DeviceHwType;
  };
}

export class Devices {
  [_class: string]: DeviceClass;
}

export class SoftLimit {
  limit: number;
  exceeded: boolean;
  subsystem: string;
}

export class AgentLimit {
  limit: number;
  exceeded: boolean;
}

export class HostcfgLimits {
  [_class: string]: {
    limit?: number; // limit per class
    softLimit?: SoftLimit,
    hwTypes?: Record<string, {
      limit?: number; // limit per hw_type
      softLimit?: SoftLimit,
      types?: Record<string, number>; // limit per type
      agentLimits?: AgentLimit,
      freeLimit?: boolean; // indicates if the limit is a free limit, removed when license is uploaded
    }>;
  };
}

export class LicenseLimit {
  technology: string;
  label: string;
  limit: number;
  publicAPI: boolean;
  subsystem: string;
  expiration: string;
  expired: boolean;
  exceeded?: boolean;
  actual?: number;
}

export class Limit extends LicenseLimit {
  licensed: boolean;
}

export class BackendServiceResponseDTO extends BasicResponseDTO {
  data: BackendService;
}

export class BackendServicesResponseDTO extends BasicResponseDTO {
  data: BackendService[];
}

export class BackendResponseDTO extends BasicResponseDTO {
  data: BackendDTO;
}

export class DevicesResponseDTO extends BasicResponseDTO {
  data: Devices;
}

export class ServicesResponseDTO extends BasicResponseDTO {
  data: BackendService[];
}

export class TablesResponseDTO extends BasicResponseDTO {
  data: Tables;
}

export class HostcfgLimitsResponseDTO extends BasicResponseDTO {
  data: HostcfgLimits;
}

export class LicenseLimitsResponseDTO extends BasicResponseDTO {
  data: LicenseLimit[];
}

export class LimitsResponseDTO extends BasicResponseDTO {
  data: Limit[];
}
