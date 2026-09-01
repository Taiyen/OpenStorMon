import { DefaultValue, EnumType, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { BaseDeviceDescription, BaseDeviceProps, IHostcfgDataDescription, OldDeviceProps } from "./deviceProps";

export enum Par3Radio {
  CLI = 'cli', WSAPI = 'wsapi', SSH = 'ssh'
}

export class Par3Props extends BaseDeviceProps {
  @Required
  host: string = undefined;
  @Unrequired
  sshUsername: string = undefined;
  @Unrequired
  sshKeyFile: string = undefined;
  @DefaultValue(22)
  sshPort: number = 22;
  @DefaultValue(8080)
  apiPort: number = 8080;
  @Unrequired
  apiUsername: string = undefined;
  @Unrequired
  apiPassword: string = undefined;
  // @Unrequired
  // volumeCapacityHistory: boolean;
  @Required
  @DefaultValue(Par3Radio.WSAPI)
  @EnumType(Par3Radio)
  cliApiSshRadio: Par3Radio;
  @Unrequired
  cliDir: string = '/opt/hp_3par_cli/bin';
  @Unrequired
  cliUsername: string = undefined;
  @Unrequired
  cliPassword: string = undefined;
}

export enum Par3OldRadio {
  REST = "3par-rest-api",
  SSH = "3par-ssh",
  CLI = "3par-cli"
}

export class Par3PropsOld extends OldDeviceProps {
  "api-port": string;
  "api-user": string;
  volume_capacity: boolean;
  auth_ssh: boolean;
  "ssh-key-id": string;
  "ssh-user": string;
  "ssh-port": string;
  "clidir-gui": string;
  radio: Par3OldRadio;
  "api-password": string;
}

export const Par3DataDescription: IHostcfgDataDescription = {
  ...BaseDeviceDescription,
  host: {
    required: true,
    type: "string",
  },
  apiPort: {
    required: false,
    type: "number",
    default: 8080
  },
  apiUsername: {
    required: true,
    type: "string",
  },
  apiPassword: {
    required: true,
    type: "string",
  },
  volumeCapacityHistory: {
    required: false,
    type: "boolean",
    default: false
  }
}