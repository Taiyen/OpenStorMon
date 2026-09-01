import { Required, Unrequired } from "@resolve/hostcfg.metadata";
import { INodes12, TokenRestDeviceProps } from "./deviceProps";

export class HNASProps extends TokenRestDeviceProps implements INodes12 {
  @Required
  node1Host: string = undefined;
  @Unrequired
  node2Host: string = undefined;
}
