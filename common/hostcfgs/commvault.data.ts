import { DefaultValue, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { BaseDeviceDescription, BaseDeviceProps, IHostcfgDataDescription } from "./deviceProps";

export class CommvaultProps extends BaseDeviceProps {
  @Required
  host: string = undefined;

  @DefaultValue('username_password')
  authType: 'token' | 'username_password' = 'username_password';

  @DefaultValue('on_premises')
  deploymentType: 'saas' | 'on_premises' = 'on_premises';

  @Unrequired
  apiToken: string;

  @Unrequired
  apiUsername: string;

  @Unrequired
  apiPassword: string;
}

export const CommvaultDataDescription: IHostcfgDataDescription = {
  ...BaseDeviceDescription,
  host: {
    required: true,
    type: "string",
  },
  authType: {
    required: false,
    type: "string",
    default: "username_password"
  },
  deploymentType: {
    required: false,
    type: "string",
    default: "on_premises"
  },
  apiToken: {
    required: false,
    type: "string",
  },
  apiUsername: {
    required: false,
    type: "string",
  },
  apiPassword: {
    required: false,
    type: "string",
  }
}

