import { Required } from "@resolve/hostcfg.metadata";
import { IHostcfgDataDescription, RestDeviceDescription, RestDeviceProps } from "./deviceProps";

export class CompellentDeviceProps extends RestDeviceProps {
    @Required
    storageName: string = undefined;
}

export const CompellentDataDescription: IHostcfgDataDescription = {
    storageName: {
        required: true,
        type: "string",
    },
    ...RestDeviceDescription
}