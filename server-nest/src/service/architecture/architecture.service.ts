import { Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Class, IClass, IMetric, ITechnology, Item, RegexPreviewDTO, Subsystem } from '@dto/architecture.dto';
import { Class as ClassEntity } from '@entity/class.entity';
import { HostCfg } from '@entity/hostcfg.entity';
import { HwType } from '@entity/hwType.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { Subsystem as SubsystemEntity } from '@entity/subsystem.entity';
import * as ClassesDef from '@xormon/service/metrics/Classes';
import { San, Storage } from '@xormon/service/metrics/Classes';
import { Any, FindOptionsRelations, FindOptionsWhere, ILike, In, IsNull, Not, Or, Repository } from 'typeorm';
import { App } from '../configuration/App';
import { PM } from '../configuration/PM';
import { Architecture, IHwType } from './Architecture';
import { MetricsWrapper } from '../metrics/MetricsWrapper';
import { findRootSubsystem, getPingableDefinitions, rootSubsystems } from '../metrics/Definitions';
import { User } from '../users/User';
import { DeviceGroupObjectItems } from '@dto/deviceGroupHwAlerting.dto';
import { ClassKey } from "@const/class.constants";;;
import { AgentMapping } from '@entity/agentMapping.entity';
import { createVendorMapFromObject, getVendorDevice, getVendorKeys } from '../public/hostcfg/publicApiMap';
import { HwTypeKey, OS_AGENT_HW_TYPES } from '@const/hwTypeKey.constants';
import { exclude, excludedHwTypes } from '@xormon/service/configuration/Item';
import { getDataSource } from "../../config/dataSource";
import { ALERT_CONST } from "../../common/constants/alerting.constants";

export interface IParent {
  [parent_id: string]: Item[];
}

interface IMetrics {
  [metric: string]: IMetric;
}

export interface SearchAttributes {
  subsystem?: string;
  hw_type?: string;
  _class?: string;
  parents?: string[];
  withParents?: boolean;
  search?: string;
  childSubsystem?: string;
  withDeleted?: boolean;
  withAgentData?: boolean;
  withMappingData?: boolean;
}

@Injectable()
export class ArchitectureService implements OnModuleInit {
  private logger = new Logger(ArchitectureService.name);

  constructor(
    @InjectRepository(ClassEntity) private classesRepository: Repository<ClassEntity>,
    @InjectRepository(HwType) private hwTypesRepository: Repository<HwType>,
    @InjectRepository(SubsystemEntity) private subsystemsRepository: Repository<SubsystemEntity>,
    @InjectRepository(HostCfg) private hostCfgRepository: Repository<HostCfg>,
    @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
    @InjectRepository(AgentMapping) private agentMappingRepository: Repository<AgentMapping>,
    @InjectRepository(User) private userRepository: Repository<User>
  ) { }

  async onModuleInit() {
    if (!PM.isRunning() || !PM.isMasterBackend()) {
      return;
    }
    this.logger.log("[Architecture] Synchronizing architecture data...");
    const classes = Architecture.getClassesFromMetrics(true);
    for (const _class of classes) {
      await this.classesRepository.save({
        _class: _class.class,
        label: _class.label,
        class_order: _class.order
      });
      let hwTypes: HwType[] = [];
      let subsystems: Partial<SubsystemEntity>[] = [];
      for (const hwType of _class.hw_types) {
        hwTypes.push({
          hw_type: hwType.hw_type,
          label: hwType.label,
          class: _class.class,
          hw_type_order: hwType.order
        });

        const subsys = Architecture.getSubsystemsFromMetrics(hwType.hw_type);
        for (const sub of subsys) {
          subsystems.push({
            hw_type: hwType.hw_type,
            subsystem: sub.subsystem,
            label: sub.label,
            properties: sub.properties
          });
        }
      }

      // internal monitoring class
      await this.classesRepository.save({
        _class: 'xormon',
        label: 'Internal monitoring',
        class_order: 100
      });

      // internal monitoring hwType
      hwTypes = hwTypes.concat([{
        hw_type: 'application',
        class: 'xormon',
        label: 'Internal monitoring'
      }]);

      // internal monitoring subsystems
      subsystems = subsystems.concat(
        Architecture.getInternalMonitoringSubsystems()
      );

      await this.hwTypesRepository.save(hwTypes);
      await this.subsystemsRepository.save(subsystems);
    }
  }

