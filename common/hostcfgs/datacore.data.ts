import { Required } from "@resolve/hostcfg.metadata";
import { IHostcfgDataDescription, OldRestDeviceProps, ProtoRestDeviceProps } from "./deviceProps";
import { PROTO } from "./hostcfgData.types";

export class DatacoreProps extends ProtoRestDeviceProps {
    @Required
    nodeHost: string = undefined;
    @Required
    proxyHost: string = undefined;
}

export class DatacorePropsOld extends OldRestDeviceProps {
    host1: string;
    host2: string;
}

export const DatacoreDataDescription: IHostcfgDataDescription = {
    nodeHost: {
        required: true,
        type: "string",
    },
    proxyHost: {
        required: true,
        type: "string",
    },
    apiUsername: {
        required: true,
        type: "string",
    },
    apiPassword: {
        required: true,
        type: "string",
    },
    proto: {
        required: false,
        type: "string",
        default: "https",
        possibleValues: Object.keys(PROTO).map(k => PROTO[k])
    }
}