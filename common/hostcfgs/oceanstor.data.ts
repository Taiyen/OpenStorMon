import { DefaultValue, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { RestDeviceProps } from "./deviceProps";

export class OceanstorProps extends RestDeviceProps {
    @Required
    node1Host: string = undefined;
    @Unrequired
    node2Host: string = undefined;
    @Required
    @DefaultValue(0)
    userType: number = 0;
}
