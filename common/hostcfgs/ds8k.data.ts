import { Required, Unrequired } from "@resolve/hostcfg.metadata";
import { IHostcfgDataDescription, OldDeviceProps, PortBaseDeviceDescription, PortBaseDeviceProps } from "./deviceProps";

export class Ds8kProps extends PortBaseDeviceProps {
    @Required
    hmc1: string = undefined;
    @Unrequired
    hmc2: string = undefined;
    @Required
    apiUsername: string = undefined;
    @Unrequired
    devid: string = undefined;
    @Unrequired
    dscliPath: string = undefined;
}

export class Ds8kPropsOld extends OldDeviceProps {
    host1: string;
    host2: string;
    devid: string;
    "dscli-path": string;
}

export const Ds8kDataDescription: IHostcfgDataDescription = {
    ...PortBaseDeviceDescription,
    hmc1: {
        required: true,
        type: "string",
    },
    hmc2: {
        required: false,
        type: "string",
    },
    apiUsername: {
        required: true,
        type: "string",
    },
    devid: {
        required: false,
        type: "string",
    },
    dscliPath: {
        required: false,
        type: "string",
    }
}