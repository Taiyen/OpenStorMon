import { Unrequired } from "@resolve/hostcfg.metadata";
import { ServerSPDeviceProps } from "./deviceProps";

export class DellOmeDeviceProps extends ServerSPDeviceProps {
  @Unrequired
  collectMetricService: boolean = false;
}
