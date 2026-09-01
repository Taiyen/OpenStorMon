import { DefaultValue, EnumType, Required } from "@resolve/hostcfg.metadata";
import { IHostcfgDataDescription, VMDescription, VMProps } from "./deviceProps";

export enum DomainType {
    "Linux PAM standard auth" = "pam",
    "Proxmox VE auth" = "pve"
}

export class ProxmoxProps extends VMProps {
    @Required
    host: string = undefined;
    @Required
    @EnumType(DomainType)
    @DefaultValue(DomainType["Proxmox VE auth"])
    domain: DomainType = DomainType["Proxmox VE auth"];
}

export const ProxmoxDataDescription: IHostcfgDataDescription = {
    ...VMDescription,
    host: {
        required: true,
        type: "string",
    }
}