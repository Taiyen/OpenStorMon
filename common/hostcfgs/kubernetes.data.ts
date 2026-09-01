import { ArrayItemType, DefaultValue, EnumType, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { AbstractContainerProps, BaseDeviceDescription, IHostcfgDataDescription, OldDeviceProps } from "./deviceProps";
import { PROTO } from "./hostcfgData.types";

export class KubernetesProps extends AbstractContainerProps {
    @Required
    host: string = undefined;
    @Required
    @DefaultValue(PROTO.HTTPS)
    @EnumType(PROTO)
    protocol = PROTO.HTTPS;
    @Required
    token: string = undefined;
    @Unrequired
    @ArrayItemType(String)
    namespacesAvailable: string[] = [];
    @Required
    @ArrayItemType(String)
    namespacesSelected: string[] = [];
    @Unrequired
    skipContainer: boolean = undefined;
}

export class KubernetesPropsOld extends OldDeviceProps {
    protocol = PROTO.HTTPS;
    token: string = '';
    available_namespaces: string[] = [''];
    namespaces: string[] = [''];
    container: boolean = false;
}

export const KubernetesDataDescription: IHostcfgDataDescription = {
    protocol: {
        required: true,
        type: "string",
        possibleValues: Object.keys(key => PROTO[key])
    },
    token: {
        required: true,
        type: "string",
    },
    container: {
        required: true,
        type: "string",
    },
    namespaces: {
        required: true,
        type: "string[]",
        description: "Array of namespaces"
    },
    available_namespaces: {
        required: false,
        type: "string[]",
        description: "Array of all namespaces, you can load these from the GUI device configuration"
    },
    ...BaseDeviceDescription
};