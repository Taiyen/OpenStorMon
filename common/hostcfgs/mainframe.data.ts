import { DefaultValue, Required } from "@resolve/hostcfg.metadata";
import { ProtoPortBaseDevice } from "./deviceProps";

export class MainframeProps extends ProtoPortBaseDevice {
  @Required
  host: string = undefined;
  @Required
  username: string = undefined;
  @Required
  password: string = undefined;
  @Required
  @DefaultValue(6794)
  port: number = 6794;
}