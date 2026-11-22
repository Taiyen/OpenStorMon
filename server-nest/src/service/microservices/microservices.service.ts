import { HttpStatus, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { BackendService } from '@dto/backendResponse.dto';
import { MicroserviceRequestDTO } from '@dto/microserviceRequest.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { HostCfg } from '@entity/hostcfg.entity';
import { Microservice as MicroserviceEntity } from '@entity/microservice.entity';
import { MicroserviceJob } from '@entity/microserviceJobs.entity';
import { MicroserviceJobStatus } from '@entity/microserviceJobsStatus.entity';
import { XormonException } from '@xormon/exception/xormon.exception';
import { In, IsNull, Not, Repository } from 'typeorm';
import { App } from '../configuration/App';
import { PM, ServiceDefinition } from '../configuration/PM';
import { Microservice } from './Microservice';
import { MicroserviceVariables } from '@entity/microserviceVariables.entity';
import { Crypto } from '@xormon/service/configuration/Crypto';
import { Variables } from '../configuration/Variables';
import { LinuxRouterHandler } from "./LinuxRouterHandler";
import { Settings } from "../configuration/Settings";
import { resolve } from "path";
import { getSelfMonitoringAgent } from "../menu/menu/Linux";

type JobsMap = {
  [microservice: string]: {
    [job: string]: MicroserviceJob;
  };
};

@Injectable()
export class MicroservicesService implements OnApplicationBootstrap {
  private logger = new Logger(MicroservicesService.name);

  constructor(
    @InjectRepository(MicroserviceEntity) private microservicesRepository: Repository<MicroserviceEntity>,
    @InjectRepository(MicroserviceJob) private microservicesJobsRepository: Repository<MicroserviceJob>,
    @InjectRepository(MicroserviceJobStatus) private microservicesJobsStatusRepository: Repository<MicroserviceJobStatus>,
    @InjectRepository(HostCfg) private hostcfgRepository: Repository<HostCfg>,
    @InjectRepository(MicroserviceVariables) private microserviceVariablesRepository: Repository<MicroserviceVariables>,
  ) { }


  async onApplicationBootstrap() {

    if (!PM.isRunning() || !PM.isMasterBackend()) {
      return;
    }

    this.logger.log(`Initializing microservices`);

    // restart metrics-server
    try {
      await PM.restartService("metrics-server");
      await PM.restartService("tasks-server");
    } catch (e) {
      this.logger.warn(`[process manager restart] Failed to restart core services: ${e}`);
    }

    // metrics server scaling
    const os = require('os');
    const cpus = os.cpus().length;
    this.logger.log(`[metrics-server scaling] ${cpus} cores detected`);
    if (cpus > 4) {
      const base = 2;
      const max = 4; // max 4 more
      let toSpawn = (cpus / 2) - base;
      let taskScale = 0;
      toSpawn = Math.floor(toSpawn);
      if (toSpawn > max) {
        taskScale = 1;
        toSpawn = max;
      } else if (toSpawn > 2) {
        taskScale = 1;
        toSpawn--;
      }
      if (toSpawn > 0) {
        this.logger.log(`[metrics-server scaling] spawning ${toSpawn} process${toSpawn > 1 ? "es" : ""}`);
        await PM.scale('metrics-server', toSpawn + base);
      }
      if (taskScale > 0) {
        this.logger.log(`[tasks-server scaling] spawning ${taskScale} process${taskScale > 1 ? "es" : ""}`);
        await PM.scale('tasks-server', taskScale + 1);
      }
    }

    // always start for analyzer testing
    this.startAnalyzerService();

    // golang-linux service
    this.startGolangLinuxService().then(() => {
      // golang agent
      setTimeout(() => {
        this.startAgentService();
      }, 5000);
    });

    // otel exporter; only starts if the binary has been built
    this.startOtelExporterService();



    const jobsToSave: { job: string, interval: number, microservice: string; }[] = [];
    const jobsToSaveMsVar: { job: string, interval: number, microservice: string; }[] = [];
    const jobs = Microservice.jobs();
    const msVarDefaults = Microservice.defaultMsVariables();
    const defaultMsVarsToSave: Partial<MicroserviceVariables>[] = [];


    const savedJobs = await this.microserviceVariablesRepository.findBy({
      hw_type: In(jobs.map(j => j.microservice)),
      key: In(jobs.map(j => j.job))
    });
    const savedDebugs = await this.microserviceVariablesRepository.findBy({
      hw_type: In(jobs.map(j => j.microservice)),
      key: "debug"
    });
    const savedMsVars = await this.microserviceVariablesRepository.findBy({
      hw_type: In(msVarDefaults.map(j => j.hw_type)),
      key: In(msVarDefaults.map(v => v.key))
    });

    for (const job of jobs) {
      const variableJob = savedJobs.find(j => j.key === job.job && j.hw_type === job.microservice);
      const debugVar = savedDebugs.find(j => j.hw_type === job.microservice);
      if (!debugVar && job.job === "fetch") {
        jobsToSaveMsVar.push({
          job: "debug",
          interval: 0,
          microservice: job.microservice
        });
      }
      if (!variableJob) {
        jobsToSaveMsVar.push({
          job: job.job,
          interval: job.interval,
          microservice: job.microservice
        });
        jobsToSave.push({
          job: job.job,
          interval: job.interval,
          microservice: job.microservice
        });
      } else {
        jobsToSave.push({
          job: variableJob.key,
          interval: parseInt(variableJob.value),
          microservice: variableJob.hw_type
        });
      }
    }

    for (const msVarDefault of msVarDefaults) {
      const variable = savedMsVars.find(v => v.key === msVarDefault.key && v.hw_type === msVarDefault.hw_type);
      if (!variable) {
        defaultMsVarsToSave.push(msVarDefault);
      }
    }

    // synchronization of definitions
    const msList = Microservice.list();

    // first sync
    const osAgent = await this.microservicesRepository.findOneBy({ hw_type: 'linux' });
    if (!osAgent) {
      const osAgentIndex = msList.findIndex(ms => ms.hw_type === 'linux');
      if (osAgentIndex !== -1) {
        msList[osAgentIndex].onStartup = true;
      }
    }
    await this.microserviceVariablesRepository.save([...jobsToSaveMsVar.map(j => {
      return {
        key: j.job,
        value: j.interval.toString(),
        hw_type: j.microservice
      };
    }), ...defaultMsVarsToSave]);
    await this.microservicesRepository.save(msList);
    await this.microservicesJobsRepository.save(jobsToSave);

    if (App.isProduction() || await App.isMaster()) {
      // start microservices
      this.startServicesFromDB();

      // add restart listener
      this.addRestartListener();

    } else {
      let microservices = await this.microservicesRepository.find();
      for (let i = 0; i < microservices.length; i++) {
        await this.stopService(microservices[i].microservice);
      }
    }
  }

  async startGolangLinuxService(): Promise<void> {
    const golangLinuxLabel = 'linux-go';

    const jwt = require('jsonwebtoken');

    let token = await jwt.sign({ microservice: golangLinuxLabel }, App.getSecret());

    const settings = await Settings.get({
      prefix: 'CERT'
    });

    let keyFile, crtFile: string = "";

    if (settings['CERT_KEY'] && settings['CERT_KEY'].length >= 1) {
      keyFile = resolve(settings['CERT_KEY']);
      crtFile = resolve(settings['CERT_CRT']);
    } else {
      keyFile = resolve('ssl/xormon.key');
      crtFile = resolve('ssl/xormon.crt');
    }

    const golangLinuxRouterDefinition: ServiceDefinition = {
      name: golangLinuxLabel + '-router',
      script: `./microservices/${golangLinuxLabel}/bin/linux-router`,
      cwd: `./microservices/${golangLinuxLabel}`,
      error_file: `${App.LOGS_PATH}/${golangLinuxLabel}-router-error.log`,
      out_file: `${App.LOGS_PATH}/${golangLinuxLabel}-router.log`,
      env: {
        APP_TOKEN: token,
        DB_HOST: process.env['DB_HOST'],
        DB_PORT: process.env['DB_PORT'],
        DB_USERNAME: process.env['DB_USERNAME'],
        DB_PASSWORD: await Crypto.decrypt(process.env['DB_PASSWORD']),
        DB_DATABASE: process.env['DB_DATABASE']
      }
    };

    const selfMon = await getSelfMonitoringAgent();

    const golangLinuxDefinition: ServiceDefinition = {
      name: golangLinuxLabel + '-service',
      script: `./microservices/${golangLinuxLabel}/bin/linux-service`,
      error_file: `${App.LOGS_PATH}/${golangLinuxLabel}-service-error.log`,
      out_file: `${App.LOGS_PATH}/${golangLinuxLabel}-service.log`,
      env: {
        APP_TOKEN: token,
        APP_PORT: process.env["APP_PORT"] || '443',
        DB_HOST: process.env['DB_HOST'],
        DB_PORT: process.env['DB_PORT'],
        DB_USERNAME: process.env['DB_USERNAME'],
        DB_PASSWORD: await Crypto.decrypt(process.env['DB_PASSWORD']),
        DB_DATABASE: process.env['DB_DATABASE'],
        METRICS_SERVER_PORT: process.env["METRICS_SERVER_PORT"] || '3030',
        SSL_CRT_PATH: crtFile,
        SSL_KEY_PATH: keyFile,
        SELF_MON_UUID: selfMon ? selfMon.item_id : "",
        CA_CERT: process.env['CA_CERT'] || undefined,
        CLIENT_KEY: process.env['CLIENT_KEY'] || undefined,
        CLIENT_CERT: process.env['CLIENT_CERT'] || undefined,
      }
    };

    //initial config to golang-router
    const config = await LinuxRouterHandler.buildConfigFromVariables();


    try {
      // start golang-linux-router
      await PM.registerService(golangLinuxRouterDefinition);

      // check if started
      const golangLinuxRouter = await PM.describeService(golangLinuxLabel + '-router');
      if (!golangLinuxRouter.active) {
        this.logger.warn("Failed to start golang-linux-router service");
      }

      // start golang-linux-service
      await PM.registerService(golangLinuxDefinition);
      this.logger.log("Golang-linux services started");

      // check if started
      const golangLinux = await PM.describeService(golangLinuxLabel + '-service');
      if (!golangLinux.active) {
        this.logger.warn("Failed to start golang-linux-service service");
      }

      await new Promise(resolve => setTimeout(resolve, 1000)); // wait for router to be ready
      await LinuxRouterHandler.sendRouterConfig(config, this.logger); // send config again to ensure it's applied
    } catch (e) {
      this.logger.warn("Failed to register golang-linux services");
      this.logger.warn(`[Golang Linux Services]: ${e}`);
    }
  }

  /**
   * OpenTelemetry exporter.
   *
   * Reads the metrics schema directly and gets the plan, destinations and
   * resource attributes from our own control plane, so it needs both a DB
   * connection and a microservice token. DB_PASSWORD is decrypted here because
   * the value in .env is AES encrypted with the app secret - only this side can
   * read it.
   */
  async startOtelExporterService(): Promise<void> {
    const otelLabel = 'otel-exporter';

    const jwt = require('jsonwebtoken');
    const token = await jwt.sign({ microservice: otelLabel }, App.getSecret());

    const settings = await Settings.get({ prefix: 'CERT' });
    const crtFile = settings['CERT_KEY'] && settings['CERT_KEY'].length >= 1
      ? resolve(settings['CERT_CRT'])
      : resolve('ssl/xormon.crt');

    const definition: ServiceDefinition = {
      name: otelLabel,
      script: `./microservices/${otelLabel}/bin/${otelLabel}`,
      cwd: `./microservices/${otelLabel}`,
      error_file: `${App.LOGS_PATH}/${otelLabel}-error.log`,
      out_file: `${App.LOGS_PATH}/${otelLabel}.log`,
      env: {
        APP_TOKEN: token,
        APP_PORT: process.env['APP_PORT'] || '443',
        // the exporter verifies our control plane against this cert
        SSL_CRT_PATH: crtFile,
        DB_HOST: process.env['DB_HOST'],
        DB_PORT: process.env['DB_PORT'],
        DB_USERNAME: process.env['DB_USERNAME'],
        DB_PASSWORD: await Crypto.decrypt(process.env['DB_PASSWORD']),
        DB_DATABASE: process.env['DB_DATABASE'],
      }
    };

    try {
      await PM.registerService(definition);

      const service = await PM.describeService(otelLabel);
      if (!service.active) {
        this.logger.warn('Failed to start otel-exporter service');
        return;
      }
      this.logger.log('OTel exporter service started');
    } catch (e) {
      this.logger.warn(`[OTel Exporter]: ${e}`);
    }
  }

  async startAnalyzerService(): Promise<void> {
    const analyzerLabel = 'analyzer';

    const definition: ServiceDefinition = {
      name: analyzerLabel,
      script: `./microservices/${analyzerLabel}/analyzer-service.py`,
      cwd: `./microservices/${analyzerLabel}`,
      error_file: `${App.LOGS_PATH}/${analyzerLabel}-error.log`,
      out_file: `${App.LOGS_PATH}/${analyzerLabel}.log`,
      interpreter: `${App.ROOT_PATH}/server-nest/venv/bin/python3`,
      env: {
        DB_HOST: process.env['DB_HOST'],
        DB_PORT: process.env['DB_PORT'],
        DB_USERNAME: process.env['DB_USERNAME'],
        DB_PASSWORD: await Crypto.decrypt(process.env['DB_PASSWORD']),
        DB_DATABASE: process.env['DB_DATABASE']
      }
    };

    if (!App.isProduction()) {
      definition.watch_paths = [`microservices/${analyzerLabel}/`];
    }

    try {
      // start analyzer
      await PM.registerService(definition);

      // check if started
      const analyzer = await PM.describeService(analyzerLabel);
      if (!analyzer.active) {
        this.logger.warn("Failed to start analyzer service");
      }
    } catch (e) {
      this.logger.warn("Failed to register analyzer service");
      this.logger.warn(`[Analyzer]: ${e}`);
    }
  }

  async startAgentService(): Promise<void> {
    const definition: ServiceDefinition = {
      name: 'xormon-agent',
      script: `./microservices/linux-go/bin/xormon-agent`,
      cwd: `./microservices/linux-go/bin`,
      error_file: `${App.LOGS_PATH}/xormon-agent-error.log`,
      out_file: `${App.LOGS_PATH}/xormon-agent.log`,
    };

    try {
      // start agent
      await PM.registerService(definition);

      // check if started
      const agent = await PM.describeService('xormon-agent');
      if (!agent.active) {
        this.logger.warn("Failed to start xormon-agent service");
      }
      this.logger.log("OpenStorMon agent service started");
    } catch (e) {
      this.logger.warn("Failed to register xormon-agent service");
      this.logger.warn(`[OpenStorMon Agent]: ${e}`);
    }
  }

  async addRestartListener(): Promise<void> {
    try {
      await PM.subscribeRestartListener();
      const jwt = require('jsonwebtoken');
      process.on('xormon:worker:online' as any, async (msg: any) => {
        const serviceName: string = msg?.name;
        if (!serviceName) return;
        const serviceDef = Microservice.list().find(s => s.microservice === serviceName);
        if (!serviceDef?.needConf) return;
        this.logger.log(`[PM Subscriber] Service online: ${serviceName}, sending configuration`);
        const ms = new Microservice();
        await ms.init(serviceName);
        setTimeout(async () => {
          const token = await jwt.sign({ microservice: ms.microservice }, App.getSecret());
          const message = { jwt: token, microservice: ms.microservice };
          try {
            await ms.sendData(JSON.stringify(message));
          } catch (error) {
            this.logger.error('[' + ms.microservice + '] unable to send configuration after restart');
          }
        }, 3000);
      });
    } catch (error) {
      this.logger.error("Failed to subscribe to process manager restart listener");
      this.logger.error(`[PM Restart Listener]: ${error}`);
    }
  }

  async startServicesFromDB(): Promise<void> {
    // init microservices from db
    const path = require('path');
    const jwt = require('jsonwebtoken');
    let defaultRegistered: string[] = ['linux'];

    let hostcfgHwTypes = (await this.hostcfgRepository.find())
      .map(hostcfg => hostcfg.hw_type);
    hostcfgHwTypes = hostcfgHwTypes.filter(function (hwType: string, pos: number) {
      return hostcfgHwTypes.indexOf(hwType) == pos;
    });
    defaultRegistered = defaultRegistered.concat(hostcfgHwTypes);

    let services = [];
    const secret = App.getSecret();

    // stop all running non-onStartup services
    let otherMicroservices = await this.microservicesRepository.findBy({
      onStartup: false,
      hw_type: Not(In(defaultRegistered))
    });
    for (let otherMs of otherMicroservices) {
      this.stopService(otherMs.microservice);
    }

    // onStartup services & linux service
    let microservices = await this.microservicesRepository.find({
      where: [
        { onStartup: true },
        { microservice: In(defaultRegistered) }
      ]
    });

    for (const microservice of microservices) {
      try {
        const service = new Microservice();
        await service.init(microservice.microservice);

        if (!service.isAvailable()) {
          await service.register(
            service.getServiceData(await service.getStartupEnv())
          );
          if (!microservice.onStartup) {
            await service.stop();
          }
        } else if (microservice.onStartup) {
          await service.start();
        }

        if (microservice.needConf) {
          setTimeout(async () => {
            let token = await jwt.sign({ microservice: microservice.microservice }, secret);
            let message = {
              jwt: token,
              microservice: microservice.microservice
            };
            try {
              await service.sendData(JSON.stringify(message));
            } catch (error) {
              this.logger.log('[' + microservice.microservice + '] unable to send configuration');
            }
          }, 3000);
        }

        services.push({
          status: service.isActive() ? 'online' : 'offline',
          name: service.microservice,
        });

      } catch (e) {
        console.error(`[startServicesFromDB] Error: ${e}`);
        services.push({
          status: 'offline',
          name: microservice.microservice,
        });
      }
    }

    for (let i = 0; i < services.length; i++) {
      this.logger.log('Service ' + services[i].name + ': ' + services[i].status);
    }
  }

  async getServices(): Promise<BackendService[]> {
    let data: BackendService[] = [];
    const coreServices = Microservice.getCoreServices();
    const servicesFromDB = await this.microservicesRepository.find();

    let list = await PM.listServices();
    for (let i = 0; i < list.length; i++) {
      const service = list[i];
      if (coreServices.includes(service.name)) {
        continue;
      }
      let active = service.state === 'running' ? true : false;
      let serviceFromDB = servicesFromDB.find(ser => ser.microservice === service.name);
      data.push({
        label: serviceFromDB ? serviceFromDB.label : service.name,
        microservice: service.name,
        script: service.script,
        active: active,
        pid: service.pid ?? undefined,
      });
    }

    return data;
  }

  async registerService(microservice: MicroserviceRequestDTO): Promise<boolean> {
    if (microservice) {
      let check = await this.microservicesRepository.findBy({ microservice: microservice.microservice });
      if (check.length !== 0) {
        return false;
      } else {
        let time = new Date().toUTCString();
        let hw_type = microservice.hw_type ? microservice.hw_type : null;
        let save = this.saveMicroservice({
          microservice: microservice.microservice,
          script: microservice.script,
          host: microservice.host,
          port: microservice.port,
          hw_type: hw_type,
          created: time,
          updated: time,
        });
        if (save) {
          return true;
        } else {
          return false;
        }
      }
    } else {
      return false;
    }
  }

  async deleteMicroservice(microsevice: string): Promise<boolean> {
    const deleted = await this.microservicesRepository.delete({ microservice: microsevice });
    if (deleted.affected === 1) {
      await this.microservicesJobsRepository.delete({ microservice: microsevice });
      await this.microservicesJobsStatusRepository.delete({ microservice: microsevice });
      return true;
    } else {
      return false;
    }
  }

  async describeService(name: string): Promise<BackendService> {
    let microservice = new Microservice();
    await microservice.init(name);

    if (!microservice.isRegistered()) {
      throw new XormonException("Service not found", HttpStatus.NOT_FOUND);
    } else if (!microservice.isAvailable()) {
      throw new XormonException("Service is not available", HttpStatus.BAD_REQUEST);
    }

    return {
      label: microservice.label,
      microservice: microservice.microservice,
      active: microservice.isActive(),
      script: microservice.script,
    };
  }

  async startService(name: string, changeOnStartup: boolean = false): Promise<BackendService> {
    let microservice = new Microservice();
    await microservice.init(name);

    if (changeOnStartup) {
      microservice.changeOnStartup(true);
    }

    if (microservice.isRegistered()) {
      if (microservice.isActive()) {
        return microservice.getData();
      } else {
        await microservice.start();
        await this.sleep(1000);
        await microservice.reloadData();
        if (microservice.isActive()) {
          return microservice.getData();
        } else {
          throw new XormonException("Service cannot be turned on", HttpStatus.BAD_REQUEST);
        }
      }
    } else {
      throw new XormonException("Service not found", HttpStatus.NOT_FOUND);
    }
  }

  async stopService(name: string, changeOnStartup: boolean = false): Promise<BackendService> {
    if (name === 'backend') {
      throw new XormonException("Backend can not be turned off", HttpStatus.BAD_REQUEST);
    }

    let microservice = new Microservice();
    await microservice.init(name);

    if (changeOnStartup) {
      microservice.changeOnStartup(false);
    }

    if (microservice.isRegistered()) {
      if (microservice.isActive()) {
        await microservice.stop();
        if (!microservice.isActive()) {
          return microservice.getData();
        } else {
          return null;
        }
      } else {
        return microservice.getData();
      }
    } else {
      throw new XormonException("Service not found", HttpStatus.NOT_FOUND);
    }
  }

  async restartService(name: string): Promise<boolean> {
    let microservice = new Microservice();
    await microservice.init(name);

    if (microservice.isRegistered()) {
      await microservice.start();
      if (microservice.isActive()) {
        return true;
      } else {
        return false;
      }
    } else {
      throw new XormonException("Service not found", HttpStatus.NOT_FOUND);
    }
  }

  async sendTask(name: string, task: string, data, twoWay: boolean = false): Promise<string | {}> {
    let microservice = new Microservice();
    await microservice.init(name);

    if (!microservice.isRegistered() || !microservice.isActive()) {
      await microservice.start();
      this.sleep(500);
    }

    if (microservice.isRegistered()) {
      if (microservice.isActive()) {
        const jwt = require('jsonwebtoken');
        let token = await jwt.sign({ microservice: microservice.microservice }, App.getSecret());
        let logger = new Logger(MicroservicesService.name);

        const msVariables = await this.getMicroserviceVariables(name, data["hostcfg_id"]);

        let message = {
          jwt: token,
          task: task,
          data: {
            ...msVariables,
            ...data,
            microservice: data.microservice || microservice.hw_type
          },
        };

        logger.debug('[API] Task: ' + task + ' Service: ' + name);

        let received;

        try {
          received = await microservice.sendData(JSON.stringify(message), undefined, twoWay);
        } catch (error) {
          logger.debug(error);
          throw new XormonException("Service is not available", HttpStatus.BAD_REQUEST);
        }

        if (this.isJson(received.toString())) {
          return JSON.parse(received.toString());
        }

        return received.toString();
      } else {
        throw new XormonException("Service is not active", HttpStatus.BAD_REQUEST);
      }
    } else {
      throw new XormonException("Service not found", HttpStatus.NOT_FOUND);
    }
  }

  async saveMicroservice(items): Promise<boolean> {
    const insert = await getDataSource().createQueryBuilder().insert().into(MicroserviceEntity).values(items).execute();
    if (insert.generatedMaps.length >= 1) {
      return true;
    } else {
      return false;
    }
  }

  async getMicroservice(microservice: string): Promise<MicroserviceEntity> {
    return this.microservicesRepository.findOneBy({ microservice: microservice });
  }

  async getMicroserviceJobsHistory(microservice: string): Promise<MicroserviceJobStatus[]> {
    return this.microservicesJobsStatusRepository.find({ where: { microservice: microservice }, order: { start: 'DESC' }, take: 50 });
  }

  async getMicroserviceJobs(microservice: string): Promise<MicroserviceJob[]> {
    return this.microservicesJobsRepository.find({ where: { microservice: microservice } });
  }

  async getCfg(hostcfg_id): Promise<HostCfg> {
    return await this.hostcfgRepository.findOneBy({ hostcfg_id: hostcfg_id });
  }

  isJson(str) {
    try {
      JSON.parse(str);
    } catch (e) {
      return false;
    }
    return true;
  }

  async sleep(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  public async getMicroserviceVariables(hw_type: string, hostcfg_id: string) {
    const baseVariables = await Variables.getAllKeys();
    const hwTypeVariables = await Variables.getAllKeys(hw_type);
    const hostcfgVariables = await Variables.getAllKeys(null, hostcfg_id);

    return {
      ...baseVariables,
      ...hwTypeVariables,
      ...hostcfgVariables
    };
  }
}
