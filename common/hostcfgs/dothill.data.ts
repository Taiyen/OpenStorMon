import { DefaultValue, EnumType, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { AuthBaseDescription, AuthBaseProps, BaseDeviceProps, IHostcfgDataDescription, INodes12, OldApiAuthDeviceProps } from "./deviceProps";
import { PROTO } from "./hostcfgData.types";

export enum SmiWbi {
  'SMI-S' = 'SMI', 'WBI API' = 'WBI'
}

export class DothillProps extends BaseDeviceProps implements INodes12, Omit<AuthBaseProps, "protocol" | "host" | "port"> {
  @Required
  node1Host: string = undefined;
  @Unrequired
  node2Host: string = undefined;
  @Required
  @DefaultValue(PROTO.HTTPS)
  @EnumType(PROTO)
  proto: PROTO = PROTO.HTTPS;
  @Required
  @DefaultValue("WBI")
  @EnumType(SmiWbi)
  interface: string = 'WBI';
  @Required
  username: string = undefined;
  @Required
  password: string = undefined;
}

export class DothillOldProps extends OldApiAuthDeviceProps {
  host1: string;
  host2: string;
  radio: string;
}

export const DothillDataDescription: IHostcfgDataDescription = {
  node1Host: {
    required: true,
    type: "string",
  },
  node2Host: {
    required: false,
    type: "string",
  },
  proto: {
    required: false,
    type: "string",
    default: "https",
    possibleValues: Object.keys(PROTO).map(k => PROTO[k])
  },
  interface: {
    required: false,
    type: "string",
    default: "WBI",
    possibleValues: Object.keys(SmiWbi).map(k => SmiWbi[k])
  },
  ...AuthBaseDescription
}