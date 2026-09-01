import { DefaultValue, Required } from "@resolve/hostcfg.metadata";
import { RestDeviceProps } from "./deviceProps";

export class EseriesProps extends RestDeviceProps {
    @Required
    @DefaultValue(443)
    apiPort: number = 443;
}