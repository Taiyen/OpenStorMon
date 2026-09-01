import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { MicroserviceJob } from "@xormon/entity/microserviceJobs.entity";
import { Repository } from "typeorm";

type MicroserviceJobType = {
    microservice: string,
    job: string,
    interval: number
}

@Injectable()
export class MicroserviceJobIntervalService {

    constructor(
        @InjectRepository(MicroserviceJob) private microservicesJobsRepository: Repository<MicroserviceJob>,
    ) { }

    async updateInterval(microservice: string, job: string, interval: number): Promise<boolean> {

        let update = await this.microservicesJobsRepository.createQueryBuilder()
            .update()
            .set({
                interval: interval
            })
            .where(
                "microservice = :microservice and job = :job",
                {
                    microservice: microservice,
                    job: job
                }
            )
            .execute();

        return update.affected && update.affected > 0 ? true : false;
    }

    async resetInterval(microserviceJob: MicroserviceJobType): Promise<boolean> {
        return await this.updateInterval(
            microserviceJob.microservice,
            microserviceJob.job,
            microserviceJob.interval
        );
    }

}