  async getClasses(type?: string) {
    let classes: Class[] = [];
    const activeHwTypes = await App.getActiveHwTypes();
    for (const _class of await Architecture.getClasses(true)) {
      classes.push({
        label: _class.label,
        class: _class.class,
        active: _class.hw_types.some(hwType => activeHwTypes.includes(hwType.hw_type))
      });
    }

    if (type === "alertingPing") {
      const definitions = getPingableDefinitions();
      classes = classes.filter(_class => definitions.classes.includes(_class.class));
      classes.push({
        label: "Custom IPs",
        class: ALERT_CONST.CIP_CLASS,
        active: true
      });
    }

    return classes;
  }

  async getHwTypes(active: boolean, className?: string, list_models?: boolean, type?: string): Promise<IHwType[]> {
    let hwTypesTyped: IHwType[] = [];

    let hwTypes = await getDataSource().getRepository(HwType).find({
      relations: {
        subsystems: true
      }, where: {
        class: className ? className : undefined
      }
    });

    if (type) {
      if (type === 'top') {
        hwTypes = hwTypes.filter((hwType) => hwType.subsystems?.find((subsys) => subsys.properties?.top === true));
      } else if (type === 'alertingPing') {
        hwTypes = hwTypes.filter((hwType) => {
          if (hwType.hw_type === 'customip') {
            return true;
          }
          if (hwType.subsystems?.find((subsys) => subsys.properties?.pingable === true)) {
            return true;
          }
          return false;
        });
      } else if (['health_status', 'healthStatus'].includes(type)) {
        hwTypes = hwTypes.filter((hwType) => hwType.subsystems?.find((subsys) => subsys.properties?.healthStatus === true));
      }
    }

    if (hwTypes.length === 0) {
      return [];
    }

    hwTypesTyped = hwTypes.map(hwType => {
      return {
        hw_type: hwType.hw_type,
        label: hwType.label,
        class: hwType.class,
      };
    });

    if (list_models) {
      const vendorMap = createVendorMapFromObject();
      for (const hwType of hwTypesTyped) {
        if (vendorMap[hwType.hw_type]) {
          hwType.matching_models = Object.keys(vendorMap[hwType.hw_type].labels);
        }
      }
    }

    if (!active) {
      return hwTypesTyped;
    }

    const hostcfgs = (await this.hostCfgRepository.createQueryBuilder().select('hw_type').distinct(true).getRawMany()).map((obj) => {
      return obj.hw_type;
    });

    // agent based check
    const agentHwTypes = ['linux', 'windows', 'docker', 'solaris', 'as400'];
    for (const agentHwType of agentHwTypes) {
      const check = await this.objectItemsRepository.findOneBy({ hw_type: agentHwType });
      if (check) {
        hostcfgs.push(agentHwType);
      }
    }

    return hwTypesTyped.filter((hwType) => hostcfgs.includes(hwType.hw_type));
  }

  async getHwType(hwType: string): Promise<IHwType> {
    return await Architecture.getHwType(hwType, false);
  }

  async getSubsystem(hwType: string, subsystem: string): Promise<Subsystem> {
    return await this.subsystemsRepository.findOneBy({ hw_type: hwType, subsystem: subsystem });
  }

  async checkClass(_class: string): Promise<string> {
    _class = _class.toLowerCase();
    const classes = await this.getClasses();
    const classEntry = classes.find(c => c.class === _class);
    if (!classEntry || !classEntry.active) {
      throw new NotFoundException(`Class '${_class}' not found`);
    }
    return _class;
  }

  async checkHwType(_class: string, hwType: string): Promise<string> {
    hwType = hwType.toLowerCase();
    const hwTypes = await this.getHwTypes(false, _class, false);
    if (!hwTypes.find(h => h.hw_type === hwType)) {
      throw new NotFoundException(`Hw type '${hwType}' not found in class '${_class}'`);
    }
    return hwType;
  }

  async checkSubsystem(hwType: string, subsystem: string): Promise<string> {
    const subsystems = await this.getSubsystems(false, undefined, hwType);
    const exact = subsystems.find((s: any) => s.subsystem === subsystem);
    if (exact) {
      return exact.subsystem;
    }
    const matches = subsystems.filter((s: any) => s.subsystem.toLowerCase() === subsystem.toLowerCase());
    const matched = matches.length === 1 ? matches[0] : undefined;
    if (!matched) {
      throw new NotFoundException(`Subsystem '${subsystem}' not found for hw type '${hwType}'`);
    }
    return matched.subsystem;
  }

  async checkClassHwTypeSubsystem(_class: string, hwType: string, subsystem: string): Promise<[string, string, string]> {
    _class = await this.checkClass(_class);
    hwType = await this.checkHwType(_class, hwType);
    subsystem = await this.checkSubsystem(hwType, subsystem);
    return [_class, hwType, subsystem];
  }

