import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IStatusDefinition, Item } from '@dto/architecture.dto';
import { ITEM_STATUS } from '@const/aclResponse.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { StatusHostCfgBase, StatusHostCfgExtended } from '@dto/healthStatus.dto';
import { HealthStatus, Status, StatusPriority, StatusType } from '@entity/healthStatus.entity';
import { HostCfg } from '@entity/hostcfg.entity';
import { HostcfgRelation } from '@entity/hostcfgRelation.entity';
import { HwType } from '@entity/hwType.entity';
import { ItemProperty } from '@entity/itemProperty.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { URL } from '@xormon/service/menu/menu/URL';
import { In, Not, Repository } from 'typeorm';
import { getStatusDefinitions } from '../metrics/Definitions';
import { CustomGroupWrapper } from '../custom_group/CustomGroupWrapper';
import { ItemGroupWrapper } from '../custom_group/ItemGroupWrapper';
import { AlertingGroup } from '@entity/alertingGroup.entity';

@Injectable()
export class HealthStatusService {
  public static LAST_DATA_UPDATE_LIMIT = 60 * 60 * 1000; // ms
  private LAST_DATA_UPDATE_LIMIT = HealthStatusService.LAST_DATA_UPDATE_LIMIT;

  constructor(
    @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
    @InjectRepository(HostCfg) private hostCfgRepository: Repository<HostCfg>,
    @InjectRepository(HostcfgRelation) private hostCfgRelationsRepository: Repository<HostcfgRelation>,
    @InjectRepository(HwType) private hwTypesRepository: Repository<HwType>,
    @InjectRepository(HealthStatus) private healthStatusRepository: Repository<HealthStatus>,
    @InjectRepository(ItemProperty) private itemPropertyRepository: Repository<ItemProperty>,
  ) {}

  async getHostCfg(uuid: string): Promise<HostCfg> {
    return this.hostCfgRepository.findOneBy({ hostcfg_id: uuid });
  }

  async getHostsCfg(ignored: boolean, blacklist:string[] = [HwTypeKey.PROXMOX, HwTypeKey.VMWARE]): Promise<HostCfg[]> {
    let statusDefinitions: IStatusDefinition;
        statusDefinitions = getStatusDefinitions();
    let statusSubsystems = Object.values(statusDefinitions).map(definition => definition.explicit);

    return this.hostCfgRepository.find({
      where: {
        disabled: false,
        ignore_health_status: ignored !== undefined ? ignored : undefined,
        hw_type: blacklist.length >= 1 ? Not(In(blacklist)) : undefined,
        relations: {
          _item: {
            subsystem: In(statusSubsystems)
          }
        }
      },
      relations:{
        status: true,
        hw_type_entity: true,
        relations: {
          _item: {
            health_status: true
          }
        }
      }
    });
  }

  async getHostCfgStatus(includeIgnored: boolean, specificIds: string[] = undefined, blacklist:string[] = [HwTypeKey.PROXMOX, HwTypeKey.VMWARE]): Promise<HostCfg[]> {
    return this.hostCfgRepository.find({
      where:{
        hostcfg_id : specificIds ? In(specificIds) : undefined,
        disabled: false,
        ignore_health_status: includeIgnored !== undefined ? includeIgnored : undefined,
        hw_type: blacklist.length >= 1 ? Not(In(blacklist)) : undefined,
      },
      relations:{
        hw_type_entity: true,
        status: true,
      }
    });
  }

  async getHostCfgByHWType(hw_type: string = null): Promise<HostCfg[]> {
    return this.hostCfgRepository.findBy({ hw_type: hw_type });
  }

  async getHealthStatuses(): Promise<HealthStatus[]> {
    return await this.healthStatusRepository.find();
  }

  async getHealthStatus(item_id: string[], status: Status): Promise<HealthStatus[]> {
    return await this.healthStatusRepository.findBy({ item_id: In(item_id), status: status ? status : undefined});
  }

  async getHostcfgRelations(hostcfg_id: string): Promise<HostcfgRelation[]> {
    return await this.hostCfgRelationsRepository.findBy({ hostcfg_id: hostcfg_id });
  }

