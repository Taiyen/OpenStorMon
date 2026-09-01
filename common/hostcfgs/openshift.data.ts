import { ArrayItemType, DefaultValue, EnumType, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { AbstractContainerProps, BaseDeviceDescription, IHostcfgDataDescription, OldDeviceProps } from "./deviceProps";
import { PROTO } from "./hostcfgData.types";

export class OpenshiftProps extends AbstractContainerProps {
    @Required
    @DefaultValue(PROTO.HTTPS)
    @EnumType(PROTO)
    protocol: PROTO = PROTO.HTTPS;
    @Unrequired
    @DefaultValue(PROTO.HTTPS)
    @EnumType(PROTO)
    prometheusProtocol = PROTO.HTTPS;
    @Required
    host: string = undefined;
    @Unrequired
    @ArrayItemType(String)
    projectsAvailable: string[] = [];
    @Required
    @ArrayItemType(String)
    projectsSelected: string[] = [];
    @Unrequired
    skipContainer: boolean = undefined;
    @Required
    token: string = undefined;
    @Unrequired
    prometheusHost: unknown = undefined;
}

export class OpenshiftPropsOld extends OldDeviceProps {
    protocol: PROTO;
    token: string;
    available_namespaces: string[];
    namespaces: string[];
    container: boolean;
}

export const OpenshiftDataDescription: IHostcfgDataDescription = {
    protocol: {
        required: true,
        type: "string",
        possibleValues: Object.keys(key => PROTO[key])
    },
    prometheusProtocol: {
        required: false,
        type: "string",
        possibleValues: Object.keys(key => PROTO[key])
    },
    host: {
        required: true,
        type: "string",
    },
    token: {
        required: true,
        type: "string",
    },
    prometheusHost: {
        required: false,
        type: "string",
    },
    container: {
        required: true,
        type: "string",
    },
    projectsSelected: {
        required: true,
        type: "string",
        description: "Array of selected project"
    },
    projectsAvailable: {
        required: false,
        type: "string",
        description: "Array of all projects, you can load these from the GUI device configuration"
    },
    ...BaseDeviceDescription
};