import { DefaultValue, EnumType, Required } from "@resolve/hostcfg.metadata";
import { BaseDeviceDescription, BaseDeviceProps, IHostcfgDataDescription } from "./deviceProps";
import { PROTO } from "./hostcfgData.types";

/**
 * hostcfg.data schema for a Cloudian HyperStore device.
 *
 * These field names are stored verbatim in hostcfg.data (jsonb) and delivered
 * unchanged to the microservice as this.data.data, so they MUST match the
 * microservice CloudianProps keys exactly. apiPassword is on
 * PasswordUtil.KEYS_TO_HIDE and is auto-encrypted at rest.
 */
export class CloudianProps extends BaseDeviceProps {
    @Required
    prometheusHost: string = undefined;
    @Required
    @EnumType(PROTO)
    @DefaultValue(PROTO.HTTPS)
    prometheusProtocol: PROTO = PROTO.HTTPS;
    @Required
    apiUsername: string = undefined;
    @Required
    apiPassword: string = undefined;
}

export const CloudianDataDescription: IHostcfgDataDescription = {
    prometheusHost: {
        required: true,
        type: "string",
    },
    prometheusProtocol: {
        required: true,
        type: "string",
        possibleValues: Object.values(PROTO),
    },
    apiUsername: {
        required: true,
        type: "string",
    },
    apiPassword: {
        required: true,
        type: "string",
    },
    ...BaseDeviceDescription,
};
