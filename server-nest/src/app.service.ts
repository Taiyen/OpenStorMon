import * as fs from 'fs';
import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, IsNull, Not, Repository } from 'typeorm';
import { BackendDTO, BackendService, Devices, LicenseLimit, Limit } from './common/backendResponse.dto';
import { RemoteInfoDto, RemoteResponse } from "@dto/remoteInfo.dto";
import { ILicenseInfo, License } from './config/License';
import { getDataSource } from './config/dataSource';
import { Backend } from './entity/backend.entity';
import { ObjectItem } from './entity/objectItem.entity';
import { App } from './service/configuration/App';
import { PM } from './service/configuration/PM';
import { VmWareSDK } from './service/configuration/VmWareSDK';
import { Storage, Virtualization } from './service/metrics/Classes';
import { Microservice } from './service/microservices/Microservice';
import { Subsystem } from './entity/subsystem.entity';
import { getLinuxMappedIds } from './service/menu/menu/Linux';
import { ClassKey, classDefinitionLabel } from '@const/class.constants';
import { Architecture } from './service/architecture/Architecture';
import { HwType } from './entity/hwType.entity';
import { HostCfg } from './entity/hostcfg.entity';
import { HostCfgDTO } from './common/hostCfgResponse.dto';
import { MicroserviceVariables } from './entity/microserviceVariables.entity';
import { HwTypeKey } from './common/constants/hwTypeKey.constants';
import { Class } from './entity/class.entity';
import { Settings } from './service/configuration/Settings';
import { SettingsItem } from './common/settings.dto';
import * as remote from "./util/remote";
import { StickySession } from './service/configuration/StickySession';
import { ItemProperty } from "./entity/itemProperty.entity";


interface Tables {
  total: number;
  hw_types: {
    [key: string]: {
      total: number;
      subsystems: {
        [key: string]: {
          total: number;
          tables: {
            [key: string]: number;
          };
        };
      };
    };
  };
}

@Injectable()
export class AppService implements OnModuleInit, OnApplicationShutdown, OnApplicationBootstrap {
  private logger = new Logger(AppService.name);

  constructor(
    private configService: ConfigService,
    @InjectDataSource() private dataSource: DataSource,
    @InjectRepository(Backend) private backendRepository: Repository<Backend>,
    @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
    @InjectRepository(ItemProperty) private itemPropertiesRepository: Repository<ItemProperty>,
    @InjectRepository(MicroserviceVariables) private microserviceVariablesRepository: Repository<MicroserviceVariables>
  ) { }

  async onApplicationBootstrap() {
    // set timeout to env variable
    const settings = await Settings.get({
      keys: ["GLOB_TOKEN_EXPIRATION"]
    });
    if (settings['GLOB_TOKEN_EXPIRATION'] !== undefined) {
      process.env['SESSION_TIMEOUT'] = settings['GLOB_TOKEN_EXPIRATION'];
    }
  }

  async onApplicationShutdown(signal?: string) {
    this.logger.warn("Shutdown signal: " + signal);

    // destroy data source
    if (this.dataSource.isInitialized) {
      await this.dataSource.destroy();
    }

    // destroy static data source
    const dataSource = getDataSource();
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }

    this.logger.log("Datasource closed");

