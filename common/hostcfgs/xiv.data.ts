import { Required } from "@resolve/hostcfg.metadata";
import { BaseDeviceDescription, BaseDeviceProps, IHostcfgDataDescription, OldApiAuthDeviceProps } from "./deviceProps";

export class XivProps extends BaseDeviceProps {
    @Required
    host: string = undefined;
    @Required
    storageUsername: string = undefined;
    @Required
    password: string = undefined;
}

export class XivPropsOld extends OldApiAuthDeviceProps { }

export const XivDataDescription: IHostcfgDataDescription = {
    ...BaseDeviceDescription,
    host: {
        required: true,
        type: "string",
    },
    storageUsername: {
        required: true,
        type: "string",
    },
    password: {
        required: true,
        type: "string",
    }
}