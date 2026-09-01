import { DefaultValue, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { BaseDeviceDescription, BaseDeviceProps, IHostcfgDataDescription } from "./deviceProps";

/**
 * Morpheus CMP appliance (Virtualization class, OAuth2 API).
 */
export class MorpheusProps extends BaseDeviceProps {
  @Required
  host: string = undefined;

  @DefaultValue(443)
  apiPort: number = 443;

  /** Mirrors apiPort for platform helpers that read `port`. */
  @DefaultValue(443)
  port: number = 443;

  @Unrequired
  apiUsername: string;

  @Unrequired
  apiPassword: string;
}

export const MorpheusDataDescription: IHostcfgDataDescription = {
  ...BaseDeviceDescription,
  host: {
    required: true,
    type: "string",
  },
  apiPort: {
    required: false,
    type: "number",
    default: 443,
  },
  port: {
    required: false,
    type: "number",
    default: 443,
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
