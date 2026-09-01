// Commvault API Types and Definitions

export interface CommvaultProps {
  hostcfg_id: string;
  hostalias: string;
  host: string;
  authType: 'token' | 'username_password';
  deploymentType: 'saas' | 'on_premises';
  apiToken?: string;
  apiUsername?: string;
  apiPassword?: string;
  microservice: string;
  hw_type?: string;
  debug: string;
  fetch: string;
}

export interface TaskInfo {
  jwt: string;
  task: string;
  data: CommvaultProps;
}

// Authentication response types
export interface AuthHeaders {
  headerName: string;
  headerValue: string;
}

export interface SaaSLoginResponse {
  data: {
    authToken: string;
  };
  error?: {
    errorCode: number;
    errorMessage: string;
  };
}

export interface CustomerManagedLoginResponse {
  token: string;
  userName: string;
  userGUID: string;
  smtpAddress: string;
  isAccountLocked: boolean;
  forcePasswordChange: boolean;
  loginAttempts: number;
  remainingLockTime: number;
  ccn: number;
  capability: number;
  providerType: number;
  aliasName: string;
  ownerOrganization: {
    providerId: number;
    providerDomainName: string;
  };
  providerOrganization: {
    providerId: number;
    providerDomainName: string;
  };
  company: {
    providerId: number;
    providerDomainName: string;
  };
  errList: Array<{
    errLogMessage: string;
  }>;
}

