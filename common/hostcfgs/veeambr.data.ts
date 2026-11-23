import { DefaultValue, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { BaseDeviceDescription, BaseDeviceProps, IHostcfgDataDescription } from "./deviceProps";

/**
 * VeeamBR (Veeam B&R 13) Device Properties
 * Uses OAuth 2.0 with Resource Owner Password Credentials grant
 */
export class VeeamBRProps extends BaseDeviceProps {
  @Required
  host: string = undefined;

  @Unrequired
  @DefaultValue(9419)
  apiPort: number = 9419;

  @Required
  apiUsername: string = undefined;

  @Required
  apiPassword: string = undefined;
}

export const VeeamBRDataDescription: IHostcfgDataDescription = {
  ...BaseDeviceDescription,
  host: {
    required: true,
    type: "string",
  },
  apiPort: {
    required: false,
    type: "number",
    default: 9419
  },
  apiUsername: {
    required: true,
    type: "string",
  },
  apiPassword: {
    required: true,
    type: "string",
  }
};
