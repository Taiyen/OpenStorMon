import { Required, Unrequired } from "@resolve/hostcfg.metadata";
import { IHostcfgDataDescription, TokenRestDeviceDescription, TokenRestDeviceProps, TokenRestDevicePropsOld } from "./deviceProps";

export enum AuthMethod {
    TOKEN = 'token',
    PASSWORD = 'password',
    SERVICE_ACCOUNT = 'serviceAccount'
}

export class RubrikProps extends TokenRestDeviceProps {
    @Unrequired
    apiHost1: string = undefined;
    @Unrequired
    apiHost2: string = undefined;
    @Unrequired
    apiHost3: string = undefined;
    @Required
    authMethod = AuthMethod.PASSWORD;
    @Unrequired
    clientId: string;
    @Unrequired
    clientSecret: string;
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
    authMethod: {
        required: true,
        type: "string",
        default: AuthMethod.PASSWORD,
        possibleValues: Object.values(AuthMethod)
    },
    clientId: {
        required: false,
        type: "string",
    },
    clientSecret: {
        required: false,
        type: "string",
    },
    ...TokenRestDeviceDescription
};