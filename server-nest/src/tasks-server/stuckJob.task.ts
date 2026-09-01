import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { JOB_STATUS } from '@xormon/common/constants/microserviceJob.constants';
import { HostCfg } from '@xormon/entity/hostcfg.entity';
import { MicroserviceJobStatus } from '@xormon/entity/microserviceJobsStatus.entity';
import { PM2 } from '@xormon/service/configuration/PM2';
import { LoggerFactory } from '@xormon/service/log/WinstonLogger';
import { Microservice } from '@xormon/service/microservices/Microservice';
import { In, IsNull, Not, Repository } from 'typeorm';
import * as winston from 'winston';
import { exec } from 'child_process';

const killProcessLine = (line: string) => {
    if(line.includes("grep")) return;
    const pid = line.split(/\s+/)[1];
    if (pid) {
        try {
            process.kill(parseInt(pid), "SIGTERM");
            console.log("Killed process: " + line.trim());
        } catch (error) {
            console.error("[DaemonKiller] Failed while killing process " + pid);
        }
    }
}

const killProcessBy = (pattern: string, all = false, hostcfgNames?: string[]) => {
    let command = `ps aux | grep ${pattern}`;
    exec(command, (err, stdout, stdin) => {
        if (err) throw err;
        const processes = stdout.trim().split("\n");
        for(const proc of processes){
            if(!all){
                let killProcess = true;
                for(const name of hostcfgNames){
                    if(proc.includes(name)){
                        killProcess = false;
                    }
                }
                if(killProcess){
                    killProcessLine(proc);
                }
            }else{
                killProcessLine(proc);
            }
        }
    });
}

@Injectable()
export class StuckJobTask implements OnApplicationShutdown {
    private logger = new Logger(StuckJobTask.name);
    private winstonLogger: winston.Logger;

    private MINUTES_5 = 5 * 60;

    constructor(
        @InjectRepository(MicroserviceJobStatus) private microserviceJobStatusRepository: Repository<MicroserviceJobStatus>,
        @InjectRepository(HostCfg) private hostcfgRepository: Repository<HostCfg>
    ) {
        this.winstonLogger = LoggerFactory('alerting');
    }

    onApplicationShutdown(signal?: string) {
        this.winstonLogger.close();
    }

    //@Cron(CronExpression.EVERY_5_MINUTES)
    async checkDeadTasks() {

        const runningJobs = await this.microserviceJobStatusRepository.findBy({
            end: IsNull()
        });

        for (const job of runningJobs) {

            if (job.start) {
                const duration = Math.floor(Date.now()/1000) - job.start;
                if(duration > this.MINUTES_5 && job.pid){
                    try {
                        process.kill(job.pid, 0)
                    } catch (error) {
                        job.status = JOB_STATUS.error;
                        job.end = Math.floor(Date.now()/1000);
                    }
                }

            } else {
                job.start = Date.now();
            }

        }

        await this.microserviceJobStatusRepository.save(runningJobs);
    }

    async killStuckDaemonProcesses(){

        const hostcfgs = await this.hostcfgRepository.find({
            where: {
                disabled: false,
                hw_type: In([HwTypeKey.SWIZ, HwTypeKey.SANNAV])
            }
        })

        const swizLabels = hostcfgs.filter(cfg => cfg.hw_type === "swiz").map(cfg => cfg.hostcfg_id);
        const sannavLabels = hostcfgs.filter(cfg => cfg.hw_type === "sannav").map(cfg => cfg.hostcfg_id);

        const activeLookup = ["swiz", "sannav"];

        let swizActive = false;
        let sannavActive = false;

        let list: any = await PM2.listServices();
        for(const service of list){
            if(activeLookup[0] === service.name){
                swizActive = service.pm2_env.status === 'online' ? true : false;
            }else if (activeLookup[1] === "sannav"){
                sannavActive = service.pm2_env.status === 'online' ? true : false;;
            }
        }
        try {
            !swizActive ? killProcessBy("svcperf", true) : killProcessBy("svcperf", false, swizLabels);
        } catch (error) {
            console.error(error);
        }
        try {
            !sannavActive ? killProcessBy("sannavperf", true) : killProcessBy("sannavperf", false, sannavLabels);
        } catch (error) {
            console.error(error);
        }

    }

    //@Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
    async checkNullStartTasks() {
        await this.microserviceJobStatusRepository.delete({
            start: IsNull(),
            end: Not(IsNull())
        });
    }

}