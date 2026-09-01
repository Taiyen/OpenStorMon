import { DefaultValue, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { BaseDeviceDescription, BaseDeviceProps, IHostcfgDataDescription } from "./deviceProps";

/**
 * FortiGate next-generation firewall (LAN class, FortiOS 7.0+ REST API).
 *
 * Supports two authentication modes selected via `authType`:
 *  - `token`   (recommended): Bearer API token from a REST API Admin profile.
 *  - `session` (fallback):    username + password against `/logincheck`.
 *
 * Token mode is stateless and does not consume a FortiGate admin session
 * slot. Session mode performs a login that reserves a slot in the device
 * admin pool (default 8) and MUST issue `POST /logout` in the FetchTask
 * `finally` block. Cross-field validation is enforced in TestTask /
 * FetchTask because the requirement is conditional on `authType`.
 */
export class FortigateProps extends BaseDeviceProps {
  @Required
  host: string = undefined;

  @DefaultValue(443)
  port: number = 443;

  // Authentication mode selector. 'token' is the recommended default.
  @DefaultValue('token')
  authType: 'token' | 'session' = 'token';

  // Token mode credential (used when authType === 'token').
  @Unrequired
  apiToken: string;

  // Session mode credentials (used when authType === 'session').
  @Unrequired
  apiUsername: string;

  @Unrequired
  apiPassword: string;
}

export const FortigateDataDescription: IHostcfgDataDescription = {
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
    default: "token",
    possibleValues: ["token", "session"],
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
  },
};
