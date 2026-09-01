import { Required } from "@resolve/hostcfg.metadata";
import { IHostcfgDataDescription, OldRestDeviceProps, RestDeviceDescription, RestDeviceProps } from "./deviceProps";

export class VmaxProps extends RestDeviceProps {
    @Required
    symmetrix: string = undefined;
}

export class VmaxPropsOld extends OldRestDeviceProps {
    "symmetrix-id": string;
}

export const VmaxDataDescription: IHostcfgDataDescription = {
    symmetrix: {
        required: true,
        type: "string",
    },
    ...RestDeviceDescription
}