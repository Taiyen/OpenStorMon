import { DefaultValue } from "@resolve/hostcfg.metadata";
import { IHostcfgDataDescription, ProtoRestDeviceDescription, ProtoRestDeviceProps } from "./deviceProps";

export class JuniperProps extends ProtoRestDeviceProps {
    @DefaultValue(3443)
    apiPort: number = 3443;
}

export const JuniperDataDescription: IHostcfgDataDescription = {
    ...ProtoRestDeviceDescription,
    apiPort: {
        required: true,
        type: "number",
        default: 3443,
    },
};
