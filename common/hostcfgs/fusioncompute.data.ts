import { Unrequired } from "@resolve/hostcfg.metadata";
import { AuthBaseDescription, AuthBaseProps, IHostcfgDataDescription, OldDeviceProps } from "./deviceProps";

export class FusioncomputeProps extends AuthBaseProps {
    @Unrequired
    userType: number;
    @Unrequired
    version: string = undefined;
}

export class FusioncomputePropsOld extends OldDeviceProps {
    usertype: string;
    version: string;
}

export const FusioncomputeDataDescription: IHostcfgDataDescription = {
    ...AuthBaseDescription,
    userType: {
        required: false,
        type: "string",
    },
    version: {
        required: false,
        type: "string",
    }
}