import { ArrayItemType, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { BaseDeviceDescription, BaseDeviceProps, IHostcfgDataDescription, OldDeviceProps } from "./deviceProps";

export class GCloudCredentials {
    @Required
    client_id: string = undefined;
    @Required
    private_key: string = undefined;
    @Required
    token_uri: string = undefined;
    @Required
    client_email: string = undefined;
    @Required
    client_x509_cert_url: string = undefined;
    @Required
    private_key_id: string = undefined;
    @Required
    type: string = undefined;
    @Required
    auth_uri: string = undefined;
    @Required
    auth_provider_x509_cert_url: string = undefined;
    @Required
    project_id: string = undefined;
}

export class GcloudProps extends BaseDeviceProps {
    @Unrequired
    host: string = "monitoring.googleapis.com";
    @Unrequired
    username: string;
    @Unrequired
    apiPort: string;
    @Required
    @ArrayItemType(GCloudCredentials)
    credentials: GCloudCredentials[] = [new GCloudCredentials()];
}
export class GcloudPropsOld extends OldDeviceProps {
    credentials: GCloudCredentials | GCloudCredentials[];
}

export const GcloudDataDescription: IHostcfgDataDescription = {
    ...BaseDeviceDescription,
    credentials: {
        required: true,
        type: "format[]",
        description: "Gcloud credential files as json array",
        format: {
            client_id: {
                required: true,
                type: "string",
            },
            private_key: {
                required: true,
                type: "string",
            },
            token_uri: {
                required: true,
                type: "string",
            },
            client_email: {
                required: true,
                type: "string",
            },
            client_x509_cert_url: {
                required: true,
                type: "string",
            },
            private_key_id: {
                required: true,
                type: "string",
            },
            type: {
                required: true,
                type: "string",
            },
            auth_uri: {
                required: true,
                type: "string",
            },
            auth_provider_x509_cert_url: {
                required: true,
                type: "string",
            },
            project_id: {
                required: true,
                type: "string",
            }
        }
    }
}