  async classAndHwTypeSubsystems() {
    let activeHwTypes = (await this.hostCfgRepository.createQueryBuilder().select('hw_type').distinct(true).getRawMany()).map((obj) => {
      return obj.hw_type;
    });
    const result = await this.hwTypesRepository.find({
      relations: {
        subsystems: true,
        _class: true
      }
    });

    const transformedResult = result.flatMap(item =>
      item.subsystems.map(subsystem => ({
        class: item._class._class,
        classLabel: item._class.label,
        hwType: item.hw_type,
        hwTypeLabel: item.label,
        subsystem: subsystem.subsystem,
        subsystemLabel: subsystem.label
      }))
    );

    const filteredActiveHwTypes = transformedResult.filter(item =>
      activeHwTypes.includes(item.hwType)
    );

    const filteredResult = filteredActiveHwTypes.filter(item => {
      if (Object.keys(exclude).includes(item.class)) {
        if (exclude[item.class].subsystems) {
          if (exclude[item.class].subsystems.includes(item.subsystem)) {
            return false;
          }
        }
        if (exclude[item.class].hwTypes) {
          if (exclude[item.class].hwTypes[item.hwType]) {
            if (exclude[item.class].hwTypes[item.hwType].includes(item.subsystem)) {
              return false;
            }
          }
        }
      }
      if (excludedHwTypes.includes(item.hwType)) {
        return false;
      }

      return true;
    });

    return filteredResult.map((item) => {
      if ([ClassKey.SAN, ClassKey.STORAGE].includes(item.class as ClassKey)) {
        return {
          class: item.class,
          classLabel: item.classLabel,
          subsystem: item.subsystem,
          subsystemLabel: item.subsystemLabel,
        };
      }

      return {
        hwType: item.hwType,
        hwTypeLabel: item.hwTypeLabel,
        subsystem: item.subsystem,
        subsystemLabel: item.subsystemLabel,
      };
    });
  }

  async getSubsystems(active: boolean, _class?: string, hw_type?: string, type?: string, tool?: string): Promise<any[] | Subsystem[]> {
    let subsystems: SubsystemEntity[] = [];
    let hwTypes: string[] = hw_type ? [hw_type] : [];
    let activeHwTypes: string[] = undefined;

    // agents are always active
    if (active && !['linux', 'windows', 'docker', 'solaris'].includes(hw_type)) {
      activeHwTypes = (await this.hostCfgRepository.createQueryBuilder().select('hw_type').distinct(true).getRawMany()).map((obj) => {
        return obj.hw_type;
      });
    }

    if (_class) {
      const classHwTypes = await this.hwTypesRepository.findBy({ class: _class });
      for (const classHwType of classHwTypes) {
        hwTypes.push(classHwType.hw_type);
      }
    }

    if (activeHwTypes !== undefined) {
      hwTypes = hwTypes.filter(hwType => activeHwTypes.includes(hwType));
    }

    if (!_class && !hw_type) {
      subsystems = await this.subsystemsRepository.find({
        relations: {
          hw_type_entity: true
        }
      });
      hwTypes = subsystems.map(subsystems => subsystems.hw_type);
    } else {
      subsystems = await this.subsystemsRepository.find({
        where: {
          hw_type: In(hwTypes)
        }, relations: {
          hw_type_entity: true
        }
      });
      hwTypes = subsystems.map(subsystems => subsystems.hw_type);
    }

    if (hwTypes.length === 0) {
      return [];
    }

    if (type) {
      switch (type) {
        case 'custom_group':
          subsystems = subsystems.filter(subsystem => subsystem.properties?.customGroup === true);
          break;
        case 'alerting':
          subsystems = subsystems.filter(subsystem => subsystem.properties?.alerting === true);
          break;
        case 'alertingPing':
          subsystems = subsystems.filter(subsystem => subsystem.properties?.pingable === true);
          break;
        case 'aliases':
          subsystems = subsystems.filter(subsystem => subsystem.properties?.aliases === true);
          break;
        case 'customLinks':
          subsystems = subsystems.filter(subsystem => subsystem.properties?.customLinks === true);
          break;
        case 'mapping':
          subsystems = subsystems.filter(subsystem => ['device', 'volume', 'host'].includes(subsystem.subsystem));
          break;
        case 'tracker':
          subsystems = subsystems.filter(subsystem => subsystem.properties?.tracker === true);
          break;
        case 'tags':
          subsystems = subsystems.filter(subsystem => subsystem.properties?.tags === true);
          break;
        case 'top':
          subsystems = subsystems.filter(subsystem => subsystem.properties?.top === true);
          break;
        case 'configuration':
          subsystems = subsystems.filter(subsystem => subsystem.properties?.configuration === true);
          if (tool && tool === 'exporter') {
            subsystems = subsystems.filter(subsystem => subsystem.properties?.exporter?.['configuration'] === true);
          } else if (tool && tool === 'reporter') {
            subsystems = subsystems.filter(subsystem => subsystem.properties?.reporter?.['configuration'] === true);
          }
          break;
        case 'performance':
        case 'metrics':
        case 'timeseries':
          subsystems = subsystems.filter(subsystem => subsystem.properties?.performance === true);
          if (tool && tool === 'exporter') {
            subsystems = subsystems.filter(subsystem => subsystem.properties?.exporter?.['performance'] === true);
          } else if (tool && tool === 'reporter') {
            subsystems = subsystems.filter(subsystem => subsystem.properties?.reporter?.['performance'] === true);
          }
          break;
        case 'customTable':
          subsystems = subsystems.filter(subsystem => subsystem.properties?.reporter?.['customTable'] === true);
          break;
        case 'healthStatus':
        case 'health_status':
          subsystems = subsystems.filter(subsystem => subsystem.properties?.['healthStatus'] === true);
          if (tool) {
            if (tool === 'exporter') {
              subsystems = subsystems.filter(subsystem => subsystem.properties?.exporter?.['healthStatus'] === true);
            } else if (tool === 'reporter') {
              subsystems = subsystems.filter(subsystem => subsystem.properties?.reporter?.['healthStatus'] === true);
            }
          }
          break;
        case 'topology':
          subsystems = subsystems.filter(subsystem => subsystem.properties?.['topology'] === true);
          break;
        default:
          break;
      }
    }

    if (active) {
      const activeSubsystems = (await this.objectItemsRepository.createQueryBuilder("object_item")
        .select(['subsystem', 'hw_type'])
        .distinctOn(['subsystem'])
        .where("object_item.hw_type IN (:...hwTypes)", { hwTypes: hwTypes })
        .getRawMany()).map(item => item.subsystem);

      subsystems = subsystems.filter(subsystem => activeSubsystems.includes(subsystem.subsystem));
    }

    if (_class) {
      // filter duplicates
      subsystems = subsystems.filter((value, index, self) =>
        index === self.findIndex((t) => (
          t.subsystem === value.subsystem
        ))
      );
    }

    return subsystems.map(subsystem => {
      return {
        label: subsystem.label ? subsystem.label : subsystem.subsystem,
        subsystem: subsystem.subsystem,
        hw_type: !_class ? subsystem.hw_type : undefined,
        hw_type_label: !_class ? subsystem.hw_type_entity.label : undefined,
        class: subsystem.hw_type_entity.class,
      };
    });
  }

