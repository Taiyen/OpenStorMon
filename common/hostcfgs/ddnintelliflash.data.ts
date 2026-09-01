import { Required } from "@resolve/hostcfg.metadata";
import { BaseDeviceProps } from "./deviceProps";


export class DdnintelliflashProps extends BaseDeviceProps {
    @Required
    ipNode: string = undefined;
    @Required
    apiUsername: string = undefined;
    @Required
    apiPassword: string = undefined;
}