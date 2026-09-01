import { Required, Unrequired } from "@resolve/hostcfg.metadata";
import { IHostcfgDataDescription, SnmpStorageDeviceDescription, SnmpStorageDeviceProps } from "./deviceProps";

export class VtrakProps extends SnmpStorageDeviceProps {
    @Required
    node1Host: string = undefined;
    @Unrequired
    node2Host: string = undefined;
}

export const VtrakDataDescription: IHostcfgDataDescription = {
    ...SnmpStorageDeviceDescription
}