  getVirtCrossPlatformParents(): Subsystem[] {
    return [{
      label: 'ESXi (VMware)',
      subsystem: 'esxi',
      hw_type: 'vmware'
    }, {
      label: 'Server (IBM Power)',
      subsystem: 'server',
      hw_type: 'power'
    }, {
      label: 'Host (Nutanix)',
      subsystem: 'host',
      hw_type: 'nutanix'
    }, {
      label: 'Node (Proxmox)',
      subsystem: 'node',
      hw_type: 'proxmox'
    }, {
      label: 'Server (OracleVM)',
      subsystem: 'server',
      hw_type: 'oraclevm'
    }, {
      label: 'Node (OpenShift)',
      subsystem: 'node',
      hw_type: 'openshift'
    }];
  }

  // async getSubsystems(active: boolean, hw_type?: string): Promise<any[] | SubsystemWithLabel[]> {
  //   if (!active) {
  //     if (hw_type) {
  //       return this.subsystemsRepository.find({ hw_type: hw_type });
  //     } else {
  //       //return this.subsystemsRepository.find();
  //       let subsystems = [];
  //       const results =  await this.hwTypesRepository.createQueryBuilder("hw_types")
  //         .innerJoinAndSelect(Subsystems, "subsystem", "subsystem.hw_type = hw_types.hw_type")
  //         .getRawMany();
  //       for (const result of results) {
  //         if (result['subsystem_label']) {
  //           subsystems.push({
  //             hw_type: result['hw_types_hw_type'],
  //             hw_type_label: result['hw_types_label'],
  //             class: result['hw_types_class'],
  //             subsystem: result['subsystem_subsystem'],
  //             label: result['subsystem_label'],
  //           })
  //         }
  //       }
  //       return subsystems;
  //     }
  //   } else {
  //     if (hw_type) {
  //       return await getRepository(SubsystemMetrics)
  //         .createQueryBuilder('subsystemMetrics')
  //         .select('DISTINCT subsystemMetrics.subsystem', 'subsystem')
  //         .where('subsystemMetrics.hw_type = :hw_type', { hw_type: hw_type })
  //         .getRawMany();
  //     } else {
  //       return await getRepository(SubsystemMetrics)
  //         .createQueryBuilder('subsystemMetrics')
  //         .select('DISTINCT subsystemMetrics.subsystem', 'subsystem')
  //         .getRawMany();
  //     }
  //   }
  // }

