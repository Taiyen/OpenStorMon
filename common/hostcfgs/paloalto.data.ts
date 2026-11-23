import { DefaultValue, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { BaseDeviceDescription, BaseDeviceProps, IHostcfgDataDescription } from "./deviceProps";

export class PaloAltoProps extends BaseDeviceProps {
  @Required
  host: string = undefined;

  @DefaultValue(443)
  port: number = 443;

  @DefaultValue('api_key')
  authType: 'api_key' | 'credentials' = 'api_key';

  @Unrequired
  apiKey: string = undefined;

  @Unrequired
  apiUsername: string = undefined;

  @Unrequired
  apiPassword: string = undefined;
}

export const PaloAltoDataDescription: IHostcfgDataDescription = {
  ...BaseDeviceDescription,
  host: {
    required: true,
    type: "string",
  },
  port: {
    required: false,
    type: "number",
    default: 443,
  },
  authType: {
    required: false,
    type: "string",
    default: "api_key",
    possibleValues: ["api_key", "credentials"],
  },
  apiKey: {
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
  },
};
