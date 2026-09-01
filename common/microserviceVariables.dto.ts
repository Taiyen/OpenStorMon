import { BasicResponseDTO } from "./basicResponse.dto";

export class MicroserviceVariableDTO {

    microservice_variables_id?: string;
    key: string;
    value: string;
    hostcfg_id?: string;
    hw_type?: string;

}

export class MicroserviceVariablesDTO{
    microserviceVariables: MicroserviceVariableDTO[];
}

export class MicroserviceVariablesResponse extends BasicResponseDTO{
    data?: MicroserviceVariablesDTO;
}