  filterStorageSubsystems(subsystems: Subsystem[]): Subsystem[] {
    return subsystems.filter(s => ['device', 'host', 'node', 'pool', 'volume'].includes(s.subsystem));
  }

  async findParentSubsystems(subsystem: string, hwType?: string, _class?: string): Promise<Subsystem[]> {
    let parents: Subsystem[] = [];
    let subsystems: string[] = [];
    let subsysItems: { [subsystem: string]: Item[]; } = {};
    let items = await this.getItems({
      _class: _class,
      hw_type: hwType,
      subsystem: subsystem,
      withParents: true
    });

    items.forEach(item => {
      item.parents.forEach(parent => {
        if (parent._parent) {
          if (!subsystems.includes(parent._parent.subsystem)) {
            subsystems.push(parent._parent.subsystem);
          }
          if (!subsysItems[parent._parent.subsystem]) {
            subsysItems[parent._parent.subsystem] = [{
              item_id: parent._parent.item_id,
              label: parent._parent.label
            }];
          } else {
            if (!subsysItems[parent._parent.subsystem].find(item => item.item_id === parent._parent.item_id)) {
              subsysItems[parent._parent.subsystem].push({
                item_id: parent._parent.item_id,
                label: parent._parent.label
              });
            }
          }
        }
      });
    });

    const subsystemsDef = await this.getSubsystems(false, _class, hwType);
    for (const subsystem of subsystemsDef) {
      if (subsystems.includes(subsystem.subsystem)) {
        parents.push({
          subsystem: subsystem.subsystem,
          hw_type: hwType,
          class: _class,
          label: subsystem.label,
          items: subsysItems[subsystem.subsystem] ? subsysItems[subsystem.subsystem] : []
        });
      }
    }

    if (_class === 'storage') {
      parents = this.filterStorageSubsystems(parents);
    }

    return Architecture.sortByLabel(parents);
  }

  async getByHwTypeAndSubsystem(hw_type: string, subsystem: string) {
    return this.objectItemsRepository.find({ where: { subsystem, hw_type }, relations: { parents: { _parent: true } }, order: { label: 'ASC' } });
  }

  async getItems(attributes: SearchAttributes) {
    let where: FindOptionsWhere<ObjectItem> = {};
    let relations: FindOptionsRelations<ObjectItem> = {
      'hw_type_entity': true
    };
    if (attributes._class) {
      where['hw_type_entity'] = {
        class: attributes._class
      };
    }
    if (attributes.parents) {
      relations['parents'] = true;
      where['parents'] = [
        {
          parent: In(attributes.parents)
        }, {
          _parent: {
            agent_host: {
              item_id: In(attributes.parents)
            }
          }
        }];
    }
    if (attributes.withParents) {
      relations['parents'] = {
        '_parent': true
      };
    }
    if (attributes.childSubsystem) {
      relations['children'] = {
        '_child': true
      };
      where['children'] = {
        '_child': {
          'subsystem': attributes.childSubsystem
        }
      };
    }
    if (attributes.subsystem) {
      where['subsystem'] = attributes.subsystem;
    }
    if (attributes.hw_type) {
      if (attributes.hw_type === 'storage') {
        const hwTypes = Object.keys(Storage.technology);
        where['hw_type'] = In(hwTypes);
      } else if (attributes.hw_type === 'san') {
        const hwTypes = Object.keys(San.technology);
        where['hw_type'] = In(hwTypes);
      } else {
        where['hw_type'] = attributes.hw_type;
      }
    }
    if (attributes.search) {
      where['label'] = ILike("%" + attributes.search + "%");
    }
    if (attributes.withAgentData) {
      relations.agent = {
        _agent: {
          properties: true
        }
      };
    }
    if (attributes.withMappingData) {
      relations.mappings = true;
    }

    return this.objectItemsRepository.find({
      withDeleted: attributes.withDeleted ? true : undefined,
      where: where,
      relations: relations,
      order: {
        label: 'ASC'
      }
    });
  }

