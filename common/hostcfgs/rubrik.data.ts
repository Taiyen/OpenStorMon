import { Unrequired } from "@resolve/hostcfg.metadata";
import { IHostcfgDataDescription, TokenRestDeviceDescription, TokenRestDeviceProps, TokenRestDevicePropsOld } from "./deviceProps";

export class RubrikProps extends TokenRestDeviceProps {
    @Unrequired
    apiHost1: string = undefined;
    @Unrequired
    apiHost2: string = undefined;
    @Unrequired
    apiHost3: string = undefined;
}

export class RubrikPropsOld extends TokenRestDevicePropsOld {
    host1: string;
    host2: string;
    host3: string;
}

export const RubrikDataDescription: IHostcfgDataDescription = {
    host1: {
        required: false,
        type: "string",
    },
    host2: {
        required: false,
        type: "string",
    },
    host3: {
        required: false,
        type: "string",
    },
    ...TokenRestDeviceDescription
}