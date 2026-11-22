import { DefaultValue, Required } from "@resolve/hostcfg.metadata";
import { ServerSPDeviceProps } from "./deviceProps";

export class HPEOneViewDeviceProps extends ServerSPDeviceProps {
  @Required
  @DefaultValue("Local")
  domain: string = undefined;
}
