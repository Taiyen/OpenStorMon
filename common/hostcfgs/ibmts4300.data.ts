import { DefaultValue, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { BaseDeviceDescription, BaseDeviceProps, IHostcfgDataDescription, } from "./deviceProps";

export class TS4300Props extends BaseDeviceProps {
  @Required
  host: string = undefined;
  @DefaultValue(3031)
  apiPort: number = 3031;
  @Unrequired
  apiUsername: string;
  @Unrequired
  apiPassword: string;
}

export const TS4300DataDescription: IHostcfgDataDescription = {
  ...BaseDeviceDescription,
  host: {
    required: true,
    type: "string",
  },
  apiPort: {
    required: false,
    type: "number",
    default: 3031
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