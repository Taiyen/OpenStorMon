import { ArrayItemType, Required } from "@resolve/hostcfg.metadata";
import { BaseDeviceDescription, BaseDeviceProps, IHostcfgDataDescription, OldSshDeviceProps } from "./deviceProps";
import { OldSp, Sp } from "./hostcfgData.types";

export class MacrosanProps extends BaseDeviceProps {
    @Required
    @ArrayItemType(Sp)
    sps: Sp[] = [];
}

export class MacroSANOldProps extends OldSshDeviceProps {
    "ftp-user": string;
    "ftp-password": string;
    "ftp-path": string;
    sp: OldSp[]
}

export const MacrosanDataDescription: IHostcfgDataDescription = {
    ...BaseDeviceDescription,
    sps: {
        required: true,
        description: "Array of sps",
        type: "format[]",
        format: {
            host: {
                required: true,
                type: "string",
            },
            sshPort: {
                required: false,
                type: "number",
            },
            sshUsername: {
                required: false,
                type: "string",
            },
            sshPassword: {
                required: false,
                type: "string",
            },
            ftpUsername: {
                required: false,
                type: "string",
            },
            ftpPassword: {
                required: false,
                type: "string",
            },
            ftpPath: {
                required: false,
                type: "string",
            },
        }
    },

}