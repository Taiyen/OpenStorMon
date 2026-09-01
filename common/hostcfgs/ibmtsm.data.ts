import { Required } from "@resolve/hostcfg.metadata";
import { ExtensiveSshDeviceDescription, ExtensiveSshDeviceProps, IHostcfgDataDescription } from "./deviceProps";


export class IbmtsmProps extends ExtensiveSshDeviceProps {
    @Required
    stanza: string = undefined;
    @Required
    dsmadmcUsername: string = undefined;
    @Required
    dsmadmcPassword: string = undefined;
}

export const IbmtsmDataDescription: IHostcfgDataDescription = {
    stanza: {
        required: true,
        type: "string",
        description: "Expects name of a admin defined stanza(server name) that specifies additional connection parameters",
    },
    dsmadmcUsername: {
        required: true,
        type: "string",
        description: "Password for Administrative client",
    },
    dsmadmcPassword: {
        required: true,
        type: "string",
        description: "Username for Administrative client",
    },
    ...ExtensiveSshDeviceDescription
}