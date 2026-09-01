import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { JOB_STATUS } from '@xormon/common/constants/microserviceJob.constants';
import { HostCfgDTO } from '@xormon/common/hostCfgResponse.dto';
import { License } from '@xormon/config/License';
import { HostCfg } from '@xormon/entity/hostcfg.entity';
import { Microservice as MicroserviceEntity } from '@xormon/entity/microservice.entity';
import { MicroserviceJob } from '@xormon/entity/microserviceJobs.entity';
import { MicroserviceJobStatus } from '@xormon/entity/microserviceJobsStatus.entity';
import { MicroserviceVariables } from '@xormon/entity/microserviceVariables.entity';
import { TargetDestination } from '@xormon/entity/targetDestination.entity';
import { TargetDestinationHostcfg } from '@xormon/entity/targetDestinationHostcfg.entity';
import { App } from '@xormon/service/configuration/App';
import { MappedVariables, Variables } from '@xormon/service/configuration/Variables';
import { LoggerFactory } from '@xormon/service/log/WinstonLogger';
import { Microservice } from '@xormon/service/microservices/Microservice';
import { In, IsNull, MoreThan, Not, Repository } from 'typeorm';
import * as winston from 'winston';
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { ClassKey } from '@xormon/common/constants/class.constants';
import { HwTypeKey } from "../common/constants/hwTypeKey.constants";

type HostcfgWithDestinations = HostCfgDTO & { destinations?: { _target_destination: TargetDestination }[] };
type HostcfgJobMap = { [hostcfg_id: string]: { [job_key: string]: MicroserviceJob[] } }
type ScheduledJobsMap = { [time: number]: { [hw_type: string]: { [hostcfg_id: string]: MicroserviceJob[] } } };
type ScheduledJobsCounter = { [time: number]: number };
interface HostCfgByHwType {
  [hwType: string]: HostcfgWithDestinations[];
}

interface MicroserviceTaskData {
  jwt: string; // JWT token
  task: string; // 'fetch' | 'conf' | 'test'
  data: any; // hostcfg json data
  destinations?: { // target destinations
    destination: string // ip adress with prot & port
    token: string // destination token
  }[]
}

@Injectable()
export class MicroservicesTask implements OnApplicationShutdown {

  private offset = this.configService.get<number>('APP_JOB_OFFSET');
  private readonly JOB_TYPES = ['fetch', 'conf', 'test', "FETCH", "CONF", "TEST", "perf", "PERF"];

  private scheduledJobs: ScheduledJobsMap = null;
  private rescheduledHostcfgIdJobs: Record<string, Set<string>> = {}

  private winstonLogger: winston.Logger;


  constructor(
    private configService: ConfigService,
    @InjectRepository(MicroserviceEntity) private microservicesRepository: Repository<MicroserviceEntity>,
    @InjectRepository(MicroserviceJob) private microservicesJobsRepository: Repository<MicroserviceJob>,
    @InjectRepository(MicroserviceJobStatus) private microservicesJobsStatusRepository: Repository<MicroserviceJobStatus>,
    @InjectRepository(HostCfg) private hostcfgRepository: Repository<HostCfg>,
    @InjectRepository(TargetDestination) private targetDestinationRepository: Repository<TargetDestination>,
    @InjectRepository(TargetDestinationHostcfg) private targetDestinationHostcfgRepository: Repository<TargetDestinationHostcfg>,
    @InjectRepository(MicroserviceVariables) private microserviceVariablesRepository: Repository<MicroserviceVariables>,
    private eventEmitter: EventEmitter2
  ) {
    this.winstonLogger = LoggerFactory('microservices');
  }

