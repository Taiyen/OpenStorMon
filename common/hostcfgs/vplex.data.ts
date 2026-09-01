import { DefaultValue, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { ExtensiveSshDeviceDescription, IHostcfgDataDescription, ISshKeyFile, ISshPassword, OldSshDeviceProps, RestDeviceDescription, RestDeviceProps, SshDeviceProps } from "./deviceProps";

export class VplexProps extends RestDeviceProps implements SshDeviceProps, ISshKeyFile, ISshPassword {
    @Required
    sshHost: string = undefined;
    @Required
    @DefaultValue(22)
    sshPort: number = 22;
    @Required
    sshUsername: string = undefined;
    @Required
    @DefaultValue(false)
    isApi: boolean = false;
    @Required
    cluster: string = undefined;
    @Unrequired
    sshKeyFile: string;
    @Required
    isKeyFile: boolean;
    @Unrequired
    sshPassword: string;
}

export class VplexPropsOld extends OldSshDeviceProps {
    host1: string;
    host2: string;
    "cluster-name": string;
}

export const VplexDataDescription: IHostcfgDataDescription = {
    cluster: {
        required: true,
        type: "string",
    },
    isApi: {
        required: false,
        type: "boolean",
        default: false,
        description: "If true rest api properties become required, if false ssh properties are required"
    },
    ...ExtensiveSshDeviceDescription,
    ...RestDeviceDescription
}