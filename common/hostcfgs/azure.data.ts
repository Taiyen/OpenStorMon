import { ArrayItemType, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { BaseDeviceDescription, BaseDeviceProps, IHostcfgDataDescription, OldDeviceProps } from "./deviceProps";

export class AzureProps extends BaseDeviceProps {
    @Required
    client: string = undefined;
    @Required
    secret: string = undefined;
    @Required
    tenant: string = undefined;
    @Unrequired
    apiPort: number = undefined;
    @Required
    @ArrayItemType(String)
    subscriptions: string[] = [''];
    @Unrequired
    host: string = 'management.azure.com';
}

export class AzurePropsOld extends OldDeviceProps {
    client: string = '';
    secret: string = '';
    tenant: string = '';
    subscriptions = [''];
    host: string = '';
}

export const AzureDataDescription: IHostcfgDataDescription = {
    client: {
        required: true,
        type: "string",
    },
    secret: {
        required: true,
        type: "string",
    },
    tenant: {
        required: true,
        type: "string",
    },
    subscriptions: {
        required: true,
        type: "string[]",
        description: "Array of sunscription ids managing your resources"
    },
    host: {
        required: false,
        type: "string",
        default: 'management.azure.com'
    },
    ...BaseDeviceDescription
}