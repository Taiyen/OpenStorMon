import { IHwTypeBase } from '@dto/architecture.dto';
import { SubsystemProperties } from '@common/elements/subsystem.elements';
import { getDataSource } from '@xormon/config/dataSource';
import { Class } from '@entity/class.entity';
import { HwType } from '@entity/hwType.entity';
import { Subsystem } from '@entity/subsystem.entity';
import * as _Class from '@xormon/service/metrics/Classes';
import { App } from '../configuration/App';
import { In, Not } from 'typeorm';
import { classDefinitionLabel, ClassKey } from '@const/class.constants';
import { ObjectItem } from '@entity/objectItem.entity';
import { ItemRelation } from '@entity/itemRelation.entity';
import { exclude, excludedHwTypes } from '@xormon/service/configuration/Item';

interface TypeWithLabel {
  label: string;
}

export interface IClass {
  class: string;
  label: string;
  order?: number;
  hw_types?: IHwType[];
}

export interface IHwType extends IHwTypeBase {
  class: string;
  //hw_type: string;
  //label: string;
  subsystems?: ISubsystem[];
  order?: number;
  //active?: boolean;
  matching_models?: string[]
}

export interface ISubsystem {
  subsystem: string;
  label: string;
  hw_type?: string;
  hw_type_label?: string;
  class?: string;
  top?: string[];
  properties?: SubsystemProperties;
}

export class Architecture {
  static allowedHwTypes() : string[] {
    //return Microservice.list().map(ms => ms.microservice);
    return App.allowedHwTypes();
  }

  static getInternalMonitoringSubsystems(): ISubsystem[] {
    return [{
      label: 'Task',
      subsystem: 'task',
      hw_type: 'application',
      properties: {}
    }]
  }

  static async getClasses(withHwTypes: boolean = false) {
    let allowed = App.isProduction() ? this.allowedHwTypes() : undefined;

    let iclass: IClass[] = [];
    const classes = await getDataSource()
      .getRepository(Class)
      .find({
        relations: {
          hw_types: true
        }, order: {
          class_order: 'ASC'
        },
        where: {
          _class: Not(In(['xormon'])) // skip self-monitoring class
        }
    });
    for (const _class of classes) {
      if (!withHwTypes) {
        iclass.push({
          label: _class.label,
          class: _class._class,
        });
      } else {
        let iHwTypes: IHwType[] = [];
        for (const hwType of _class.hw_types) {
          if (allowed !== undefined && !allowed.includes(hwType.hw_type)) {
            continue;
          }
          iHwTypes.push({
            class: hwType.class,
            hw_type: hwType.hw_type,
            label: hwType.label,
          });
        }
        iclass.push({
          label: _class.label,
          class: _class._class,
          hw_types: iHwTypes,
        });
      }
    }


    return iclass;
  }

  static async getHwTypes(withSubsystems: boolean = false, _class?: string | string []) {
    let allowed = App.isProduction() ? this.allowedHwTypes() : undefined;

    const hwTypes = await getDataSource()
        .getRepository(HwType)
      .find({
        where: {
          class: Array.isArray(_class) ? In(_class) : _class,
          hw_type: Not(In(['application', 'database', 'timescaledb']))
        }, relations: {
          subsystems: true
        }, order: {
            hw_type_order: 'ASC'
          }
        });
    let iHwTypes: IHwType[] = [];
    for (const hwType of hwTypes) {

      if (allowed !== undefined && !allowed.includes(hwType.hw_type)) {
        continue;
      }

      if (!withSubsystems) {
        iHwTypes.push({
          class: hwType.class.toLowerCase(),
          hw_type: hwType.hw_type,
          label: hwType.label,
        });
      } else {
        let iSubsystems: ISubsystem[] = [];
        for (const subsystem of hwType.subsystems) {
          iSubsystems.push({
            subsystem: subsystem.subsystem,
            label: subsystem.label,
          });
        }
        iHwTypes.push({
          class: hwType.class,
          hw_type: hwType.hw_type,
          label: hwType.label,
          subsystems: iSubsystems,
        });
      }
    }

    return iHwTypes;
  }

