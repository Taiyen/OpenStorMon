import { ArrayItemType, DefaultValue, EnumType, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { BaseDeviceDescription, IHostcfgDataDescription, OldDeviceProps, PortBaseDeviceProps } from "./deviceProps";

export enum Intervals {
    ONE = 60,
    FIVE = 300
}
export class AwsProps extends PortBaseDeviceProps {
    @Unrequired
    host: string = 'aws.amazon.com';
    @Required
    aws_access_key_id: string = undefined;
    @Required
    aws_secret_access_key: string = undefined;
    @Required
    @ArrayItemType(String)
    regions: string[] = [];
    @Unrequired
    @ArrayItemType(String)
    available_regions: string[] = [];
    @Required
    @DefaultValue(300)
    @EnumType(Intervals)
    interval: Intervals = 300;
}

export class AwsPropsOld extends OldDeviceProps {
    host = 'aws.amazon.com';
    aws_access_key_id: string;
    aws_secret_access_key: string;
    regions: string[];
    available_regions: string[];
    interval: number;
}

export const AmazonDataDescription: IHostcfgDataDescription = {
    client: {
        required: true,
        type: "string",
    },
    aws_access_key_id: {
        required: true,
        type: "string",
    },
    aws_secret_access_key: {
        required: true,
        type: "string",
    },
    regions: {
        required: true,
        type: "string[]",
        description: "Array of regions where you have your resources"
    },
    available_regions: {
        required: false,
        type: "string[]",
        description: "Array of all regions, you can load these from the GUI device configuration"
    },
    ...BaseDeviceDescription
}