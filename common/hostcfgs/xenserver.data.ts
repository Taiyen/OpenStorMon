import { DefaultValue, Unrequired } from "@resolve/hostcfg.metadata";
import { AuthBaseDescription, AuthBaseProps, IHostcfgDataDescription, OldDeviceProps } from "./deviceProps";

export class XenserverProps extends AuthBaseProps {
    @DefaultValue(443)
    apiPort: number = 443;
    // default port used by the UI form field `data.port`
    @DefaultValue(443)
    port: number = 443;
    @DefaultValue(22)
    sshPort: number = 22;
    //@Unrequired
    //sshKeyFile: string = undefined;
}

export class XenserverPropsOld extends OldDeviceProps {
    /* ssh_port: number;
    api_port: number;
    ssh_key_id: string; */
}

export const XenserverDataDescription: IHostcfgDataDescription = {
    ...AuthBaseDescription,
    apiPort: {
        required: false,
        type: "number",
        default: 443
    },
    port: {
        required: false,
        type: "number",
        default: 443
    },
    sshPort: {
        required: false,
        type: "number",
        default: 22
    },
    sshKeyFile: {
        required: false,
        type: "string",
    }
}