  async getRootItems(hostcfgRelation: boolean = false): Promise<ObjectItem[]> {
    return await this.objectItemsRepository.find({
      relations: {
        parents: true,
        hw_type_entity: true,
        hostcfg_relations: hostcfgRelation ? {
          _hostcfg: true
        } : undefined
      },
      where: [{
        subsystem: 'device',
        hw_type_entity: {
          class: In(['storage', 'san', 'lan'])
        }
      }, {
        parents: {
          parent: IsNull()
        },
        hw_type: Not(In(['timescaledb', 'linux'])),
        subsystem: In(['device', 'server', 'cluster', 'db', 'vcenter', 'host'])
      }]
    });
  }

  async getItem(item_id: string) {
    return await this.objectItemsRepository.findOneBy({ item_id: item_id });
  }

  async getItemWithParents(item_id: string) {
    return await this.objectItemsRepository.findOne({
      where: {
        item_id: item_id
      },
      relations: {
        parents: {
          _parent: true
        },
        hw_type_entity: true
      },
      order: {
        label: 'ASC'
      }
    });
  }

  async getParentsByIds(itemIds: string[]): Promise<IParent> {
    let parents: IParent = {};
    const items = await this.objectItemsRepository.find({
      where: {
        children: {
          child: In(itemIds)
        }
      },
      relations: {
        children: true
      },
      order: {
        subsystem: 'ASC',
        label: 'ASC'
      }
    });

    for (const item of items) {
      for (const child of item.children) {
        if (parents[child.child]) {
          parents[child.child].push({
            label: item.label,
            item_id: item.item_id,
            subsystem: item.subsystem
          });
        } else {
          parents[child.child] = [{
            label: item.label,
            item_id: item.item_id,
            subsystem: item.subsystem
          }];
        }
      }
    }

    return parents;
  }

  async getItemsByIds(item_ids: string[], withParents: boolean = false, raw?: boolean): Promise<ObjectItem[]> {
    if (raw) {
      const placeholders = item_ids.map((_, i) => `$${i + 1}`).join(', ');
      return await this.objectItemsRepository.query(
        `
      SELECT item_id, label, alias
      FROM object_items
      WHERE item_id IN (${placeholders})
    `,
        item_ids
      );
    }
    return await this.objectItemsRepository.find({
      where: {
        item_id: In(item_ids)
      },
      order: {
        label: 'ASC'
      },
      relations: withParents ? {
        parents: {
          _parent: true
        }
      } : undefined
    });
  }

  async findParents(itemIds: string[], subsystems?: string[]) {

    const itemsWithParents = await this.objectItemsRepository.find({
      relations: {
        parents: {
          _parent: true
        }
      },
      where: {
        item_id: In(itemIds),
        parents: subsystems && subsystems.length >= 1 ? {
          _parent: {
            subsystem: In(subsystems)
          }
        } : undefined
      }
    });

    let parentDict: { [item_id: string]: Item[]; } = {};
    for (const item of itemsWithParents) {
      parentDict[item.item_id] = item.parents.map(parent => {
        return {
          item_id: parent._parent.item_id,
          label: parent._parent.label,
          subsystem: parent._parent.subsystem
        };
      });
    }

    return parentDict;
  }

  getClassesDef() {
    let classes: IClass[] = [];
    for (const _class of Object.keys(ClassesDef)) {
      if (_class === 'Xormon') {
        continue; // skip self monitoring class
      }
      // IStorageSubsystem -> IDefaultSubsystem, get metrics from tabs definitions
      if (_class === 'Storage' || _class === 'San') {
        let hwTypes: ITechnology = {};
        const hwTypesDef: ITechnology = ClassesDef[_class]['technology'];
        for (const hwType in hwTypesDef) {
          hwTypes[hwType] = {
            label: hwTypesDef[hwType].label ? hwTypesDef[hwType].label : hwType,
            order: hwTypesDef[hwType].order ? hwTypesDef[hwType].order : undefined,
            subsystems: {}
          };
          for (const subsystem in hwTypesDef[hwType].subsystems) {
            let metrics: IMetrics = {};
            if (hwTypesDef[hwType].subsystems[subsystem]['metrics']) {
              for (const metric in hwTypesDef[hwType].subsystems[subsystem]['metrics']) {
                const metricDef = hwTypesDef[hwType].subsystems[subsystem]['metrics'][metric];
                if (metricDef === undefined) {
                  console.warn(`[${hwType}] [${subsystem}] [${metric}] Metric definition not found`);
                  continue;
                }
                metrics[metric] = {
                  metric: metric,
                  label: metricDef['label'],
                  unit: metricDef['unit'],
                  shortcut: metricDef['shortcut'],
                  defaultPrefix: metricDef['defaultPrefix']
                    ? metricDef['defaultPrefix']
                    : undefined
                };
              }
            }
            else if (hwTypesDef[hwType].subsystems[subsystem]['single']) {
              const singlePage = hwTypesDef[hwType].subsystems[subsystem]['single'];
              for (const tab in singlePage) {
                for (const metricsDef in singlePage[tab]) {
                  for (const metric in singlePage[tab][metricsDef]) {
                    if (singlePage[tab][metricsDef][metric]['metric']) {
                      metrics[singlePage[tab][metricsDef][metric]['metric']] = {
                        metric: singlePage[tab][metricsDef][metric]['metric'],
                        label: singlePage[tab][metricsDef][metric]['label'],
                        unit: singlePage[tab][metricsDef][metric]['unit'],
                        shortcut: singlePage[tab][metricsDef][metric]['shortcut'],
                        defaultPrefix: singlePage[tab][metricsDef][metric]['defaultPrefix']
                          ? singlePage[tab][metricsDef][metric]['defaultPrefix']
                          : undefined
                      };
                    }
                  }
                }
              }
            }
            hwTypes[hwType]['subsystems'][subsystem] = {
              label: hwTypesDef[hwType]['subsystems'][subsystem].label ? hwTypesDef[hwType]['subsystems'][subsystem].label : undefined,
              metrics: metrics
            };
          }
        }
        classes.push({
          class: _class.toLowerCase(),
          hwTypes: hwTypes
        });
      } else {
        classes.push({
          class: _class.toLowerCase(),
          hwTypes: ClassesDef[_class]['technology']
        });
      }
    }

    return classes;
  }