  static async getHwType(findHwType: string, withSubsystems: boolean = false) {
    const hwType = await getDataSource()
      .getRepository(HwType)
      .findOne({ where: { hw_type: findHwType }, relations: { subsystems: true } });
    if (!hwType) return null;
    if (!withSubsystems) {
      return {
        class: hwType.class,
        hw_type: hwType.hw_type,
        label: hwType.label,
      };
    } else {
      let iSubsystems: ISubsystem[] = [];
      for (const subsystem of hwType.subsystems) {
        iSubsystems.push({
          subsystem: subsystem.subsystem,
          label: subsystem.label,
        });
      }
      return {
        class: hwType.class,
        hw_type: hwType.hw_type,
        label: hwType.label,
        subsystems: iSubsystems,
      };
    }
  }

  /** Without search excluded hwTypes and subsystems */
  static async classAndHwTypeSubsystems() {
    const hwTypeRepository = await getDataSource().getRepository(HwType)
    const result = await hwTypeRepository.find({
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

    const filteredResult = transformedResult.filter(item => {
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

      return true
    })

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

  static async getSubsystems(byHwType?: string, type?: string) {
    let allowed = App.isProduction() ? this.allowedHwTypes() : undefined;

    let subsys = byHwType
      ? await getDataSource()
        .getRepository(Subsystem)
        .find({ where: { hw_type: byHwType }, relations: { hw_type_entity: true } })
      : await getDataSource()
        .getRepository(Subsystem)
        .find({ where: { hw_type: Not(In(['application', 'database']))}, relations: { hw_type_entity: true } });
    let subsystems: ISubsystem[] = [];

    for (const subsystem of subsys) {
      if (allowed !== undefined && !allowed.includes(subsystem.hw_type)) {
        continue;
      }

      if (type && type === 'customGroup' && (subsystem.properties && subsystem.properties.customGroup === false)) {
        continue;
      }

      subsystems.push({
        label: subsystem.label ? subsystem.label : subsystem.subsystem,
        subsystem: subsystem.subsystem,
        hw_type: subsystem.hw_type,
        hw_type_label: subsystem.hw_type_entity.label,
        class: subsystem.hw_type_entity.class,
      });
    }
    return subsystems;
  }

  static getClassesFromMetrics(withHwTypes: boolean = false) {
    let iclass: IClass[] = [];
    const classes = Object.keys(_Class);
    for (const _class of classes) {
      if (!withHwTypes) {
        iclass.push({
          label: _Class[_class].label ? _Class[_class].label : _class,
          order: _Class[_class].order !== undefined ? _Class[_class].order : null,
          class: _class.toLowerCase(),
        });
      } else {
        let iHwTypes: IHwType[] = [];
        const hwTypes = Object.keys(_Class[_class]['technology']);
        for (const hwType of hwTypes) {
          iHwTypes.push({
            class: _class.toLowerCase(),
            hw_type: hwType,
            label: _Class[_class]['technology'][hwType]['label'] ? _Class[_class]['technology'][hwType]['label'] : hwType,
            order: _Class[_class]['technology'][hwType]['order'] ? _Class[_class]['technology'][hwType]['order'] : null
          });
        }
        iclass.push({
          label: _Class[_class].label ? _Class[_class].label : _class,
          order: _Class[_class].order !== undefined ? _Class[_class].order : null,
          class: _class.toLowerCase(),
          hw_types: iHwTypes,
        });
      }
    }
    return iclass;
  }

  static isToolEnabled(obj: { [key: string]: boolean; }, allKeys: string[]): { [key: string]: boolean; } {
    const result: { [key: string]: boolean; } = {};
    if (obj && typeof obj === 'object') {
      for (const key of Object.keys(obj)) {
        if (obj[key] === true) {
          result[key] = false;
        }
      }
    }
    for (const key of allKeys) {
      result[key] = !(obj?.[key] === true);
    }
    return result;
  }


  static getHwTypesFromMetrics(withSubsystems: boolean = false, _class?: string) {
    let _classes: string[] = [];
    if (_class) {
      _classes.push(_class);
    } else {
      _classes = Object.keys(_Class);
    }

    const hasTopology = (classDef: _Class.IClassDefinition, subsystem: string) => {
      if (!classDef.topology?.topologies) return false;
      for (const topologyType of Object.keys(classDef.topology.topologies)) {
        const topologyDef = classDef.topology.topologies[topologyType];
        if (typeof topologyDef === 'string') {
          continue;
        }
        if (topologyDef.subsystems && topologyDef.subsystems.includes(subsystem)) {
          return true;
        }
      }
      return false;
    };

    let iHwTypes: IHwType[] = [];
    for (const _classItem of _classes) {
      const className = _classItem.charAt(0).toUpperCase() + _classItem.slice(1).toLowerCase();
      const hwTypes = Object.keys(_Class[className]['technology']);
      for (const hwType of hwTypes) {
        if (!withSubsystems) {
          iHwTypes.push({
            class: className.toLowerCase(),
            hw_type: hwType,
            label: _Class[className]['technology'][hwType]['label'] ? _Class[className]['technology'][hwType]['label'] : hwType,
          });
        } else {
          if (!_Class[className]['technology'][hwType]['subsystems']) {
            continue;
          }
          const iSubsystems: ISubsystem[] = [];
          const subsystems = Object.keys(_Class[className]['technology'][hwType]['subsystems']);
          for (const subsystem of subsystems) {
            const subsystemDef = _Class[className]['technology'][hwType]['subsystems'][subsystem];
            const allExcluded = subsystemDef['excludedTools']?.all === true;
            iSubsystems.push({
              subsystem: subsystem,
              label: subsystemDef['label']
                ? subsystemDef['label']
                : subsystem,
              top: subsystemDef['top']
                ? subsystemDef['top']
                : undefined,
              properties: {
                overview: subsystemDef['overview'] !== undefined,
                top: subsystemDef['top'] !== undefined,
                customGroup: !(subsystemDef['excludedTools']?.customGroup === true || (allExcluded === true && subsystemDef['excludedTools']?.customGroup !== false)),
                alerting: !(subsystemDef['excludedTools']?.alerting === true || (allExcluded === true && subsystemDef['excludedTools']?.alerting !== false)),
                exporter: !(subsystemDef['excludedTools']?.exporter === true || (allExcluded === true && subsystemDef['excludedTools']?.exporter !== false))
                  ? this.isToolEnabled(subsystemDef['excludedTools']?.exporter, ['configuration', 'performance'])
                  : false,
                reporter: !(subsystemDef['excludedTools']?.reporter === true || (allExcluded === true && subsystemDef['excludedTools']?.reporter !== false))
                  ? {
                    ...this.isToolEnabled(subsystemDef['excludedTools']?.reporter, ['configuration', 'performance', 'healthStatus']),
                    customTable: subsystemDef.customTables !== undefined && Object.keys(subsystemDef.customTables).length > 0
                  }
                  : false,
                aliases: subsystemDef['aliases'] === true
                || (className == classDefinitionLabel[ClassKey.STORAGE] && ['pool', 'volume', 'host'].includes(subsystem))
                || (className == classDefinitionLabel[ClassKey.SAN] && subsystem === 'sanport'),
                customLinks: subsystemDef['customLinks'] === true
                  || (className == classDefinitionLabel[ClassKey.STORAGE] && ['device', 'pool', 'volume', 'host'].includes(subsystem)),
                tracker: subsystemDef.configuration && Object.keys(subsystemDef.configuration).find(key => subsystemDef.configuration[key]?.detection === true) !== undefined,
                pingable: subsystemDef['pingable'] === true,
                performance: (subsystemDef['metrics'] !== undefined && Object.keys(subsystemDef['metrics']).length > 0)
                  || (subsystemDef['single'] !== undefined && Object.keys(subsystemDef['single']).length > 0),
                configuration: (subsystemDef['configuration'] !== undefined && Object.keys(subsystemDef['configuration']).length > 0),
                tags: !(subsystemDef['excludedTools']?.tags === true || (allExcluded === true && subsystemDef['excludedTools']?.tags !== false)),
                healthStatus: subsystemDef['healthStatus'] === true,
                topology: hasTopology(_Class[className], subsystem)
              }
            });
          }
          iHwTypes.push({
            class: className.toLowerCase(),
            hw_type: hwType,
            label: _Class[className]['technology'][hwType]['label'] ? _Class[className]['technology'][hwType]['label'] : hwType,
            subsystems: iSubsystems,
          });
        }
      }
    }
    return iHwTypes;
  }

  static getHwTypeFromMetrics(findHwType: string, withSubsystems: boolean = false) {
    let _classes: string[] = Object.keys(_Class);

    for (const _classItem of _classes) {
      const className = _classItem.charAt(0).toUpperCase() + _classItem.slice(1).toLowerCase();
      const hwTypes = Object.keys(_Class[className]['technology']);
      for (const hwType of hwTypes) {
        if (hwType === findHwType) {
          if (!withSubsystems) {
            return {
              class: className.toLowerCase(),
              hw_type: hwType,
              label: _Class[className]['technology'][hwType]['label'] ? _Class[className]['technology'][hwType]['label'] : hwType,
            };
          } else {
            if (!_Class[className]['technology'][hwType]['subsystems']) {
              continue;
            }
            const iSubsystems: ISubsystem[] = [];
            const subsystems = Object.keys(_Class[className]['technology'][hwType]['subsystems']);
            for (const subsystem of subsystems) {
              iSubsystems.push({
                subsystem: subsystem,
                label: _Class[className]['technology'][hwType]['subsystems'][subsystem]['label']
                  ? _Class[className]['technology'][hwType]['subsystems'][subsystem]['label']
                  : subsystem,
                top: _Class[className]['technology'][hwType]['subsystems'][subsystem]['top']
                  ? _Class[className]['technology'][hwType]['subsystems'][subsystem]['top']
                  : undefined,
              });
            }
            return {
              class: className.toLowerCase(),
              hw_type: hwType,
              label: _Class[className]['technology'][hwType]['label'] ? _Class[className]['technology'][hwType]['label'] : hwType,
              subsystems: iSubsystems,
            };
          }
        }
      }
    }
    return null;
  }

  static getSubsystemsFromMetrics(byHwType?: string): ISubsystem[] {
    let subsystems: ISubsystem[] = [];
    let hwTypes = Architecture.getHwTypesFromMetrics(true);
    for (const hwType of hwTypes) {
      if (byHwType && byHwType !== hwType.hw_type) {
        continue;
      }
      for (const subsys of hwType.subsystems) {
        subsystems.push({
          label: subsys.label,
          subsystem: subsys.subsystem,
          hw_type: hwType.hw_type,
          hw_type_label: hwType.label,
          class: hwType.class,
          top: subsys.top ? subsys.top : undefined,
          properties: subsys.properties
            ? subsys.properties
            : {}
        });
      }
    }
    return subsystems;
  }

  static sortByLabel<Type extends TypeWithLabel>(items:Type[]): Type[] {
    if (Array.isArray(items) && items.length >= 1 && items[0].label !== undefined) {
      return items.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    } else {
      return items;
    }
  }

  static async getLatestChange(): Promise<Date> {
    const repoConfig = [
      {
        entity: ObjectItem,
        columns: [
          "created_at",
          "updated_at",
          "deleted_at",
        ],
        where: "entity.object_id <> 'xormon' AND entity.item_id <> 'selfmonitdb'",
      },
      {
        entity: ItemRelation,
        columns: [
          "created_at",
          "updated_at",
        ],
      },
    ];

    let latest = null;
    for (const conf of repoConfig) {
      const repo = getDataSource().getRepository(conf.entity);
      const {latestfound} = await repo
          .createQueryBuilder('entity')
          .where(conf.where ?? "1 = 1")
          .select(`MAX(GREATEST(${conf.columns.map((c) => `entity.${c}`).join(', ')}))`, 'latestfound')
          .getRawOne();
      if (latestfound > latest) {
        latest = latestfound;
      }
    }

    return latest;
  }

  static async getLatestTreeChange(): Promise<Date> {
    const repoConfig = [
      {
        entity: ObjectItem,
        columns: [
          "created_at",
          "deleted_at",
        ],
        where: "entity.object_id <> 'xormon' AND entity.item_id <> 'selfmonitdb'",
      },
      {
        entity: ItemRelation,
        columns: [
          "created_at",
          "deleted_at",
        ],
      },
    ];

    let latest = null;
    for (const conf of repoConfig) {
      const repo = getDataSource().getRepository(conf.entity);
      const {latestfound} = await repo
          .createQueryBuilder('entity')
          .where(conf.where ?? "1 = 1")
          .select(`MAX(GREATEST(${conf.columns.map((c) => `entity.${c}`).join(', ')}))`, 'latestfound')
          .getRawOne();
      if (latestfound > latest) {
        latest = latestfound;
      }
    }

    return latest;
  }

  static async getLatestTreeChangeByHwType(hwType: string, debug: boolean = false): Promise<Date> {
    const ds = getDataSource();

    const oiResult = await ds.getRepository(ObjectItem)
      .createQueryBuilder('entity')
      .where('entity.hw_type = :hwType', { hwType })
      .andWhere("entity.object_id <> 'xormon' AND entity.item_id <> 'selfmonitdb'")
      .select('MAX(GREATEST(entity.created_at, entity.deleted_at))', 'latestfound')
      .getRawOne();

    const irResult = await ds.getRepository(ItemRelation)
      .createQueryBuilder('ir')
      .innerJoin(ObjectItem, 'parent_oi', 'parent_oi.item_id = ir.parent')
      .where('parent_oi.hw_type = :hwType', { hwType })
      .select('MAX(GREATEST(ir.created_at, ir.deleted_at))', 'latestfound')
      .getRawOne();

    const dates = [oiResult?.latestfound, irResult?.latestfound].filter(Boolean);
    if (dates.length === 0) return null;
    const latest = new Date(Math.max(...dates.map(d => new Date(d).getTime())));

    if (debug) {
      const oiLatest = oiResult?.latestfound ? new Date(oiResult.latestfound) : null;
      const irLatest = irResult?.latestfound ? new Date(irResult.latestfound) : null;
      const source = (oiLatest && oiLatest.getTime() === latest.getTime()) ? 'ObjectItem' : 'ItemRelation';

      if (source === 'ObjectItem' && oiLatest) {
        const culprit = await ds.getRepository(ObjectItem)
          .createQueryBuilder('entity')
          .where('entity.hw_type = :hwType', { hwType })
          .andWhere("entity.object_id <> 'xormon' AND entity.item_id <> 'selfmonitdb'")
          .andWhere('(entity.created_at = :ts OR entity.deleted_at = :ts)', { ts: oiLatest })
          .select(['entity.item_id', 'entity.label', 'entity.subsystem', 'entity.created_at', 'entity.deleted_at'])
          .limit(5)
          .getMany();
        const count = await ds.getRepository(ObjectItem)
          .createQueryBuilder('entity')
          .where('entity.hw_type = :hwType', { hwType })
          .andWhere("entity.object_id <> 'xormon' AND entity.item_id <> 'selfmonitdb'")
          .andWhere('(entity.created_at = :ts OR entity.deleted_at = :ts)', { ts: oiLatest })
          .getCount();
        console.log(`[ACL cache debug] hwType=${hwType} stale due to ObjectItem (${count} items at ${oiLatest.toISOString()}, IR latest=${irLatest?.toISOString() ?? 'null'}):`,
          culprit.map(c => ({ item_id: c.item_id, label: c.label, subsystem: c.subsystem, created_at: c.createdAt, deleted_at: c.deletedAt })));
      }
      if (source === 'ItemRelation' && irLatest) {
        const culprit = await ds.getRepository(ItemRelation)
          .createQueryBuilder('ir')
          .innerJoin(ObjectItem, 'parent_oi', 'parent_oi.item_id = ir.parent')
          .where('parent_oi.hw_type = :hwType', { hwType })
          .andWhere('(ir.created_at = :ts OR ir.deleted_at = :ts)', { ts: irLatest })
          .select(['ir.parent', 'ir.child', 'ir.created_at', 'ir.deleted_at'])
          .limit(5)
          .getRawMany();
        const count = await ds.getRepository(ItemRelation)
          .createQueryBuilder('ir')
          .innerJoin(ObjectItem, 'parent_oi', 'parent_oi.item_id = ir.parent')
          .where('parent_oi.hw_type = :hwType', { hwType })
          .andWhere('(ir.created_at = :ts OR ir.deleted_at = :ts)', { ts: irLatest })
          .getCount();
        console.log(`[ACL cache debug] hwType=${hwType} stale due to ItemRelation (${count} relations at ${irLatest.toISOString()}, OI latest=${oiLatest?.toISOString() ?? 'null'}):`,
          culprit);
      }
    }

    return latest;
  }
}
