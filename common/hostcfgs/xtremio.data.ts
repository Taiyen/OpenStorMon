import { Required } from "@resolve/hostcfg.metadata";
import { IHostcfgDataDescription, OldRestDeviceProps, RestDeviceDescription, RestDeviceProps } from "./deviceProps";

export class XtremioProps extends RestDeviceProps {
    @Required
    cluster: string = undefined;
}

export class XtremioPropsOld extends OldRestDeviceProps {
    "cluster-name": string;
}

export const XtremioDataDescription: IHostcfgDataDescription = {
    cluster: {
        required: true,
        type: "string",
    },
    ...RestDeviceDescription
}