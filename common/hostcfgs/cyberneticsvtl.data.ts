import { DefaultValue, EnumType, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { BaseDeviceDescription, BaseDeviceProps, IHostcfgDataDescription } from "./deviceProps";
import { PROTO } from "./hostcfgData.types";

export class CyberneticsVtlProps extends BaseDeviceProps {
  @Required
  host: string = undefined;

  @DefaultValue(PROTO.HTTPS)
  @EnumType(PROTO)
  proto: PROTO = PROTO.HTTPS;

  @DefaultValue(443)
  apiPort: number = 443;

  // The VTL OpenAPI server URL is `/api`. An explicit empty value still
  // remains possible for an installation that deliberately strips this path
  // in a reverse proxy.
  @DefaultValue("/api")
  @Unrequired
  apiPrefix: string = "/api";

  @DefaultValue(false)
  isToken: boolean = false;

  @Unrequired
  apiToken: string;

  @Unrequired
  apiUsername: string;

  @Unrequired
  apiPassword: string;
}

export const CyberneticsVtlDataDescription: IHostcfgDataDescription = {
  ...BaseDeviceDescription,
  host: {
    required: true,
    type: "string",
  },
  proto: {
    required: false,
    type: "string",
    default: PROTO.HTTPS,
    possibleValues: Object.keys(PROTO).map(key => PROTO[key])
  },
  apiPort: {
    required: false,
    type: "number",
    default: 443
  },
  apiPrefix: {
    required: false,
    type: "string",
    default: "/api"
  },
  isToken: {
    required: false,
    type: "boolean",
    default: false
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
};
