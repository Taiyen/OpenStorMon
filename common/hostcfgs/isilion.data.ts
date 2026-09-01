import { DefaultValue, Required } from "@resolve/hostcfg.metadata";
import { RestDeviceProps } from "./deviceProps";

export class IsilonProps extends RestDeviceProps {
    @Required
    @DefaultValue(8080)
    apiPort: number = 8080;
}