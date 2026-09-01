export interface TargetDestinationDTO {
  destination: string;   // Target destination (IP or hostname)
  port: number;          // Destination port
  token: string;         // Authentication token for the destinatio
  data: HostCfgDataDTO;  // Host configuration data to send to the dstination
}

export interface HostCfgDataDTO {
  hostcfg_id?: string;   // Host configuration ID
  hostalias?: string;    // Host alias
  device?: string;       // Device type
  node1Host?: string;    // First node in case of two-node setup
  node2Host?: string;    // Second node in case of two-node setup
  apiHost?: string;      // API host
  snmpHost?: string;     // SNMP host
  hosts?: string[];      // List of hosts
  microservice?: string; // hw_type
}

export interface MicroserviceTaskDataDTO {
  jwt: string;                           // JWt token
  task: string;                          // Task type ('fetch', 'conf', 'test', etc.)
  data: HostCfgDataDTO;                  // Host configuration data
  destinations?: TargetDestinationDTO[]; // Optional destinations for forwarding data
  mode?: 'oneway' | 'twoway';            // Communication mode: oneway or twoway
}

export class MicroserviceTaskDataDTO {
  constructor(
    public jwt: string,
    public task: string,
    public data: HostCfgDataDTO,
    public destinations?: TargetDestinationDTO[],
    public mode?: 'oneway' | 'twoway', // Communication mode: oneway or twoway
  ) { }
}

// TODO is valid function? is hostcfg,alias, hwtype, etc?
