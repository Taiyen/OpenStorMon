import { Required } from "@resolve/hostcfg.metadata";
import { ProtoRestDeviceProps } from "./deviceProps";

export class HPEOneViewDeviceProps extends ProtoRestDeviceProps {
  @Required
  domain: string = undefined;
}
