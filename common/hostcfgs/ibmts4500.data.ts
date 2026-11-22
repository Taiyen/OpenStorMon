import { DefaultValue, Required } from "@resolve/hostcfg.metadata";
import { BaseDeviceDescription, BaseDeviceProps, IHostcfgDataDescription, } from "./deviceProps";

export class TS4500Props extends BaseDeviceProps {
  @Required
  host: string = undefined;
  @Required
  @DefaultValue(443)
  apiPort: number = 443;
  @Required
  apiUsername: string = undefined;
  @Required
  apiPassword: string = undefined;
}

export const TS4500DataDescription: IHostcfgDataDescription = {
  ...BaseDeviceDescription,
  host: {
    required: true,
    type: "string",
  },
  apiPort: {
    required: true,
    type: "number",
    default: 443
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