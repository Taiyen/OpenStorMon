import { DefaultValue, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { IHostcfgDataDescription, OldDeviceProps, ProtoPortBaseDevice, ProtoPortBaseDeviceDescription } from "./deviceProps";

export class PowerProps extends ProtoPortBaseDevice {
    @Required
    username: string = undefined;
    @Required
    host: string = undefined;
    @Required
    dual_hmc: boolean = undefined;
    @Unrequired
    second_host: string = undefined;
    @Required
    password: string = undefined;
    @Unrequired
    clientID: string = undefined;
    @Unrequired
    secret: string = undefined;
    @Unrequired
    proxyUrl: string = undefined;
    @Unrequired
    proxyUser: string = undefined;
    @Unrequired
    proxyPassword: string = undefined;
    @Required
    @DefaultValue(443)
    port: number = 443;
}

export class PowerPropsOld extends OldDeviceProps {
    second_host: string;
    dual_hmc: boolean;
}

export const PowerDataDescription: IHostcfgDataDescription = {
    ...ProtoPortBaseDeviceDescription,
    host: {
        required: true,
        type: "string",
    },
    second_host: {
        required: false,
        type: "string",
    },
    dual_hmc: {
        required: true,
        type: "boolean",
        default: false
    },
    username: {
        required: true,
        type: "string",
    },
    password: {
        required: true,
        type: "string",
    },
    proxyUrl: {
        required: false,
        type: "string",
    },
    proxyUser: {
        required: false,
        type: "string",
    },
    proxyPassword: {
        required: false,
        type: "string",
    },
};