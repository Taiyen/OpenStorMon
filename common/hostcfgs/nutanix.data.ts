import { DefaultValue, EnumType, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { AuthBaseDescription, AuthBaseProps, IHostcfgDataDescription } from "./deviceProps";
import { PROTO } from "./hostcfgData.types";

enum ApiType {
  'Prism Element (API v1)' = 'element_old', 'Prism Element (API v2)' = 'element', 'Prism Central (API v3)' = 'central', 'Prism Central (API v4)' = 'central_v4'
}

export class NutanixProps extends AuthBaseProps {
  @Required
  host: string = undefined;
  @Required
  @EnumType(ApiType)
  @DefaultValue(ApiType["Prism Element (API v2)"])
  type: ApiType = ApiType["Prism Element (API v2)"];
  @Unrequired
  licType: string = undefined;
}

export const NutanixDataDescription: IHostcfgDataDescription = {
  ...AuthBaseDescription,
  host: {
    required: true,
    type: "string",
  },
  protocol: {
    required: true,
    type: "string",
    possibleValues: Object.keys(PROTO).map(key => PROTO[key])
  },
  type: {
    required: true,
    type: "string",
    possibleValues: Object.keys(ApiType).map(key => ApiType[key]),
    description: "'Prism Element (API v1)' = 'element_old', 'Prism Element (API v2)' = 'element', 'Prism Central (API v3)' = 'central', 'Prism Central (API v4)' = 'central_v4'"
  }
}