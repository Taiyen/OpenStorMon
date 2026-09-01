import { DefaultValue, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { BaseDeviceDescription, BaseDeviceProps, IHostcfgDataDescription, } from "./deviceProps";

export class VeeamProps extends BaseDeviceProps {
  @Required
  host: string = undefined;
  @DefaultValue(1239)
  apiPort: number = 1239;
  @Unrequired
  apiUsername: string;
  @Unrequired
  apiPassword: string;
}

export const VeeamDataDescription: IHostcfgDataDescription = {
  ...BaseDeviceDescription,
  host: {
    required: true,
    type: "string",
  },
  apiPort: {
    required: false,
    type: "number",
    default: 1239
  },
  apiUsername: {
    required: true,
    type: "string",
  },
  apiPassword: {
    required: true,
    type: "string",
  }
}