    await StickySession.teardown();
  }

  async onModuleInit() {
    // delete sessions
    if ((!PM.isRunning() || PM.isMasterBackend()) && App.isProduction()) {
      try {
        this.logger.log("[Sessions] Deleting sessions on startup...");
        await getDataSource().query("TRUNCATE public.sessions");
      } catch (e) {
        this.logger.error("[Sessions] An error occurred while deleting sessions", e);
      }
    }

    if (PM.isRunning() && !PM.isMasterBackend()) {
      this.logger.warn("[CheckPM] starting as slave backend process");

      await App.sleep(3000);
    } else {

      this.logger.log("[CheckPM] starting as master backend process");

      // check version in db
      await App.checkVersionInDatabase();

      // check docker version (symlink to vmware-lib)
      if (App.isDockerVersion()) {
        await VmWareSDK.createDockerPathSymlink();
      }
      // check if vmware libs is installed
      await VmWareSDK.checkSdk();

      // register node
      App.registerNode();
    }

    // check licence data
    this.logger.log("[License]: checking license");
    const license = await License.data();
    if (license.edition === 'openstormon') {
      this.logger.log('[License] loaded: OpenStorMon policy (no official Xorux support)');
    }
    if (!license.verified) {
      this.logger.log("[License] loaded: free");
      process.env['APP_FREE'] = "true";
    } else {
      this.logger.log("[License] loaded: premium");
    }
  }

  async getDevices(checkLimits: boolean = false): Promise<Devices> {
    const limits = checkLimits
      ? await this.getLicenseLimits()
      : [];

    let hostcfgEntities: HostCfg[] = [];
    let hostcfgsWithLimits: HostCfgDTO[] = [];
    if (checkLimits) {
      hostcfgEntities = await getDataSource().getRepository(HostCfg).find({
        relations: {
          hw_type_entity: true
        }
      });
      hostcfgsWithLimits = await License.checkHostcfgLimits([...hostcfgEntities.map(hostcfg => { return { ...hostcfg }; })]);
    }

    let devices: Devices = {};
    const classes = await Architecture.getClasses(false);
    for (const _class of classes) {
      const hostcfgIds = hostcfgEntities.filter(hostcfg => hostcfg.hw_type_entity.class === _class.class).map(hostcfg => hostcfg.hostcfg_id);
      const exceeded = License.isClassLicense(_class.class)
        ? limits.find(limit => limit.label === _class.label && limit.exceeded) !== undefined
        || hostcfgsWithLimits.find(hostcfg => hostcfg.limited && hostcfgIds.includes(hostcfg.hostcfg_id)) !== undefined
        : undefined;
      devices[_class.class] = {
        exceeded: checkLimits
          ? exceeded
          : undefined,
        label: _class.label,
        hw_types: {}
      };
    }

    const storageItems = await this.objectItemsRepository.find({
      relations: {
        children: {
          _child: true
        },
        hw_type_entity: true
      },
      where: {
        subsystem: 'device',
        hw_type_entity: {
          class: 'storage'
        },
        children: {
          _child: {
            subsystem: In(['pool', 'volume'])
          }
        }
      }
    });

    for (const storageItem of storageItems) {
      const pools = storageItem.children.filter(child => child._child.subsystem === 'pool').length;
      const volumes = storageItem.children.filter(child => child._child.subsystem === 'volume').length;

      if (devices['storage']['hw_types'][storageItem.hw_type]) {
        devices['storage']['hw_types'][storageItem.hw_type]['subsystems']['device']['quantity'] += 1;
        devices['storage']['hw_types'][storageItem.hw_type]['subsystems']['pool']['quantity'] += pools;
        devices['storage']['hw_types'][storageItem.hw_type]['subsystems']['volume']['quantity'] += volumes;
      } else {
        devices['storage']['hw_types'][storageItem.hw_type] = {
          label: storageItem.hw_type_entity.label,
          subsystems: {
            ['device']: {
              label: 'Device',
              quantity: 1
            },
            ['pool']: {
              label: 'Pools',
              quantity: pools
            },
            ['volume']: {
              label: 'Volumes',
              quantity: volumes
            }
          }
        };
      }
    }

    const sanItems = await this.objectItemsRepository.find({
      relations: {
        children: {
          _child: true
        },
        hw_type_entity: true
      },
      where: {
        subsystem: 'device',
        hw_type_entity: {
          class: 'san'
        },
        children: {
          _child: {
            subsystem: 'sanport'
          }
        }
      }
    });

    for (const sanItem of sanItems) {
      const ports = sanItem.children.filter(child => child._child.subsystem === 'sanport').length;

      if (devices['san']['hw_types'][sanItem.hw_type]) {
        devices['san']['hw_types'][sanItem.hw_type]['subsystems']['device']['quantity'] += 1;
        devices['san']['hw_types'][sanItem.hw_type]['subsystems']['port']['quantity'] += ports;
      } else {
        devices['san']['hw_types'][sanItem.hw_type] = {
          label: sanItem.hw_type_entity.label,
          subsystems: {
            ['device']: {
              label: 'Device',
              quantity: 1
            },
            ['port']: {
              label: 'Ports',
              quantity: ports
            }
          }
        };
      }
    }

    const lanItems = await this.objectItemsRepository.find({
      relations: {
        children: {
          _child: true
        },
        hw_type_entity: true
      },
      where: {
        subsystem: 'device',
        hw_type_entity: {
          class: 'lan'
        },
        children: {
          _child: {
            subsystem: 'physical'
          }
        }
      }
    });

    for (const lanItem of lanItems) {
      const ports = lanItem.children.filter(child => child._child.subsystem === 'physical').length;

      if (devices['lan']['hw_types'][lanItem.hw_type]) {
        devices['lan']['hw_types'][lanItem.hw_type]['subsystems']['device']['quantity'] += 1;
        devices['lan']['hw_types'][lanItem.hw_type]['subsystems']['port']['quantity'] += ports;
      } else {
        devices['lan']['hw_types'][lanItem.hw_type] = {
          label: lanItem.hw_type_entity.label,
          subsystems: {
            ['device']: {
              label: 'Device',
              quantity: 1
            },
            ['port']: {
              label: 'Ports',
              quantity: ports
            }
          }
        };
      }
    }

    const isClassAgent = {
      [ClassKey.VIRTUALIZATION]: true,
      [ClassKey.CLOUD]: true,
    };

    const subsystemLabels = {
      vm: 'VM',
      server: 'VM',
      container: 'Container',
      db: 'DB',
      instance: 'DB',
      member: 'DB',
      cluster: 'Cluster',
      pod: 'Pod',
      node: 'Node',
      device: 'Device',
      host: 'Host',
    };
    const subsystemMapping = {
      instance: 'db',
      member: 'db',
    };

    let [powerStateProperties, otherItems] = await Promise.all([
      await this.itemPropertiesRepository.find({
        where: {
          property_name: 'power_state'
        }
      }),
      await this.objectItemsRepository.find({
        relations: {
          hw_type_entity: {
            _class: true
          },
          agent: true
        },
        where: [{
          hw_type_entity: {
            class: In(['virtualization'])
          },
          subsystem: 'vm',
        }, {
            hw_type: 'linux',
            subsystem: 'server'
          },
          {
            hw_type: 'as400',
            subsystem: 'server'
          }, {
            hw_type_entity: {
              class: 'container'
            },
            subsystem: In(['cluster', 'pod', 'node', 'host'])
          }, {
            hw_type_entity: {
              class: 'database'
            },
            subsystem: In(['db', 'instance', 'member'])
          }, {
            hw_type_entity: {
              class: 'backup'
            },
            subsystem: In(['device'])
          }, {
            hw_type_entity: {
              class: 'serversp'
            },
            subsystem: In(['device'])
          }, {
            hw_type_entity: {
              class: 'tape'
            },
            subsystem: In(['device'])
          }]
      })
    ]);

    const powerStateMapping: { [key: string]: boolean; } = {};
    for (const powerStateProperty of powerStateProperties) {
      powerStateMapping[powerStateProperty.item_id] = powerStateProperty.property_value === 'on';
    }

    const linuxMapped = await getLinuxMappedIds(true);
    const agents_ = otherItems.map(item => item.agent).filter(agent => agent !== null);

    for (const otherItem of otherItems) {
      if (otherItem.hw_type === 'linux' || otherItem.hw_type === 'as400') {
        if (linuxMapped.includes(otherItem.item_id)) {
          continue;
        }
        otherItem.subsystem = 'vm';
      }

      if (otherItem.hw_type_entity?.class === 'virtualization' && otherItem.subsystem === 'vm' && !['linux', 'windows'].includes(otherItem.hw_type)) {
        if (!powerStateMapping[otherItem.item_id] === true) {
          continue; // skip VMs that are not powered on
        }
      }

      const subsystemLabel = subsystemLabels[otherItem.subsystem];
      const _class = otherItem.hw_type_entity.class;
      if (subsystemMapping[otherItem.subsystem]) {
        otherItem.subsystem = subsystemMapping[otherItem.subsystem];
      }

      if (devices[_class]['hw_types'][otherItem.hw_type]) {
        if (devices[_class]['hw_types'][otherItem.hw_type]['subsystems'][otherItem.subsystem]) {
          devices[_class]['hw_types'][otherItem.hw_type]['subsystems'][otherItem.subsystem]['quantity'] += 1;
          if (otherItem.agent && isClassAgent[_class]) {
            devices[_class]['hw_types'][otherItem.hw_type]['subsystems']['agent']['quantity'] += 1;
          }
        } else {
          devices[_class]['hw_types'][otherItem.hw_type]['subsystems'][otherItem.subsystem] = {
            label: subsystemLabel,
            quantity: otherItem.hw_type === 'linux' ? 0 : 1 // skip self monitoring linux (start with 0)
          };
        }
      } else {
        devices[_class]['hw_types'][otherItem.hw_type] = {
          label: otherItem.hw_type_entity.label,
          exceeded: limits.find(limit => limit.technology === otherItem.hw_type && limit.exceeded) !== undefined,
          subsystems: {
            [otherItem.subsystem]: {
              label: subsystemLabel,
              quantity: otherItem.hw_type === 'linux' ? 0 : 1 // skip self monitoring linux (start with 0)
            }
          }
        };
        if (isClassAgent[_class]) {
          devices[_class]['hw_types'][otherItem.hw_type]['subsystems']['agent'] = {
            label: 'With Agent',
            quantity: otherItem.agent ? 1 : 0
          };
        }
      }
    }

    const cloudItems = await this.objectItemsRepository.find({
      relations: {
        hw_type_entity: {
          _class: true
        },
        agent: true
      },
      where: {
        hw_type_entity: {
          class: 'cloud'
        },
        subsystem: In(['vm', 'compute', 'ec2', "powervm"])
      }
    });

    for (const cloudItem of cloudItems) {
      if (devices['cloud']['hw_types'][cloudItem.hw_type]) {
        devices['cloud']['hw_types'][cloudItem.hw_type]['subsystems']['vm']['quantity'] += 1;
        if (cloudItem.agent) {
          devices['cloud']['hw_types'][cloudItem.hw_type]['subsystems']['agent']['quantity'] += 1;
        }
      } else {
        devices['cloud']['hw_types'][cloudItem.hw_type] = {
          label: cloudItem.hw_type_entity.label,
          exceeded: limits.find(limit => limit.technology === cloudItem.hw_type && limit.exceeded) !== undefined,
          subsystems: {
            ['vm']: {
              label: 'VM',
              quantity: 1
            }
          }
        };
        devices["cloud"]['hw_types'][cloudItem.hw_type]['subsystems']['agent'] = {
          label: 'Agent VM',
          quantity: cloudItem.agent ? 1 : 0
        };
      }
    }

    return devices;
  }

  async getServices(): Promise<BackendService[]> {
    let services: BackendService[] = [];
    let list: any = await PM.listServices();
    let coreServices = Microservice.getCoreServices();
    const msDebugs = await this.microserviceVariablesRepository.findBy({
      key: "debug",
      hw_type: Not(IsNull())
    });
    const debugMap: Record<string, boolean> = {};
    for (const ms of msDebugs) {
      debugMap[ms.hw_type] = ms.value !== "0";
    }
    const promiseServices: Promise<BackendService>[] = [];
    for (let i = 0; i < list.length; i++) {
      const service = list[i];
      if (coreServices.includes(service.name)) {
        continue;
      }

      promiseServices.push(this.getMsInfo(service.name, debugMap));
    }
    services = await Promise.all(promiseServices);
    services.sort((a, b) => (a.label ?? a.microservice).localeCompare(b.label ?? b.microservice));
    return services;
  }

  async getMsInfo(microservice: string, debugMap: Record<string, boolean>): Promise<BackendService> {
    const microserviceInstance = new Microservice();
    await microserviceInstance.init(microservice);
    const pid = microserviceInstance.pid && microserviceInstance.pid !== 0 ? microserviceInstance.pid : null;

    const workerInfos = await PM.describeServiceCall(microservice);
    const workerInfo = workerInfos?.[0];

    let cpuSeconds: number | null = null;
    let memory: number | null = null;
    if (pid && process.platform === 'linux') {
      try {
        const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(' ');
        cpuSeconds = (parseInt(stat[13], 10) + parseInt(stat[14], 10)) / 100;
      } catch { /* process may have exited */ }
      try {
        const status = fs.readFileSync(`/proc/${pid}/status`, 'utf8');
        const match = status.match(/^VmRSS:\s+(\d+)/m);
        if (match) memory = parseInt(match[1], 10) * 1024;
      } catch { /* process may have exited */ }
    }

    const startedAt = workerInfo?.startedAt ?? null;
    const uptime = startedAt ? Math.floor((Date.now() - startedAt) / 1000) : null;

    return {
      label: microserviceInstance.label,
      microservice: microserviceInstance.microservice,
      script: microserviceInstance.script,
      active: microserviceInstance.isActive(),
      pid,
      debug: debugMap[microservice],
      cpuSeconds,
      memory,
      uptime,
    };
  }

  async getInfo(): Promise<BackendDTO> {
    const developVersion = await App.getDevelopVersion();
    const [timescaledbEdition, timescaleVersion, postgresVersion] = await Promise.all([
      App.getTimescaledbEdition(),
      App.getTimescaleVersion(),
      App.getPostgresVersion()
    ])

    const data: BackendDTO = {
      backend: {
        free: await App.isFree(),
        version: developVersion
          ? developVersion
          : App.getVersion(),
        node_version: process.version,
        demo: App.isDemo(),
        docker: App.isDockerVersion(),
        production: App.isProduction(),
        premium: await this.getLicenseInfo(),
        limits: await License.getLimits(),
        appliance: await App.getApplianceVersion(),
        cert: await App.getCert(),
        firstLogin: await App.isFirstLogin(),
        isSSO: await App.isSSO(),
        welcome_message: await App.getWelcomeMessage(),
        instance_label: await App.getInstanceLabel()
      },
      database: {
        server: this.configService.get<string>('DB_HOST'),
        port: this.configService.get<number>('DB_PORT'),
        database: this.configService.get<string>('DB_DATABASE'),
        version: `${timescaledbEdition} ${timescaleVersion}, pg ${postgresVersion}`,
        // edition: await App.getTimescaledbEdition(),
      }
    };

    return data;
  }

  async getLimits(): Promise<Limit[]> {
    let limits: Limit[] = [];

    const licenseLimits = await this.getLicenseLimits();
    for (const limit of licenseLimits) {
      limits.push({
        ...limit,
        licensed: true,
        actual: limit.actual !== undefined ? limit.actual : 0,
      });
    }

    const hwTypes = await getDataSource().getRepository(HwType).find();
    const classes = await getDataSource().getRepository(Class).find();
    const hostcfgs = await getDataSource().getRepository(HostCfg).find({
      relations: {
        hw_type_entity: true
      },
      where: {
        disabled: false
      }
    });

    const handleLimit = (limit: number, hostcfgs: HostCfg[], _class?: string, hwType?: string, subType?: string) => {
      if (subType && subType.includes("-")) {
        subType = subType.split("-")[1];
      }

      let devices: HostCfg[] = [];
      if (hwType && subType) {
        devices = hostcfgs.filter(hostcfg => hostcfg.hw_type == hwType && hostcfg.data['licType'] == subType);
      } else if (hwType) {
        devices = hostcfgs.filter(hostcfg => hostcfg.hw_type == hwType);
      } else if (_class) {
        devices = hostcfgs.filter(hostcfg => hostcfg.hw_type_entity.class == _class);
      }

      if (devices.length > 0) {
        let technology = hwType ? hwType : _class;
        if (subType) {
          technology = `${technology}-${subType}`;
        }
        const [subsystemLabel, licenseType] = this.getSubsystemLabel(_class, hwType, subType, false, true);
        return {
          technology: technology,
          label: this.getClassOrHwTypeLabel(hwType ? hwType : _class, hwTypes, classes, subType),
          subsystem: subsystemLabel,
          publicAPI: false,
          limit: limit,
          expiration: null,
          expired: false,
          actual: devices.length,
          exceeded: devices.length > limit,
          licensed: false
        };
      }
    };

    const hostcfgLimits = await License.getHostcfgLimits();
    for (const _class in hostcfgLimits) {
      const _classLimit = hostcfgLimits[_class];
      if (_classLimit.limit !== undefined) {
        const classLimit = handleLimit(_classLimit.limit, hostcfgs, _class);
        const licenseLimit = limits.find(limit => limit.technology === _class);
        if (classLimit && licenseLimit === undefined) {
          limits.push(classLimit);
        } else if (classLimit && licenseLimit && License.isHostcfgBased(_class)) { // "hostcfg" based limits
          licenseLimit.actual = classLimit.actual;
          licenseLimit.exceeded = classLimit.exceeded;
        }
      }
      if (hostcfgLimits[_class].hwTypes) {
        for (const hwTypeKey in hostcfgLimits[_class].hwTypes) {
          const hwType = hostcfgLimits[_class].hwTypes[hwTypeKey];
          if (hwType.types) {
            for (const subType in hwType.types) {
              const hostcfgLimit = handleLimit(hwType.types[subType], hostcfgs, undefined, hwTypeKey, subType);
              if (!hostcfgLimit) {
                continue;
              }

              if ((hwTypeKey === 'power' || hwTypeKey === 'nutanix') && licenseLimits.find(limit => limit.technology === hwTypeKey) !== undefined) {
                continue;
              }

              const actualLimit = limits.find(limit => limit.technology === hostcfgLimit.technology && limit.subsystem === hostcfgLimit.subsystem);
              if (actualLimit) {
                actualLimit.actual = hostcfgLimit.actual;
                actualLimit.exceeded = hostcfgLimit.exceeded;
              } else {
                limits.push(hostcfgLimit);
              }
            }
          } else {
            const hostcfgLimit = handleLimit(hwType.limit, hostcfgs, _class, hwTypeKey);
            if (!hostcfgLimit) {
              continue;
            }

            const actualLimit = limits.find(limit => limit.technology === hostcfgLimit.technology && limit.subsystem === hostcfgLimit.subsystem);
            if (actualLimit) {
              actualLimit.actual = hostcfgLimit.actual;
              actualLimit.exceeded = hostcfgLimit.exceeded;
            } else {
              if (limits.find(limit => limit.technology === hostcfgLimit.technology) === undefined) {
                limits.push(hostcfgLimit);
              }
            }
          }
        }
      }
    }

    // oracledb filter
    if (limits.find(limit => limit.technology.toLocaleLowerCase() === 'oracledb-rac') && limits.find(limit => limit.technology.toLocaleLowerCase() === 'oracledb-nonrac')) {
      limits = limits.filter(limit => limit.technology !== 'oracledb');
    }

    return limits;
  }

  getClassOrHwTypeLabel(classOrHwType: string, hwTypes: HwType[], classes: Class[], subType?: string): string {
    const hwType = hwTypes.find(hwType => hwType.hw_type === classOrHwType);
    if (hwType) {
      return subType && classOrHwType === 'oracledb' ? `${hwType.label} ${subType}` : hwType.label; // oracledb hardcoded :-(
      //return hwType.label;
    }
    const _class = classes.find(c => c._class === classOrHwType);
    if (_class) {
      return _class.label;
    }
    return classOrHwType;
  }

  getSubsystemLabel(_class: string, hwType: string, subType?: string, skipOverride?: boolean, noLicense?: boolean): [string, string?] {
    const labels = {
      'vmware': 'vCenter',
      'power-CMC': 'CMC',
      'power-HMC': 'HMC',
      'nutanix-element': 'Prism Element',
      'nutanix-central': 'Prism Central',
      'proxmox': 'Cluster',
      'ovirt': 'Virtualization Manager',
      'mainframe': 'HMC',
      'oracledb-RAC': 'Database',
      'oracledb-nonRAC': 'Database',
    };

    const getDefLabel = (): [string, string?] => {
      if (!License.licenseTypes[_class] || noLicense) {
        return ['Device'];
      }
      if (License.licenseTypes[_class].hard) {
        if (hwType && (
          License.licenseTypes[_class].hard?.hwTypeKeysExclude && !License.licenseTypes[_class].hard?.hwTypeKeysExclude?.includes(hwType)
          || License.licenseTypes[_class].hard?.hwtypeKeys && License.licenseTypes[_class].hard?.hwtypeKeys?.includes(hwType)
          || !License.licenseTypes[_class].hard?.hwtypeKeys && !License.licenseTypes[_class].hard?.hwTypeKeysExclude
        )) {
          return [License.licenseTypes[_class].hard.subsystem, 'hard'];
        }
      }
      if (License.licenseTypes[_class].soft) {
        // if no hw_type is specified, soft is default
        if (!hwType || hwType && (
          License.licenseTypes[_class].soft?.hwTypeKeysExclude && !License.licenseTypes[_class].soft?.hwTypeKeysExclude?.includes(hwType)
          || License.licenseTypes[_class].soft?.hwtypeKeys && License.licenseTypes[_class].soft?.hwtypeKeys?.includes(hwType)
          || !License.licenseTypes[_class].soft?.hwtypeKeys && !License.licenseTypes[_class].soft?.hwTypeKeysExclude
        )) {
          return [License.licenseTypes[_class].soft.subsystem, 'soft'];
        }
      }
      return ['Device'];
    };

    const result: string | [string, string?] = subType
      ? labels[`${hwType}-${subType}`]
        ? labels[`${hwType}-${subType}`]
        : labels[hwType] || 'Device'
      : !skipOverride && labels[hwType]
        ? labels[hwType]
        : getDefLabel();

    return Array.isArray(result) ? result : [result];
  }

  async getLicenseLimits(): Promise<LicenseLimit[]> {
    let limits: LicenseLimit[] = [];
    const devices = await this.getDevices();
    const license = await this.getLicenseInfo();
    const hwTypes = await getDataSource().getRepository(HwType).find({
      relations: {
        _class: true
      }
    });
    const classes = await Architecture.getClasses(false);
    const licenseTypes = License.licenseTypes;
    if (license.valid) {
      const now = new Date().getTime();
      for (const technology of license.technologies) {
        const expiration = new Date(technology.expirationDate);
        const expired = expiration.getTime() < now;
        let _class: string;
        let hwType: string;
        let label: string;

        if (technology.technology === '*') {
          label = "Trial";
        } else if (License.isClassLicense(technology.technology)) {
          _class = technology.technology;
          const _classDef = classes.find(c => c.class === _class);
          label = _classDef ? _classDef.label : classDefinitionLabel[technology.technology as ClassKey];
        } else {
          const hwTypeDef = hwTypes.find(hwType => hwType.hw_type === technology.technology);
          if (hwTypeDef) {
            _class = hwTypeDef.class;
            label = hwTypeDef.label;
            hwType = hwTypeDef.hw_type;
          } else if (License.isSubType(technology.technology)) {
            const split = technology.technology.split("-");
            const hwTypeDefSubType = hwTypes.find(hwType => hwType.hw_type === split[0]);
            if (hwTypeDefSubType) {
              _class = hwTypeDefSubType.class;
              label = hwTypeDefSubType.label + " " + split[1];
              hwType = hwTypeDefSubType.hw_type;
            }
          }
        }

        const [subsystemLabel, licenseType] = this.getSubsystemLabel(_class, hwType, undefined, true);
        let limit = {
          technology: technology.technology,
          label: label ? label : technology.technology,
          //subsystem: _class && licenseTypes[_class]
          //  ? licenseTypes[_class].subsystem
          //  : '',
          subsystem: subsystemLabel,
          publicAPI: technology.publicAPI,
          limit: technology.limit,
          expiration: technology.expirationDate,
          expired: expired
        };

        limit['exceeded'] = this.exceeded(limit, devices, hwTypes, licenseType as 'soft' | 'hard');
        limits.push(limit);
      }
    }

    return limits;
  }

  async getLicenseInfo(): Promise<ILicenseInfo> {
    const data = await License.data();
    if (data.verified) {
      return {
        subject: data.subject ?? undefined,
        subjectId: data.subjectId ?? undefined,
        valid: data.verified,
        isTrial: data.isTrial,
        expirationDate: data.expirationDate,
        technologies: data.technologies,
        edition: data.edition ?? 'upstream',
        officialSupport: data.officialSupport ?? true
      };
    } else {
      return {
        subject: data.subject ?? undefined,
        subjectId: data.subjectId ?? undefined,
        valid: false,
        isTrial: data.isTrial,
        expirationDate: data.expirationDate ? data.expirationDate : null,
        technologies: data.technologies,
        edition: data.edition ?? 'upstream',
        officialSupport: data.officialSupport ?? false
      };
    }
  }

  // @deprecated
  // async getTables() {
  //   const entityManager = getDataSource();
  //   let tables: Tables = {
  //     total: 0,
  //     hw_types: {},
  //   };
  //   const exclude_list = ['metrics', 'metrics_5m', 'metrics_1h', 'metrics_6h', 'metrics_1d'];
  //   const hypertables = await entityManager.query(
  //     "SELECT hypertable_name, hypertable_size(format('%I.%I', hypertable_schema, hypertable_name)::regclass) FROM timescaledb_information.hypertables;"
  //   );
  //   for (const hypertable of hypertables) {
  //     if (exclude_list.includes(hypertable['hypertable_name'])) {
  //       continue;
  //     }
  //     const splitted = hypertable['hypertable_name'].split('_', 2);
  //     tables['total'] += +hypertable['hypertable_size'];
  //     if (tables['hw_types'][splitted[1]]) {
  //       if (!tables['hw_types'][splitted[1]]['subsystems'][hypertable['hypertable_name'].split(splitted[1] + '_')[1]]) {
  //         tables['hw_types'][splitted[1]]['subsystems'][hypertable['hypertable_name'].split(splitted[1] + '_')[1]] = {
  //           total: 0,
  //           tables: {},
  //         };
  //       }
  //       tables['hw_types'][splitted[1]]['subsystems'][hypertable['hypertable_name'].split(splitted[1] + '_')[1]]['total'] +=
  //         +hypertable['hypertable_size'];
  //       tables['hw_types'][splitted[1]]['subsystems'][hypertable['hypertable_name'].split(splitted[1] + '_')[1]]['tables'][
  //         hypertable['hypertable_name']
  //       ] = +hypertable['hypertable_size'];
  //       tables['hw_types'][splitted[1]]['total'] += +hypertable['hypertable_size'];
  //     } else {
  //       tables['hw_types'][splitted[1]] = {
  //         total: +hypertable['hypertable_size'],
  //         subsystems: {},
  //       };
  //       tables['hw_types'][splitted[1]]['subsystems'][hypertable['hypertable_name'].split(splitted[1] + '_')[1]] = {
  //         total: +hypertable['hypertable_size'],
  //         tables: {},
  //       };
  //       tables['hw_types'][splitted[1]]['subsystems'][hypertable['hypertable_name'].split(splitted[1] + '_')[1]]['tables'][
  //         hypertable['hypertable_name']
  //       ] = +hypertable['hypertable_size'];
  //       tables['hw_types'][splitted[1]]['total'] += +hypertable['hypertable_size'];
  //     }
  //   }
  //   const views = await entityManager.query(
  //     "SELECT view_name, hypertable_size(format('%I.%I', materialization_hypertable_schema , materialization_hypertable_name )::regclass) FROM timescaledb_information.continuous_aggregates;"
  //   );
  //   for (const view of views) {
  //     const splitted = view['view_name'].split('_');

  //     tables['total'] += +view['hypertable_size'];
  //     const subsystem = view['view_name'].split(splitted[1] + '_')[1].replace(/_5m|_1h|_6h|_1d/g, '');
  //     if (tables['hw_types'][splitted[1]]) {
  //       tables['hw_types'][splitted[1]]['subsystems'][subsystem]['tables'][view['view_name']] = +view['hypertable_size'];
  //       tables['hw_types'][splitted[1]]['subsystems'][subsystem]['total'] += +view['hypertable_size'];
  //       tables['hw_types'][splitted[1]]['total'] += +view['hypertable_size'];
  //     }
  //   }

  //   return tables;
  // }

  exceeded(limit: LicenseLimit, devices: Devices, hwTypes: HwType[], licenseType?: 'soft' | 'hard'): boolean {
    if (devices[limit.technology]) {
      // license per class

      const licType = licenseType ? License.licenseTypes[limit.technology]?.[licenseType] : undefined;

      let c = 0;
      for (const hwType in devices[limit.technology]['hw_types']) {
        for (const subsystem in devices[limit.technology]['hw_types'][hwType].subsystems) {

          if (licType && licType.subsystem.toLowerCase() === subsystem.toLowerCase()) {
            if (licType.hwtypeKeys) {
              if (!licType.hwtypeKeys.includes(hwType)) {
                continue;
              }
            } else if (licType.hwTypeKeysExclude) {
              if (licType.hwTypeKeysExclude.includes(hwType)) {
                continue;
              }
            }
          }

          if (subsystem.toLowerCase() === limit.subsystem.toLowerCase()) {
            c += devices[limit.technology]['hw_types'][hwType]['subsystems'][subsystem]['quantity'];
          }
        }
      }
      limit.actual = c;
      if (c > limit.limit) {
        return true;
      }
    } else {
      // license per hwType
      const hwType = hwTypes.find(h => h.hw_type === limit.technology);
      if (hwType && devices[hwType._class._class] && devices[hwType._class._class]['hw_types']?.[hwType.hw_type]) {
        let c = 0;
        for (const subsystem in devices[hwType._class._class]['hw_types']?.[hwType.hw_type].subsystems) {
          if (subsystem.toLowerCase() === limit.subsystem.toLowerCase()) {
            c += devices[hwType._class._class]['hw_types']?.[hwType.hw_type].subsystems[subsystem].quantity;
          }
        }
        limit.actual = c;
        if (c > limit.limit) {
          return true;
        }
      }
    }

    return false;
  }

  async getInfoRemote(body: RemoteInfoDto): Promise<[RemoteResponse, RemoteResponse, RemoteResponse]> {
    return await remote.getInfoRemote(body);
  }
}
