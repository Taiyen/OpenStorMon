import { ICustomTask } from "@xormon/tasks-server/custom.task";
import { DataSource } from "typeorm";

export class CustomScriptTemplate implements ICustomTask {
    intervalInHours: number = 1;
    
    async handle(dataSource: DataSource): Promise<boolean> {
        //const items = await dataSource.getRepository('object_items').findBy({hw_type: 'vmware', subsystem: 'vm'});
        //console.log(items);

        // do magic

        return true;
    }
}