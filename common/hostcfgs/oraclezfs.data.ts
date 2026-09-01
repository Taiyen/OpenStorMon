import { Required, Unrequired } from "@resolve/hostcfg.metadata";
import { INodes12, RestDeviceProps } from "./deviceProps";

export class OracleZfsProps extends RestDeviceProps implements INodes12 {
  @Required
  node1Host: string = undefined;
  @Unrequired
  node2Host: string = undefined;
}