  async findSubsystem(subsystem: string, hwType?: string, _class?: string): Promise<Subsystem> {
    return await this.subsystemsRepository.findOne({
      relations: _class ? {
        hw_type_entity: {
          _class: true
        }
      } : undefined,
      where: {
        subsystem: subsystem,
        hw_type: hwType ? hwType : undefined,
        hw_type_entity: _class ? {
          class: _class
        } : undefined
      }
    });
  }

  async filterAgentMappings(items: ObjectItem[]): Promise<ObjectItem[]> {
    const server_ids = items.map((item) => item.item_id);
    const mappings = await this.agentMappingRepository.findBy({ agent_id: In(server_ids) });
    const mapped_server_ids = mappings.map((mapping) => mapping.agent_id);
    const servers = items.filter((item) => !mapped_server_ids.includes(item.item_id));

    return servers;
  }

  private deviceGroupItemMapper(item: ObjectItem): DeviceGroupObjectItems {
    const isOsAgent = OS_AGENT_HW_TYPES.includes(item.hw_type as HwTypeKey) && item.subsystem === 'server';
    return {
      item_id: item.item_id,
      label: item.label,
      hw_type: isOsAgent ? 'OS Agent' : item?.hw_type_entity?.label,
      className: item?.hw_type_entity?._class?.label,
    };
  }

  async getDeviceGroupItems(_class: string, hw_type?: string, groupIds?: number[]) {
    let objectItems = await this.getObjectItemsForDeviceGroup(_class, hw_type);

    if (_class === 'all') {
      //items.filter(objectItem => allHwTypes.includes(objectItem.hw_type))
      return objectItems
        .filter(objectItem => findRootSubsystem(objectItem.hw_type_entity.class, objectItem.hw_type))
        .map(this.deviceGroupItemMapper);
    } else {
      if (hw_type === 'all') {
        return objectItems
          .filter(objectItem => {
            return (
              findRootSubsystem(objectItem.hw_type_entity.class, objectItem.hw_type) &&
              objectItem.hw_type_entity.class === _class
            );
          })
          .map(this.deviceGroupItemMapper);
      } else if (hw_type === 'linux') {
        return objectItems
          .filter(objectItem =>
            objectItem.subsystem === "server" &&
            ['linux', 'windows', 'as400', 'solaris'].includes(objectItem.hw_type)
        ).map(this.deviceGroupItemMapper);
      } else {
        return objectItems
          .filter(objectItem =>
            findRootSubsystem(objectItem.hw_type_entity.class, objectItem.hw_type) &&
            objectItem.hw_type === hw_type
        ).map(this.deviceGroupItemMapper);
      }
    }
  }

