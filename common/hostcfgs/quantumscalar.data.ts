import { DefaultValue, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { BaseDeviceDescription, BaseDeviceProps, IHostcfgDataDescription, } from "./deviceProps";

export class QuantumScalarProps extends BaseDeviceProps {
  @Required
  host: string = undefined;
  @DefaultValue(443)
  apiPort: number = 443;
  @Unrequired
  apiUsername: string;
  @Unrequired
  apiPassword: string;
}

export const QuantumScalarDataDescription: IHostcfgDataDescription = {
  ...BaseDeviceDescription,
  host: {
    required: true,
    type: "string",
  },
  apiPort: {
    required: false,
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