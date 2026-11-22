import { DefaultValue, Required, Unrequired } from "@resolve/hostcfg.metadata";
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

    // Optional REST API access (SSO), used to enrich block storage domains and
    // direct-LUN disks with the storage-array WWN for cross-technology topology.
    // The DWH database above carries no LUN/WWID data. When left empty the
    // collector simply skips the enrichment.
    @Unrequired
    apiHost: string = undefined;
    @Unrequired
    @DefaultValue(443)
    apiPort: number = 443;
    @Unrequired
    apiUsername: string = undefined;
    @Unrequired
    apiPassword: string = undefined;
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
    },
    apiHost: {
        required: false,
        type: "string",
        description: "oVirt Engine REST API host (defaults to the DWH host above). Used to collect LUN/WWID storage topology.",
    },
    apiPort: {
        required: false,
        type: "number",
        default: 443,
    },
    apiUsername: {
        required: false,
        type: "string",
        description: "REST API user, e.g. admin@ovirt@internalsso",
    },
    apiPassword: {
        required: false,
        type: "string",
    }
}