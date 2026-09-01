import { getDataSource } from "@xormon/config/dataSource";
import { MicroserviceVariables } from "@xormon/entity/microserviceVariables.entity";
import { FindOptionsWhere, In, IsNull } from "typeorm";

export type MappedVariables = {
    [key: string]: string;
}

export class Variables {

    static async get(keys?: string[], hw_type?: string, hostcfg_id?: string): Promise<MappedVariables> {
        const options: FindOptionsWhere<MicroserviceVariables> = keys && keys.length
            ? {
                key: In(keys),
                hw_type: hw_type ? hw_type : IsNull(),
                hostcfg_id: hostcfg_id ? hostcfg_id : IsNull()
            }

            : {
                hw_type: hw_type ? hw_type : IsNull(),
                hostcfg_id: hostcfg_id ? hostcfg_id : IsNull()
            };

        const variables = await getDataSource().getRepository(MicroserviceVariables).findBy(options);

        const variableMap: MappedVariables = {};

        for (const variable of variables) {
            variableMap[variable.key] = variable.value;
        }

        return variableMap;
    }

    static async getAcrossAllTypesAndIDs(keys: string[]) {
        const variables = await getDataSource().getRepository(MicroserviceVariables).findBy({
            key: In(keys)
        });

        return variables;
    }
    static async getAllKeys(hw_type?: string, hostcfg_id?: string) {
        return await this.get(null, hw_type, hostcfg_id);
    }
}