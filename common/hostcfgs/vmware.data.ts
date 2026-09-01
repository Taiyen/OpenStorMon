import { DefaultValue, Required } from "@resolve/hostcfg.metadata";
import { IHostcfgDataDescription, VMDescription, VMProps } from "./deviceProps";

export class VmwareProps extends VMProps {
    @Required
    host: string = undefined;
    @Required
    @DefaultValue(443)
    port: number = 443;
}

export const VmwareDataDescription: IHostcfgDataDescription = {
    ...VMDescription,
    host: {
        required: true,
        type: "string",
    }
}