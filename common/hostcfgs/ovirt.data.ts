import { DefaultValue, Required } from "@resolve/hostcfg.metadata";
import { IHostcfgDataDescription, PortBaseDeviceDescription, PortBaseDeviceProps } from "./deviceProps";

export class OvirtProps extends PortBaseDeviceProps {
    @Required
    host: string = undefined;
    @Required
    @DefaultValue(5432)
    port: number = 5432;
    @Required
    username: string = undefined;
    @Required
    password: string = undefined;
}

export const RHVoVirtDataDescription: IHostcfgDataDescription = {
    ...PortBaseDeviceDescription,
    host: {
        required: true,
        type: "string",
    },
    port: {
        required: true,
        type: "number",
        default: 7002
    },
    username: {
        required: true,
        type: "string",
    },
    password: {
        required: true,
        type: "string",
    }
}