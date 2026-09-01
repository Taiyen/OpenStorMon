import { DefaultValue, EnumType, Required } from "@resolve/hostcfg.metadata";
import { BaseDeviceProps } from "./deviceProps";
import { PROTO } from "./hostcfgData.types";

export class HPEiLOProps extends BaseDeviceProps {
  @Required
  host: string = undefined;
  @Required
  @DefaultValue(PROTO.HTTPS)
  @EnumType(PROTO)
  protocol = PROTO.HTTPS;
  @Required
  username: string = undefined;
  @Required
  password: string = undefined;
}
