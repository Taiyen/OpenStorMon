import { HttpStatus, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { MicroserviceVariableDTO } from "@xormon/common/microserviceVariables.dto";
import { MicroserviceVariables } from "@xormon/entity/microserviceVariables.entity";
import { XormonException } from "@xormon/exception/xormon.exception";
import { FindOperator, In, IsNull, Not, Repository } from "typeorm";
import { Architecture } from '@xormon/service/architecture/Architecture';
import { Microservice } from "../microservices/Microservice";
import { HostCfg } from "@xormon/entity/hostcfg.entity";
import { LinuxRouterHandler, ROUTER_VARIABLE_KEYS, LEGACY_PORT_VARIABLE_KEY } from "../microservices/LinuxRouterHandler";
import { DEFAULT_RUNTIME_CONFIG, LinuxServiceConfigHandler } from "../microservices/LinuxServiceConfigHandler";

type MicroserviceVariableWhereOptions = {
    key: string,
    hostcfg_id: string,
    microservice_variables_id?: FindOperator<string>;
} | {
    key: string,
    hw_type: string,
    microservice_variables_id?: FindOperator<string>;
} | {
    key: string,
    hw_type: FindOperator<any>,
    hostcfg_id: FindOperator<any>,
    microservice_variables_id?: FindOperator<string>;
}

@Injectable()
export class MicroserviceVariablesService {

    constructor(
        @InjectRepository(MicroserviceVariables)
        private microserviceVariablesRepository: Repository<MicroserviceVariables>,
        @InjectRepository(HostCfg)
        private hostcfgRepository: Repository<HostCfg>
    ) {}

    getByTypeOrConfig(hw_type?: string, hostcfg_id?: string): Promise<MicroserviceVariables[]> {
        const whereOptions = hw_type ? { hw_type: hw_type } : hostcfg_id ? { hostcfg_id: hostcfg_id } : { hw_type: IsNull(), hostcfg_id: IsNull() };

        return this.microserviceVariablesRepository.find({
            where: whereOptions
        });
    }

    async createMicroserviceVariable(microserviceVariableDTO: MicroserviceVariableDTO): Promise<MicroserviceVariables>{
        const microserviceVariable = this.microserviceVariablesRepository.create(microserviceVariableDTO);
        const saved = await this.microserviceVariablesRepository.save(microserviceVariable);
        if (microserviceVariable.hw_type === "linux" && (microserviceVariable.key?.toLowerCase() === 'port')) {
            const config = await LinuxRouterHandler.buildConfigFromVariables();
            await LinuxRouterHandler.sendRouterConfig(config, null);
        }
        return saved;
    }

    private findByKey(where: MicroserviceVariableWhereOptions): Promise<MicroserviceVariables[]>{
        return this.microserviceVariablesRepository.find({
            where: where
        });
    }

    findById(microservice_variables_id: string): Promise<MicroserviceVariables>{
        return this.microserviceVariablesRepository.findOne({where: {microservice_variables_id: microservice_variables_id}});
    }

    private getWhereOptions(microserviceVariableDTO: MicroserviceVariableDTO) : MicroserviceVariableWhereOptions{
        if(microserviceVariableDTO.hw_type){
            return{
                hw_type: microserviceVariableDTO.hw_type,
                key: microserviceVariableDTO.key
            }
        }else if (microserviceVariableDTO.hostcfg_id){
            return {
                hostcfg_id: microserviceVariableDTO.hostcfg_id,
                key: microserviceVariableDTO.key
            }
        }else {
            return {
                key: microserviceVariableDTO.key,
                hostcfg_id: IsNull(),
                hw_type: IsNull()
            }
        }
    }

    private getWhereOptionsUpdate(microserviceVariableDTO: MicroserviceVariableDTO) : MicroserviceVariableWhereOptions{
        if(microserviceVariableDTO.hw_type){
            return{
                hw_type: microserviceVariableDTO.hw_type,
                key: microserviceVariableDTO.key,
                microservice_variables_id: Not(microserviceVariableDTO.microservice_variables_id)
            }
        }else if (microserviceVariableDTO.hostcfg_id){
            return {
                hostcfg_id: microserviceVariableDTO.hostcfg_id,
                key: microserviceVariableDTO.key,
                microservice_variables_id: Not(microserviceVariableDTO.microservice_variables_id)
            }
        }else {
            return {
                key: microserviceVariableDTO.key,
                hostcfg_id: IsNull(),
                hw_type: IsNull(),
                microservice_variables_id: Not(microserviceVariableDTO.microservice_variables_id)
            }
        }
    }

    async checkIfKeyExistsForTypeOrConf(microserviceVariableDTO: MicroserviceVariableDTO): Promise<boolean>{

        const whereOptions: MicroserviceVariableWhereOptions = this.getWhereOptions(microserviceVariableDTO);

        const microserviceVariables = await this.findByKey(whereOptions);

        return microserviceVariables && microserviceVariables.length > 0 ? true : false;
    }

    /*async checkIfKeyExistsForTypeOrConf(microserviceVariableDTO: MicroserviceVariableDTO): Promise<boolean>{

        const type = microserviceVariableDTO.hw_type ? "hw_type" : "hostcfg_id";

        const microserviceVariables = await this.microserviceVariablesRepository.find({
            where:{

            }
        });

        const keyExists = microserviceVariables.reduce((prevValue, curValue) => {
            return prevValue ? true : curValue[type] ? true : false
        }, false);

        return keyExists;
    }*/

    async canUpdateMicroserviceVariable(microserviceVariableDTO: MicroserviceVariableDTO, microservice_variables_id: string): Promise<boolean>{

        const whereOptions: MicroserviceVariableWhereOptions = this.getWhereOptionsUpdate(microserviceVariableDTO);
        const microserviceVariables = await this.findByKey(whereOptions);

        const keyExistsOtherCfgOrType = microserviceVariables.reduce((prevValue, curValue) => {
            return prevValue ? true : (curValue.microservice_variables_id !== microservice_variables_id) ? true : false
        }, false);

        return !keyExistsOtherCfgOrType;

    }

    async updateMicroserviceVariable(microservice_variables_id: string, microserviceVariableDTO: MicroserviceVariableDTO): Promise<MicroserviceVariables>{

        microserviceVariableDTO.microservice_variables_id = microservice_variables_id;
        const whereOptions: MicroserviceVariableWhereOptions = this.getWhereOptionsUpdate(microserviceVariableDTO);
        const microserviceVariables = await this.findByKey(whereOptions);

        if(microserviceVariables.length > 0){
            throw new XormonException(
                "key pair already exists",
                HttpStatus.BAD_REQUEST
            );
        }

        const oldMicroserviceVariable = await this.findById(microservice_variables_id);

        const microserviceVariable = await this.microserviceVariablesRepository.save(microserviceVariableDTO);

        const hw_type = microserviceVariable.hw_type ?? oldMicroserviceVariable.hw_type;
        const key = microserviceVariable.key ?? oldMicroserviceVariable.key;
        const valueChanged = microserviceVariable.value !== oldMicroserviceVariable.value;

        if (hw_type === "linux" && (key?.toLowerCase() === LEGACY_PORT_VARIABLE_KEY.toLowerCase())) {
            let microservice = new Microservice();

            await microservice.init("linux");
            if (microservice.isRegistered()) {
                await microservice.reload();
            } else {
                throw new XormonException("Service not found", HttpStatus.NOT_FOUND);
            }

            const config = await LinuxRouterHandler.buildConfigFromVariables();
            await LinuxRouterHandler.sendRouterConfig(config, null);
        }

        if (Microservice.defaultMsVariables().find(variable => variable.key === key && variable.hw_type === hw_type && variable.hw_type === "linux") || (key?.toLocaleLowerCase() === 'port')) {
            if (ROUTER_VARIABLE_KEYS.includes(key) && valueChanged) {
                const config = await LinuxRouterHandler.buildConfigFromVariables();
                await LinuxRouterHandler.sendRouterConfig(config, null);
            } else if (key in DEFAULT_RUNTIME_CONFIG && valueChanged) {
                LinuxServiceConfigHandler.sendRuntimeConfig({
                    [key]: parseInt(microserviceVariable.value)
                });
            }
        }

        return  microserviceVariable;
    }


    async deleteById(ids: string[]) {
        const variablesToDelete = await this.microserviceVariablesRepository.findOneBy({ microservice_variables_id: In(ids) });
        const deleted = await this.microserviceVariablesRepository.delete({
            microservice_variables_id: In(ids)
        });
        if (variablesToDelete?.hw_type === 'linux' && variablesToDelete.key?.toLowerCase() === 'port') {
            const config = await LinuxRouterHandler.buildConfigFromVariables();
            await LinuxRouterHandler.sendRouterConfig(config, null);
        }
        return deleted.affected >= 1 ? true : false;
    }

    async getByIds(ids: string[]){
        return await this.microserviceVariablesRepository.findBy({microservice_variables_id: In(ids)})
    }

    auditLog(){
        let label: string | null = null;
        let hcfgRepo = this.hostcfgRepository;
        return async function(variable: MicroserviceVariableDTO){
            if(variable.hw_type){
                if(!label){
                    label = (await Architecture.getHwType(variable.hw_type)).label;
                }
                return `[${label}] key: ${variable.key}, value: ${variable.value}`;
            }
            else if (variable.hostcfg_id){
                if(!label){
                    label = (await hcfgRepo.findOneBy({ hostcfg_id: variable.hostcfg_id })).label;
                }
                return `[${label})}] key: ${variable.key}, value: ${variable.value}`;
            }

            return `[Global] key: ${variable.key}, value: ${variable.value}`;
        }
    }

}