  async getHostcfgRelationsAll(): Promise<HostcfgRelation[]> {
    return await this.hostCfgRelationsRepository.find();
  }

  async getItem(item_id: string): Promise<ObjectItem> {
    return await this.objectItemsRepository.findOneBy({ item_id: item_id });
  }

  async getItemsByHwType(hw_type: string): Promise<ObjectItem[]> {
    return await this.objectItemsRepository.findBy({ hw_type: hw_type });
  }

  async saveHealthStatus(healthStatus: HealthStatus[]): Promise<number> {
    const insert = await this.healthStatusRepository.save(healthStatus, {chunk: 250});
    return insert.length;
  }

  async getHwTypes(active?: boolean): Promise<HwType[]> {
    if (active) {
      let hw_types = await this.hwTypesRepository.find();
      let hw_types_active: HwType[] = [];
      for (let hw_type of hw_types) {
        let hostcfg = await this.getHostCfgByHWType(hw_type.hw_type);
        if (hostcfg.length !== 0) {
          hw_types_active.push(hw_type);
        }
      }
      return hw_types_active;
    } else {
      return await this.hwTypesRepository.find();
    }
  }

  async getHwType(hw_type: string): Promise<HwType> {
    return await this.hwTypesRepository.findOneBy({ hw_type: hw_type });
  }

  async getDeviceHS(hostcfgs:HostCfg[], byStatus: Status, groupIds? ) {
    let healthStatusHostCfg: StatusHostCfgExtended[] = [];

    let statusDefinitions: IStatusDefinition;
    statusDefinitions = getStatusDefinitions();

    let cleanItemIds = groupIds !== undefined ? await ACLCheck.filterItems(groupIds, hostcfgs.map(device => device.hostcfg_id)) : [];
    for (const hostcfg_entity of hostcfgs) {
      let hostcfgStatus = Status.UNKNOWN;
      let timestamp;
      let note = "";

      if(!cleanItemIds.includes(hostcfg_entity.hostcfg_id)){
        if(groupIds !== undefined && await ACLCheck.getHwTypeStatus(groupIds, hostcfg_entity.hw_type) !== ITEM_STATUS.granted){
            continue;
        }
      }

      if (hostcfg_entity.relations && hostcfg_entity.relations.length) {
        if (hostcfg_entity.hw_type !== 'nutanix') {
          const foundHS = hostcfg_entity.relations.find(relation => relation._item && statusDefinitions && statusDefinitions[relation._item.hw_type] && statusDefinitions[relation._item.hw_type]["explicit"] === relation._item.subsystem)
          if (foundHS && foundHS._item && foundHS._item.health_status && foundHS._item.health_status.length){
            let hs = foundHS._item.health_status.find(hs => hs.type === "health");
            hostcfgStatus =  hs && hs.status ? hs.status : Status.UNKNOWN;
            timestamp = hs && hs.updatedAt !== null ? hs.updatedAt.valueOf() : null;
            note = hs && hs.data ? hs.data : "";
            if (hostcfgStatus !== Status.ERROR && new Date().getTime() - timestamp > this.LAST_DATA_UPDATE_LIMIT) {
              hostcfgStatus = Status.UNKNOWN;
              note = "No current data";
            }
          } else {
            hostcfgStatus = undefined;
          }
        } else if (hostcfg_entity.hw_type === 'nutanix') {
          let clusters = hostcfg_entity.relations.filter(relation => {
            if(relation && relation._item && relation._item.subsystem === 'cluster'){
              return relation;
            }
          });
          for (const cluster of clusters) {
              if ('health_status' in cluster._item && cluster._item.health_status && cluster._item.health_status.length) {
                  let currentHS = cluster._item.health_status.find(hs => hs.type === "health");
                  // A cluster item may carry rows of other types only; no health row is UNKNOWN, never a crash.
                  if (currentHS && (currentHS.status === Status.ERROR || currentHS.status === Status.WARNING)) {
                      if (hostcfgStatus !== Status.ERROR) {
                        hostcfgStatus = currentHS.status;
                        timestamp = currentHS.updatedAt ? currentHS.updatedAt.getTime() : null;
                      }
                      note += `${currentHS.data}\n`;
                  }
              }
          }
          if (hostcfgStatus !== Status.ERROR && new Date().getTime() - timestamp > this.LAST_DATA_UPDATE_LIMIT) {
            hostcfgStatus = Status.UNKNOWN;
          }
        }
      } else {
        hostcfgStatus = undefined;
      }

      let datacheck = 0;
      let connection = 0;
      if ('status' in hostcfg_entity && hostcfg_entity.status){
        datacheck = hostcfg_entity.status['data'] ? 0 : 1;
        connection = hostcfg_entity.status['connection'] ? 0 : 1;
      }

      let useId = ['nutanix', 'database', 'power', 'ibmtsm', 'postgres', 'sqlserver'].includes(hostcfg_entity.hw_type) ? undefined : hostcfg_entity.hostcfg_id;
      // A hostcfg whose hw_type row did not join is still a device; it must not take the read down.
      const hwTypeEntity = hostcfg_entity.hw_type_entity ? hostcfg_entity.hw_type_entity : undefined;
      healthStatusHostCfg.push({
        class: hwTypeEntity ? hwTypeEntity.class : undefined,
        hw_type: hwTypeEntity ? hwTypeEntity.hw_type : hostcfg_entity.hw_type,
        hw_type_label: hwTypeEntity ? hwTypeEntity.label : hostcfg_entity.hw_type,
        label: hostcfg_entity.label,
        item_id: hostcfg_entity.hostcfg_id,
        updatedAt: timestamp,
        note: note,
        status: hostcfgStatus,
        data: datacheck,
        connection: connection,
        ignored: hostcfg_entity.ignore_health_status,
        ignore_reason: hostcfg_entity.ignore_health_status_reason,
        url: URL.generate(hwTypeEntity ? hwTypeEntity.hw_type : hostcfg_entity.hw_type, "health-status", useId),
      });
    }

    return healthStatusHostCfg;
  }