  onApplicationShutdown(signal?: string) {
    this.winstonLogger.close();
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async handleInterval() {

    if (!App.isProduction() && !(await App.isMaster())) {
      return;
    }

    const hostcfgSpecificJobs = await this.getHostcfgSpecificJobs();

    if (new Date().getMinutes() % 60 === 0 || this.scheduledJobs === null) {
      await this.rescheduledJobs(hostcfgSpecificJobs);
    }

    const modulo = this.offset !== undefined ? +this.offset : 0;

    // Get all hostcfgs by hwType (non-disabled, non-ignored)
    const hostcfgs = await this.getHostcfgByHwType();

    const globalVariables = await Variables.getAllKeys();

    // i need licensed technologies to check if i can add hpe-oneview specific info to variables for microservices that need it
    const [technologies, trial] = await License.getTechnologiesWithLimits(undefined, false);

    const hasLicense = Object.keys(technologies).length !== 0;
    //const hasLicense = await License.hasAnyValid();

    // Get global destinations
    const globalDestinations = !hasLicense ? [] : await this.targetDestinationRepository.findBy({
      target_destination_id: Not(
        In(
          (await this.targetDestinationHostcfgRepository.find())
            .map(destinationHostcfg => destinationHostcfg.target_destination_id)
        )
      )
    });

    // get jobs for all microservices and group them by hw_type
    const jobsByHwType = await this.getMicroservicesJobs(Object.keys(hostcfgs));

    const jwt = require('jsonwebtoken');
    const nowInMinutes = Math.floor(Date.now() / 60000);
    const secret = App.getSecret();
    const microservices = await this.getMicroservices(Object.keys(hostcfgs));
    const promises = [];
    const version = App.getVersion();

    // Iterate through microservices
    for (const microserviceIndex in microservices) {
      const jobs = jobsByHwType[microservices[microserviceIndex].microservice] || [];

      // Iterate through jobs
      for (const jobIndex in jobs) {
        if (nowInMinutes % jobs[jobIndex].interval === modulo) {
          const microservice = new Microservice();
          await microservice.init(microservices[microserviceIndex].microservice);// Process active microservices
          if (microservice.hw_type && microservice.isActive()) {
            try {
              const token = await jwt.sign({ microservice: microservice.microservice }, secret);
              const hostCfg = hostcfgs[microservice.hw_type];

              if (!hostCfg) continue;

              const hwTypeVariables = await Variables.getAllKeys(microservice.hw_type);
              const concurrence = hwTypeVariables.concurrence
                ? parseInt(hwTypeVariables.concurrence)
                : jobs[jobIndex].concurrence;

              // Iterate through host configurations
              for (const hostIndex in hostCfg) {
                if (this.rescheduledHostcfgIdJobs[hostCfg[hostIndex].hostcfg_id] && this.rescheduledHostcfgIdJobs[hostCfg[hostIndex].hostcfg_id].has(jobs[jobIndex].job.toLowerCase())) {
                  this.winstonLogger.log("info", `MicroservicesTask: Skipping job ${jobs[jobIndex].job} for hostcfg ${hostCfg[hostIndex].label} as it is scheduled`);
                  continue;
                }
                if (hostcfgSpecificJobs[hostCfg[hostIndex].hostcfg_id]
                  && hostcfgSpecificJobs[hostCfg[hostIndex].hostcfg_id][jobs[jobIndex].job]
                  && hostcfgSpecificJobs[hostCfg[hostIndex].hostcfg_id][jobs[jobIndex].job].length > 0) {
                  this.winstonLogger.log("info", `MicroservicesTask: Skipping job ${jobs[jobIndex].job} for hostcfg ${hostCfg[hostIndex].label} as it has a specific interval`);
                  continue;
                }

                // Add licensed technology info to variables if hw_type is HPE OneView
                if (microservice.hw_type == HwTypeKey.HPEONEVIEW) {
                  hwTypeVariables['limit'] = `${technologies[ClassKey.SERVERSP]?.limit}` || undefined;
                }

                promises.push(this.sendHostcfgJob(microservice, hostCfg[hostIndex], jobs[jobIndex], concurrence, { ...globalVariables, ...hwTypeVariables }, version, token, globalDestinations));
              }
            } catch (e) {
              console.error(`MicroservicesTaskError: ${e}`);
            }
          } else if (microservices[microserviceIndex].onStartup && !microservice.isActive()) {
            this.winstonLogger.log('info', `Microservice: ${microservice.microservice} is not active!`);
            this.eventEmitter.emit('message.created', {
              event: 'message',
              message: {
                url: 'localhost:8443',
                header: 'Microservice',
                text: `Microservice: ${microservice.microservice} is not active!`,
                level: 'warning',
                timestamp: Date.now(),
              },
            });
          }
        }
      }
    }
    for (const hostcfg_id in hostcfgSpecificJobs) {

      for (const jobKey in hostcfgSpecificJobs[hostcfg_id]) {
        this.winstonLogger.log("info", `MicroservicesTask: Processing specific job ${jobKey} for hostcfg ID ${hostcfg_id}`);
        //will never have more than one dont know why i did it like this
        //but too lazy to do normal type
        const jobs = hostcfgSpecificJobs[hostcfg_id][jobKey];
        for (const job of jobs) {
          const hw_type = job.microservice;
          if (nowInMinutes % job.interval === modulo) {
            const microservice = new Microservice();
            await microservice.init(hw_type);// Process active microservices
            if (microservice.hw_type && microservice.isActive()) {
              try {
                const token = await jwt.sign({ microservice: microservice.microservice }, secret);
                const hostcfg = hostcfgs[microservice.hw_type]?.find(h => h.hostcfg_id === hostcfg_id);
                if (!hostcfg) continue;
                const hwTypeVariables = await Variables.getAllKeys(microservice.hw_type);
                const concurrence = hwTypeVariables.concurrence
                  ? parseInt(hwTypeVariables.concurrence)
                  : job.concurrence;
                promises.push(this.sendHostcfgJob(microservice, hostcfg, job, concurrence, { ...globalVariables, ...hwTypeVariables }, version, token, globalDestinations));
              } catch (e) {
                console.error(`MicroservicesTaskError: ${e}`);
              }
            }
          }
        }
      }
    }
    const minute = new Date().getMinutes();
    if (this.scheduledJobs[minute]) {
      for (const hw_type in this.scheduledJobs[minute]) {
        const microservice = new Microservice();
        await microservice.init(hw_type);// Process active microservices
        if (microservice.hw_type && microservice.isActive()) {
          try {
            const token = await jwt.sign({ microservice: microservice.microservice }, secret);
            const hwTypeVariables = await Variables.getAllKeys(microservice.hw_type);
            const concurrence = hwTypeVariables.concurrence
              ? parseInt(hwTypeVariables.concurrence)
              : 3;
            for (const hostcfg_id in this.scheduledJobs[minute][hw_type]) {
              const hostcfg = hostcfgs[microservice.hw_type]?.find(h => h.hostcfg_id === hostcfg_id);
              if (!hostcfg) continue;
              for (const job of this.scheduledJobs[minute][hw_type][hostcfg_id]) {
                promises.push(this.sendHostcfgJob(microservice, hostcfg, job, concurrence, { ...globalVariables, ...hwTypeVariables }, version, token, globalDestinations));
              }
            }
          } catch (e) {
            console.error(`MicroservicesTaskError: ${e}`);
          }
        }
      }
    }

    await Promise.all(promises);

  }

  async getMicroservices(hwTypes: string[]): Promise<MicroserviceEntity[]> {
    return this.microservicesRepository.findBy({
      hw_type: In(hwTypes)
    });
  }

  async getMicroservicesJobs(hwTypes: string[]): Promise<{ [hw_type: string]: MicroserviceJob[]; }> {
    const jobsByHwType: { [hw_type: string]: MicroserviceJob[]; } = {};

    // get jobs
    const jobs = await this.microservicesJobsRepository.find({
      where: {
        microservice: In(hwTypes)
      }
    });

    // get variables (for custom intervals)
    const variables = await this.microserviceVariablesRepository.find({
      where: {
        hw_type: In(hwTypes),
        key: In(jobs.map(job => job.job))
      }
    });

    for (const job of jobs) {
      const variable = variables.find(variable => variable.hw_type === job.microservice && variable.key === job.job);
      if (!jobsByHwType[job.microservice]) {
        jobsByHwType[job.microservice] = [];
      }
      jobsByHwType[job.microservice].push({
        ...job,
        interval: variable ? parseInt(variable.value) : job.interval
      });
    }

    return jobsByHwType;
  }

  async sendHostcfgJob(microservice: Microservice, hostcfg: HostcfgWithDestinations, job: MicroserviceJob, concurrence: number, variables: MappedVariables, version: string, token: string, globalDestinations: TargetDestination[]) {
    const activeJobs = await this.getMicroservicesActiveJobs(
      microservice.microservice,
      job.job,
      hostcfg.label
    );
    const hostCfgVariables = await Variables.getAllKeys(null, hostcfg.hostcfg_id);
    let hostcfgConcurrence = hostCfgVariables.concurrence ? parseInt(hostCfgVariables.concurrence) : concurrence;
    // Execute job if within concurrency limits
    if (activeJobs.length <= hostcfgConcurrence) {

      // Merge host configuration variables
      let data = hostcfg.data;
      const allHostCfgVariables = {
        ...variables,
        ...hostCfgVariables
      };

      if (hostcfg.ignore_health_status) {
        data.ignore_health_status = String(hostcfg.ignore_health_status);
      }

      if (Object.keys(allHostCfgVariables).length > 0) {
        data = { ...allHostCfgVariables, ...hostcfg.data };
      }

      if (!data.microservice)
        data.microservice = microservice.hw_type;

      const hostCfgData = this.extractHostCfgData(hostcfg);
      // Add version to hostCfgData
      if(!version) version = App.getVersion();
      hostCfgData.version_proxy = version;

      // Prepare message with destinations
      const message = this.prepareMessageWithDestinations(
        token,
        job.job,
        data,
        { ...hostCfgData, microservice: microservice.hw_type },
        hostcfg.destinations,
        globalDestinations,
        hostcfg.hostcfg_id,
        hostcfg.label
      );

      this.winstonLogger.log(
        'info',
        `[Scheduled job] Service: ${microservice.microservice} [${job.job}] -> ${hostcfg.label}: SEND JOB`
      );

      // Send message
      const messageString = JSON.stringify(message);
      const promise = microservice.sendData(messageString)
        .then((receivedData) => {
          // console.log("Received data:", receivedData);
        })
        .catch((error) => {
          this.winstonLogger.log(
            'error',
            `[Scheduled job] Service: ${microservice.microservice} [${job.job}] -> ${hostcfg.label}: ERROR ${error}`
          );
        })

      return promise;

    } else {
      this.winstonLogger.log(
        'warn',
        `[Scheduled job] Service: ${microservice.microservice} [${job.job}] -> ${hostcfg.label}: Maximum jobs running (${activeJobs.length}) for this task. Skipping.`
      );
    }
  }

  async getMicroservicesActiveJobs(microservice, job, identification): Promise<MicroserviceJobStatus[]> {
    let seconds = 3600;
    let nowMinusSeconds = Math.floor(Date.now() / 1000 - seconds);
    const activeJobs = await this.microservicesJobsStatusRepository.find({
      where:
      {
        microservice: microservice,
        job: job,
        identification: identification,
        status: In([JOB_STATUS.unknown, JOB_STATUS.running]),
        start: MoreThan<number>(nowMinusSeconds)

      }
    })
    return activeJobs;
  }
  async getHostcfgSpecificJobs(): Promise<HostcfgJobMap> {
    const jobs = await this.microserviceVariablesRepository.find({
      where: {
        hw_type: IsNull(),
        key: In(this.JOB_TYPES),
        hostcfg_id: Not(IsNull())
      },
      relations: {
        _hostcfg_id: true
      }
    });
    const jobByHostcfg: HostcfgJobMap = {};
    for (const job of jobs) {
      if (!jobByHostcfg[job.hostcfg_id]) {
        jobByHostcfg[job.hostcfg_id] = {};
      }
      if (!jobByHostcfg[job.hostcfg_id][job.key.toLowerCase()]) {
        jobByHostcfg[job.hostcfg_id][job.key.toLowerCase()] = [];
      }
      jobByHostcfg[job.hostcfg_id][job.key.toLowerCase()].push({
        microservice: job._hostcfg_id.hw_type,
        job: job.key.toLowerCase(),
        interval: parseInt(job.value),
        timeout: 20,
        concurrence: 3
      });
    }

    return jobByHostcfg;
  }

  private getFreshJobSchedules(): [ScheduledJobsCounter, ScheduledJobsMap] {
    const jobTimeCounter: ScheduledJobsCounter = {};
    const scheduledJobs: ScheduledJobsMap = {};
    for (let i = 0; i < 60; i++) {
      jobTimeCounter[i] = 0;
      scheduledJobs[i] = {};
    }
    return [jobTimeCounter, scheduledJobs];
  }

  private async getRescheduleJobData(omitHostcfgs: HostcfgJobMap): Promise<[MicroserviceVariables[], HostCfg[]]> {
    const microservicesToReschedule = await this.microservicesRepository.find({
      where: {
        hw_type_entity: {
          class: In([ClassKey.VIRTUALIZATION, ClassKey.CONTAINER])
        }
      }
    })
    const hw_types = microservicesToReschedule.map(m => m.hw_type);
    const hostcfgs = (await this.hostcfgRepository.findBy({
      hw_type: In(hw_types)
    })).filter(hc => !omitHostcfgs[hc.hostcfg_id]);

    const jobs = await this.microserviceVariablesRepository.find({
      where: {
        hw_type: In(hw_types),
        key: In(this.JOB_TYPES),
        hostcfg_id: IsNull()
      }
    });

    return [jobs, hostcfgs];
  }

  async rescheduledJobs(omitHostcfgs: HostcfgJobMap) {
    const [jobTimeCounter, scheduledJobs] = this.getFreshJobSchedules();
    const [jobs, hostcfgs] = await this.getRescheduleJobData(omitHostcfgs);

    const hw_type_job_map = {};
    for (const job of jobs) {
      if (!hw_type_job_map[job.hw_type]) {
        hw_type_job_map[job.hw_type] = {};
      }
      hw_type_job_map[job.hw_type][job.key.toLowerCase()] = {
        interval: parseInt(job.value),
        timeout: 20,
        concurrence: 3,
        job: job.key.toLowerCase(),
        hw_type: job.hw_type
      };
    }

    for (const hostcfg of hostcfgs) {
      this.rescheduledHostcfgIdJobs[hostcfg.hostcfg_id] = new Set<string>(Object.keys(hw_type_job_map[hostcfg.hw_type] || {}));
      for (const jobKey in hw_type_job_map[hostcfg.hw_type]) {
        const job = hw_type_job_map[hostcfg.hw_type][jobKey];
        let smallestTime = 0;
        for (let time = 0; time < job.interval; time++) {
          if (jobTimeCounter[time] < jobTimeCounter[smallestTime]) {
            smallestTime = time;
          }
        }
        for (let i = smallestTime; i < 60; i += job.interval) {
          jobTimeCounter[i]++;
          if (!scheduledJobs[i][hostcfg.hw_type]) {
            scheduledJobs[i][hostcfg.hw_type] = {};
          }
          scheduledJobs[i][hostcfg.hw_type][hostcfg.hostcfg_id] = scheduledJobs[i][hostcfg.hw_type][hostcfg.hostcfg_id] || [];
          scheduledJobs[i][hostcfg.hw_type][hostcfg.hostcfg_id].push(job);
        }
      }
    }
    this.scheduledJobs = scheduledJobs;
  }

  async getHostcfgByHwType() {
    let hostcfgs = await this.hostcfgRepository.find({
      where: {
        disabled: false,
        target: false
      }, relations: {
        hw_type_entity: true,
        destinations: {
          _target_destination: true
        }
      },
    })

    let hostcfgsWithDestinations: HostcfgWithDestinations[] = await License.checkHostcfgLimits(hostcfgs);

    let hostcfgByHwType: HostCfgByHwType = {};
    for (const hostcfg of hostcfgsWithDestinations) {
      if (hostcfg.limited === false) {
        if (hostcfgByHwType[hostcfg.hw_type]) {
          hostcfgByHwType[hostcfg.hw_type].push(hostcfg);
        } else {
          hostcfgByHwType[hostcfg.hw_type] = [hostcfg];
        }
      }
    }

    return hostcfgByHwType;
  }

  async hostCfg(hw_type: string): Promise<HostCfg[]> {
    return await this.hostcfgRepository.findBy({ hw_type: hw_type, disabled: false });
  }

  /**
   * Prepares a message object with destinations appended.
   */
  private prepareMessageWithDestinations(
    token: string,
    job: string,
    data: any,
    hostCfgData: Record<string, string | Array<string>>,
    hostDestinations: any,
    globalDestinations: any,
    hostcfg_id: string,
    hostalias: string
  ): MicroserviceTaskDataDTO {
    let message: MicroserviceTaskDataDTO = {
      jwt: token,
      task: job,
      data: data,
      destinations: hostDestinations ? hostDestinations.map(destination => ({
        destination: destination._target_destination.destination,
        port: destination._target_destination.port,
        token: destination._target_destination.token,
        data: hostCfgData
      })) : undefined
    };

    // Append global destinations
    if (globalDestinations && globalDestinations.length >= 1) {
      message.destinations = message.destinations
        ? message.destinations.concat(globalDestinations.map(destination => ({
          destination: destination.destination,
          port: destination.port,
          token: destination.token,
          data: hostCfgData
        })))
        : globalDestinations.map(destination => ({
          destination: destination.destination,
          port: destination.port,
          token: destination.token,
          data: hostCfgData
        }));
    }

    if (!message.data.hostcfg_id) {
      message.data.hostcfg_id = hostcfg_id;
    }
    if (!message.data.hostalias) {
      message.data.hostalias = hostalias;
    }

    return message;
  }

  /**
   * Extracts host configuration data.
   */
  private extractHostCfgData(hostCfg: HostCfgDTO): Record<string, string | Array<string>> {
    let hostCfgData: Record<string, string | Array<string>> = {};
    if (hostCfg.data.device) {
      hostCfgData.device = hostCfg.data.device;
    }
    if (hostCfg.data.node1Host) {
      hostCfgData.node1Host = hostCfg.data.node1Host;
    }
    if (hostCfg.data.node2Host) {
      hostCfgData.node2Host = hostCfg.data.node2Host;
    }
    if (hostCfg.data.host) {
      hostCfgData.host = hostCfg.data.host;
    }
    if (hostCfg.data.apiHost) {
      hostCfgData.apiHost = hostCfg.data.apiHost;
    }
    if (hostCfg.data.snmpHost) {
      hostCfgData.snmpHost = hostCfg.data.snmpHost;
    }
    if (hostCfg.data.hosts && hostCfg.data.hosts.length > 0) {
      hostCfgData.hosts = hostCfg.data.hosts;
    }
    if (hostCfg.data.sshHost) {
      hostCfgData.sshHost = hostCfg.data.sshHost;
    }

    if (hostCfg.ignore_health_status) {
      hostCfgData.ignore_health_status = String(hostCfg.ignore_health_status);
    }

    if (hostCfg.data.managementUrl) {
      hostCfgData.managementUrl = hostCfg.data.managementUrl;
    }

    if (hostCfg.data.description) {
      hostCfgData.description = hostCfg.data.description;
    }

    if (hostCfg.vendor_key) {
      hostCfgData.vendor_key = hostCfg.vendor_key;
    }

    if (hostCfg.model_key) {
      hostCfgData.model_key = hostCfg.model_key;
    }

    return hostCfgData;
  }

}
