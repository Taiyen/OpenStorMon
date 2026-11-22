import { DefaultValue, Required } from "@resolve/hostcfg.metadata";
import { BaseDeviceDescription, BaseDeviceProps, IHostcfgDataDescription, } from "./deviceProps";

export class VeeamProps extends BaseDeviceProps {
  @Required
  host: string = undefined;
  @Required
  @DefaultValue(1239)
  apiPort: number = 1239;
  @Required
  apiUsername: string = undefined;
  @Required
  apiPassword: string = undefined;
}

export const VeeamDataDescription: IHostcfgDataDescription = {
  ...BaseDeviceDescription,
  host: {
    required: true,
    type: "string",
  },
  apiPort: {
    required: true,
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