  getStatus(hostcfg_entity: HostCfg, type:string ) : StatusHostCfgBase {
    let healthStatusHostCfg: StatusHostCfgBase;
      let status:Status = Status.UNKNOWN;
      let timestamp;
      let note = "";
      if ('status' in hostcfg_entity && hostcfg_entity.status !== null) {
        timestamp = new Date(hostcfg_entity.status.updatedAt).getTime();
        if (type === "data"){
          timestamp = new Date(hostcfg_entity.status.lastData).getTime();
        }

        //check if updatedAt is inside of an OK window
        if (new Date().getTime() - timestamp  < this.LAST_DATA_UPDATE_LIMIT) {
          if (hostcfg_entity.status[type]) {
            status = Status.OK;
          }else{
            status = Status.ERROR;
            note   = hostcfg_entity.status.message;
          }
        } else {
          status = Status.UNKNOWN;
          note   = "No current data";
        }
      } else {
        status = Status.UNKNOWN;
        note   = "No data";
      }

      healthStatusHostCfg = {
        types: [],
        class: hostcfg_entity.hw_type_entity.class,
        hw_type: hostcfg_entity.hw_type_entity.hw_type,
        hw_type_label: hostcfg_entity.hw_type_entity.label,
        label: hostcfg_entity.label,
        item_id: hostcfg_entity.hostcfg_id,
        updatedAt: timestamp,
        note: note,
        status: status,
        ignored: hostcfg_entity.ignore_health_status,
        ignore_reason: hostcfg_entity.ignore_health_status_reason,
        url: URL.generate(hostcfg_entity.hw_type_entity.hw_type, "health-status", hostcfg_entity.hostcfg_id),
      };

    return healthStatusHostCfg;
  }

  setStatusBySeverity(currentStatus:string, status:string) {
    if (!currentStatus) {
      currentStatus = status;
    } else {
      if (this.getStatusPriority(status) > this.getStatusPriority(currentStatus)) {
        currentStatus = status;
      }
    }

    return currentStatus;
  }

  getStatusPriority(status){
    let statusPriority: StatusPriority = new StatusPriority();
    let prio = statusPriority.priority[status];
    if (status !== "unknown"){
      prio++;
    }

    return prio;
  }

}