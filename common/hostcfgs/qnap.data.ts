import { Required } from "@resolve/hostcfg.metadata";
import { ExtensiveSshDeviceDescription, ExtensiveSshDeviceProps, IHostcfgDataDescription, OldSshDeviceProps } from "./deviceProps";

export class QnapProps extends ExtensiveSshDeviceProps {
    @Required
    qnapName: string = undefined;
}

export class QnapPropsOld extends OldSshDeviceProps {
    "array-name": string;
}

export const QnapDataDescription: IHostcfgDataDescription = {
    qnapName: {
        required: true,
        type: "string",
    },
    ...ExtensiveSshDeviceDescription
}