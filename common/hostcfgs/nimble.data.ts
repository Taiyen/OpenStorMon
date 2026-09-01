import { Required } from "@resolve/hostcfg.metadata";
import { ExtensiveSshDeviceDescription, ExtensiveSshDeviceProps, IHostcfgDataDescription, OldSshDeviceProps } from "./deviceProps";

export class NimbleProps extends ExtensiveSshDeviceProps {
    @Required
    arrayName: string = undefined;
}
export class NimblePropsOld extends OldSshDeviceProps {
    "array-name": string;
}

export const NimbleDataDescription: IHostcfgDataDescription = {
    ...ExtensiveSshDeviceDescription,
    arrayName: {
        required: true,
        type: "string",
    },
}