  async getObjectItemsForDeviceGroup(_class?: string, hw_type?: string): Promise<ObjectItem[]> {
    /*
     * HW types with possible parents (eg. ESXi -> iLO)
     */
    const rootsWithParents = [
      HwTypeKey.HPEILO,
      HwTypeKey.DIDRAC,
      HwTypeKey.LXCLARITY,
      HwTypeKey.HPEONEVIEW,
    ];

    if (hw_type === "linux") {
      return await this.objectItemsRepository.find({
        relations: {
          parents: true,
          hw_type_entity: {
            _class: true
          }
        },
        where: {
          hw_type: In([HwTypeKey.LINUX, HwTypeKey.WINDOWS, HwTypeKey.AS400, HwTypeKey.SOLARIS]),
          subsystem: "server"
        }
      });
    }

    if (rootsWithParents.includes(hw_type as HwTypeKey) || _class === "serversp") {
      return await this.objectItemsRepository.find({
        relations: {
          parents: true,
          hw_type_entity: {
            _class: true
          }
        },
        where: {
          hw_type: hw_type && hw_type !== "all" && rootsWithParents.includes(hw_type as HwTypeKey) ? hw_type : In(rootsWithParents),
          subsystem: In([...new Set(Object.values(rootSubsystems)), 'device'])
        },
        order: {
          hw_type: 'ASC'
        }
      });
    }

    const includeOsAgents = _class === 'all' || (_class === 'server' && hw_type === 'all');
    const includeServerSp = _class === 'all';

    // devices may sit under a root group or a SAN fabric (e.g. sanbrcd switch -> fabric)
    const groups = await this.objectItemsRepository.find({
      select: ['item_id'],
      where: [{
        subsystem: 'group',
        parents: {
          parent: IsNull()
        }
      }, {
        subsystem: 'fabric'
      }]
    });
    const items = await this.objectItemsRepository.find({
      relations: {
        parents: true,
        hw_type_entity: {
          _class: true
        }
      },
      where: {
        parents: {
          parent: Or(IsNull(), Any([...groups.map(g => g.item_id)]))
        },
        hw_type: hw_type && hw_type != "all" ? hw_type : Not(In([HwTypeKey.TIMESCALEDB, HwTypeKey.LINUX, HwTypeKey.AS400, HwTypeKey.SOLARIS, HwTypeKey.WINDOWS, ...rootsWithParents])),
        subsystem: In([...new Set(Object.values(rootSubsystems)), 'device'])
      },
      order: {
        hw_type: 'ASC'
      }
    });
    const filtered = items.filter(item => {
      const expectedSubsystem = rootSubsystems[item.hw_type];
      if (!expectedSubsystem) return true;
      return item.subsystem === expectedSubsystem || item.subsystem === 'device';
    });

    const extraItems: ObjectItem[] = [];

    if (includeOsAgents) {
      const osAgentItems = await this.objectItemsRepository.find({
        relations: {
          parents: true,
          hw_type_entity: {
            _class: true
          }
        },
        where: {
          hw_type: In(OS_AGENT_HW_TYPES),
          subsystem: "server"
        }
      });
      extraItems.push(...osAgentItems);
    }

    if (includeServerSp) {
      const serverSpItems = await this.objectItemsRepository.find({
        relations: {
          parents: true,
          hw_type_entity: {
            _class: true
          }
        },
        where: {
          hw_type: In(rootsWithParents),
          subsystem: In([...new Set(Object.values(rootSubsystems)), 'device'])
        },
        order: {
          hw_type: 'ASC'
        }
      });
      extraItems.push(...serverSpItems);
    }

    return [...filtered, ...extraItems];
  }

  async getDeviceGroupItemsWithRegex(regexPreview: RegexPreviewDTO): Promise<DeviceGroupObjectItems[]> {
    let objectItems = await this.getObjectItemsForDeviceGroup(regexPreview.class, regexPreview.hw_type);
    let filteredObjectItems = regexPreview.hw_type === "linux" ?
      objectItems
        .filter(objectItem =>
          objectItem.subsystem === "server" &&
          ['linux', 'windows', 'as400', 'solaris'].includes(objectItem.hw_type)
      ).map(this.deviceGroupItemMapper) : objectItems
        .filter(objectItem => {
           const classMatches = !regexPreview.class || regexPreview.class === "all"
             || objectItem.hw_type_entity.class === regexPreview.class;
           const hwTypeMatches = !regexPreview.hw_type || regexPreview.hw_type === "all"
             || objectItem.hw_type === regexPreview.hw_type;
           return (
             findRootSubsystem(objectItem.hw_type_entity.class, objectItem.hw_type) &&
             classMatches &&
             hwTypeMatches
           );
         })
        .map(this.deviceGroupItemMapper);
    return filteredObjectItems.filter(item => new RegExp(regexPreview.regex[0]).test(item.label));
  }
  getVendors(): string[] {
    return getVendorKeys();
  }
  getVendorDeviceLabel(vendor: string): string[] {
    return getVendorDevice(vendor);
  }

  async get5minIntervals(): Promise<string[]> {
    return MetricsWrapper.getMin5MinutesInterval();
  }
}
