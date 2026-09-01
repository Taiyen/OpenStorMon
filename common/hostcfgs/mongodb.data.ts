import { AbstractDBDescription, AbstractDBProps, IHostcfgDataDescription } from "./deviceProps";
import { Required } from "@resolve/hostcfg.metadata";



export class MongodbProps extends AbstractDBProps {
    @Required
    port: number = 27017;
}

export const MongodbDataDescription: IHostcfgDataDescription = {
    ...AbstractDBDescription
};
