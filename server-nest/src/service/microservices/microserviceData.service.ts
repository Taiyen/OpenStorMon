import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { MicroserviceData } from "@xormon/entity/microserviceData.entity";
import { Repository } from "typeorm";

@Injectable()
export class MicroserviceDataService {
  constructor(
    @InjectRepository(MicroserviceData) private microservicesDataRepository: Repository<MicroserviceData>,
  ) { }

  async saveMicroserviceData(data: MicroserviceData): Promise<boolean> {
    try {
        await this.microservicesDataRepository.save(data);
    } catch(e) {
        console.error(e);
        return false;
    }
    return true;
  }

  async getMicroserviceData(ms: string, hostcfg_id: string) {
    return this.microservicesDataRepository.findOneBy({microservice: ms, hostcfg_id: hostcfg_id})
  }
}