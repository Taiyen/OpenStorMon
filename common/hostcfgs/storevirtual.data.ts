import { DefaultValue, Required } from "@resolve/hostcfg.metadata";
import { SshDeviceProps } from "./deviceProps";

export class StorevirtualProps extends SshDeviceProps {
    @Required
    @DefaultValue(16022)
    sshPort: number = 16022;
    sshPassword: string = undefined;
}