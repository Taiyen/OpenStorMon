import { Required, Unrequired } from "@resolve/hostcfg.metadata";
import { BaseDeviceDescription, BaseDeviceProps, IHostcfgDataDescription, OldDeviceProps } from "./deviceProps";

export class RaidixProps extends BaseDeviceProps {
    @Required
    sshPassword: string = undefined;
    @Required
    sshPort1: number = undefined;
    @Unrequired
    sshPort2: number = undefined;
    @Unrequired
    sshUser1: string = undefined;
    @Unrequired
    sshUser2: string = undefined;
    @Unrequired
    sshKeyId: string = undefined;
    @Unrequired
    host1: string = undefined;
    @Unrequired
    host2: string = undefined;
}
export class RaidixPropsOld extends OldDeviceProps {
    "ssh-password": string;
    "ssh-port1": string;
    "ssh-port2": string;
    "ssh-user1": string;
    "ssh-user2": string;
    "ssh-key-id": string;
    host1: string;
    host2: string;
}

export const RaidixDataDescription: IHostcfgDataDescription = {
    sshPassword: {
        required: true,
        type: "string",
    },
    sshPort1: {
        required: true,
        type: "string",
    },
    sshPort2: {
        required: false,
        type: "string",
    },
    sshUser1: {
        required: true,
        type: "string",
    },
    sshUser2: {
        required: false,
        type: "string",
    },
    sshKeyId: {
        required: false,
        type: "string",
    },
    host1: {
        required: true,
        type: "string",
    },
    host2: {
        required: false,
        type: "string",
    },
    ...BaseDeviceDescription
}