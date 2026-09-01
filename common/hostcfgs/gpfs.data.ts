import { ArrayItemType, Required } from "@resolve/hostcfg.metadata";
import { IHostcfgDataDescription, OldRestDeviceProps, RestDeviceDescription, RestDeviceProps } from "./deviceProps";
import { Node } from "./hostcfgData.types";
export class GpfsProps extends RestDeviceProps {
    @Required
    @ArrayItemType(Node)
    nodes: Node[] = [];
}

export class GpfsPropsOld extends OldRestDeviceProps {
    mgr: Node[];
}

export const GPFSDataDescription: IHostcfgDataDescription = {
    nodes: {
        required: true,
        type: "format[]",
        format: {
            host: {
                required: true,
                type: "string",
            },
            alias: {
                required: true,
                type: "string",
            }
        }
    },
    ...RestDeviceDescription
}