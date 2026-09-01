import { Required, Unrequired } from "@resolve/hostcfg.metadata";
import { BaseDeviceDescription, BaseDeviceProps, IHostcfgDataDescription, OldDeviceProps } from "./deviceProps";

export class VnxProps extends BaseDeviceProps {
    @Required
    spaHost: string = undefined;
    @Unrequired
    spbHost: string = undefined;
}

export class VnxPropsOld extends OldDeviceProps {
    host1: string;
    host2: string;
}

export const VnxDataDescription: IHostcfgDataDescription = {
    ...BaseDeviceDescription,
    spaHost: {
        required: true,
        type: "string",
    },
    spbHost: {
        required: false,
        type: "string",
    }
}