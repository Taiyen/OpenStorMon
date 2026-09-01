import { Required } from "@resolve/hostcfg.metadata";
import { IHostcfgDataDescription, OldRestDeviceProps, RestDeviceDescription, RestDeviceProps } from "./deviceProps";

export class InfiniguardProps extends RestDeviceProps {
    @Required
    systemName: string = undefined;
}

export class InfiniguardPropsOld extends OldRestDeviceProps {
    "system-name": string;
}

export const InfiniGuardDataDescription: IHostcfgDataDescription = {
    systemName: {
        required: true,
        type: "string",
    },
    ...RestDeviceDescription
}