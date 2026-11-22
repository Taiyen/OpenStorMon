import { DefaultValue, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { RestDeviceProps } from "./deviceProps";

export class EseriesProps extends RestDeviceProps {
    @Required
    @DefaultValue(443)
    apiPort: number = 443;

    @Unrequired
    apiHost2: string = undefined;
}