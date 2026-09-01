import { ArrayItemType, DefaultValue, Required } from "@resolve/hostcfg.metadata";
import { IHostcfgDataDescription, OldDeviceProps, PortBaseDeviceDescription, PortBaseDeviceProps } from "./deviceProps";
import { Node } from "./hostcfgData.types";

export class CephProps extends PortBaseDeviceProps {
    @Required
    @ArrayItemType(Node)
    cephs: Node[] = [];
    @Required
    @DefaultValue(9283)
    port: number = 9283;
}

export class CephPropsOld extends OldDeviceProps {
    mgr: Node[];
}

export const CephDataDescription: IHostcfgDataDescription = {
    ...PortBaseDeviceDescription,
    port: {
        required: false,
        type: "number",
        default: 9283
    },
    cephs: {
        required: true,
        description: "Array of cephs.",
        type: "format[]",
        format: {
            host: {
                required: false,
                type: "string",
            },
            alias: {
                required: false,
                type: "string",
            }
        }
    },
}