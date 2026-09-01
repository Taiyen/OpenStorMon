import { ArrayItemType, DefaultValue, EnumType, Required } from "@resolve/hostcfg.metadata";
import { IHostcfgDataDescription, OldRestDeviceProps, ProtoRestDeviceDescription, ProtoRestDeviceProps } from "./deviceProps";
import { PROTO } from "./hostcfgData.types";

export class FalconstorProps extends ProtoRestDeviceProps {
    @Required
    @ArrayItemType(String)
    domains: string[] = [''];
    @Required
    @DefaultValue(PROTO.HTTPS)
    @EnumType(PROTO)
    proto: PROTO = PROTO.HTTPS;
}

export class FalconstorPropsOld extends OldRestDeviceProps {
    domain?: string;
    domains?: string;
}

export const FalconstorDataDescription: IHostcfgDataDescription = {
    domains: {
        required: true,
        type: "string",
        description: "Array of domains."
    },
    ...ProtoRestDeviceDescription
}