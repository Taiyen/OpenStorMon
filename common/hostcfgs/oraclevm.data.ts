import { DefaultValue, Required } from "@resolve/hostcfg.metadata";
import { IHostcfgDataDescription, OldDeviceProps, PortBaseDeviceDescription, PortBaseDeviceProps } from "./deviceProps";

export class OraclevmProps extends PortBaseDeviceProps {
    @Required
    host: string = undefined;
    @Required
    @DefaultValue(7002)
    port: number = 7002;
    @Required
    username: string = undefined;
    @Required
    password: string = undefined;
}
export class OraclevmPropsOld extends OldDeviceProps { }

export const OraclevmDataDescription: IHostcfgDataDescription = {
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