import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In, Like, ILike, IsNull, Not } from 'typeorm';
import { ItemProperty } from '@entity/itemProperty.entity';
import { ItemRelation } from '@entity/itemRelation.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { License } from '@xormon/config/License';
import { ClassKey } from '@const/class.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { AgentMapping } from '@entity/agentMapping.entity';
import { AgentMappingCandidate } from '@entity/agentMappingCandidate.entity';

@Injectable()
export class MappingService {
  constructor(
    @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
    @InjectRepository(ItemProperty) private itemPropertiesRepository: Repository<ItemProperty>,
    @InjectRepository(ItemRelation) private itemRelationsRepository: Repository<ItemRelation>,
    @InjectRepository(AgentMapping) private agentMappingsRepository: Repository<AgentMapping>,
    @InjectRepository(AgentMappingCandidate) private agentMappingCandidatesRepository: Repository<AgentMappingCandidate>,
  ) { }

  private mappingCache: { [id: string]: Partial<ObjectItem>; } = {};

  async getExceededLimits(_class: ClassKey, hwType: HwTypeKey): Promise<boolean> {
    const limits = await License.getLimits();
    return limits[_class]?.hwTypes[hwType]?.agentLimits?.exceeded ?? false;
  }

  async isAlreadyMapped(id: string): Promise<Partial<ObjectItem>> {
    if (this.mappingCache[id]) {
      return this.mappingCache[id];
    }

    const item = await this.agentMappingsRepository.findOne({
      relations: {
        _item: true,
      },
      where: {
        agent_id: In([`Linux_${id.toLowerCase()}`, `Linux_${id.toUpperCase()}`, id.toLowerCase(), id.toUpperCase()]),
      },
    });

    if (item) {
      const partialItem: Partial<ObjectItem> = {
        item_id: item._item.item_id,
        label: item._item.label,
        hw_type: item._item.hw_type,
      };
      this.mappingCache[id] = partialItem;
      return partialItem;
    } else {
      return null;
    }
  }

  async findMappingCandidate(id: string): Promise<Partial<ObjectItem>> {
    if (this.mappingCache[id]) {
      return this.mappingCache[id];
    }
    const item = await this.objectItemsRepository.findOne({
      relations: {
        mapping_candidate: true
      }, where: [{
        item_id: In([id.toLowerCase(), id.toUpperCase(), id])
      }, {
          mapping_candidate: {
            value: In([`${id.toLowerCase()}`, `${id.toUpperCase()}`, id])
          }
        }]
    });
    if (item) {
      const partialItem: Partial<ObjectItem> = {
        item_id: item.item_id,
        label: item.label,
        hw_type: item.hw_type,
      };
      this.mappingCache[id] = partialItem;
      return partialItem;
    }
    return null;
  }

  async findPowerMappingCandidate(serial: string, label: string, lpar_id: string): Promise<Partial<ObjectItem>> {
    if (this.mappingCache[`${serial}_${lpar_id}`]) {
      return this.mappingCache[`${serial}_${lpar_id}`];
    }

    const candidate = await this.agentMappingCandidatesRepository.findOne({
      relations: {
        _item: true,
      },
      where: {
        //value: In([`${serial}_${label}`, `${serial}_${label.toUpperCase()}`, `${serial}_${label.toLowerCase()}`])
        value: In([`${serial}_${label}`, `${serial}_${lpar_id}`]),
        // soft-deleted item is not joined (_item is null) and would sort first in DESC order
        _item: { item_id: Not(IsNull()) },
      },
      // stale LPAR with the same serial_lpar_id may still exist, prefer the one HMC still updates
      order: {
        _item: { updatedAt: 'DESC' },
      },
    });

    if (candidate) {
      const partialItem: Partial<ObjectItem> = {
        item_id: candidate._item.item_id,
        label: candidate._item.label,
        hw_type: candidate._item.hw_type,
      };
      this.mappingCache[`${serial}_${lpar_id}`] = partialItem;
      return partialItem;
    }
    return null;
  }

  async findVmIbmcloud(id: string): Promise<Partial<ObjectItem>> {
    const cacheKey = `ibmcloud:${id}`;
    if (this.mappingCache[cacheKey]) {
      return this.mappingCache[cacheKey];
    }
    const exceeded = await this.getExceededLimits(ClassKey.CLOUD, HwTypeKey.IBMCLOUD);
    if (exceeded) {
      return null;
    }
    const idParts = id.split("-");
    if (idParts.length < 2) {
      return null;
    }
    const part_id = idParts.slice(1).join("-")
    if (part_id === "") return null;
    const vm = await this.objectItemsRepository.findOne({
      where: {
        item_id: ILike("%" + part_id),
        hw_type: "ibmcloud"
      },
    });
    if (vm) {
      const partialItem: Partial<ObjectItem> = {
        item_id: vm.item_id,
        label: vm.label,
        hw_type: vm.hw_type,
      };
      this.mappingCache[cacheKey] = partialItem;
      return partialItem;
    } else {
      return null;
    }
  }

  async findSkytapVm(id: string): Promise<Partial<ObjectItem>> {
    const cacheKey = `skytap:${id}`;
    if (this.mappingCache[cacheKey]) {
      return this.mappingCache[cacheKey];
    }

    const exceeded = await this.getExceededLimits(ClassKey.CLOUD, HwTypeKey.SKYTAP);
    if (exceeded) {
      return null;
    }
    const vmProps = await this.itemPropertiesRepository.findBy({ property_name: 'disk_mapping_ids', property_value: ILike("%" + id + "%") });
    if (vmProps.length === 0) {
      return null;
    }

    const vm = await this.objectItemsRepository.findOneBy({ item_id: vmProps[0].item_id });
    if (vm) {
      const partialItem: Partial<ObjectItem> = {
        item_id: vm.item_id,
        label: vm.label,
        hw_type: vm.hw_type,
      };
      this.mappingCache[cacheKey] = partialItem;
      return partialItem;
    } else {
      return null;
    }

  }

  async findSolarisZone(hostId: string, label: string): Promise<ObjectItem> {
    const solaris = await this.objectItemsRepository.findOne({
      relations: {
        properties: true,
      },
      where: {
        hw_type: 'solaris',
        subsystem: In(['cdom', 'ldom', 'osagent']),
        properties: {
          property_name: 'host_id',
          property_value: hostId
        }
      }
    });

    if (!solaris) {
      return null;
    }

    const zone = await this.objectItemsRepository.findOne({
      relations: {
        parents: true
      },
      where: {
        hw_type: 'solaris',
        subsystem: 'zone',
        label: label,
        parents: {
          parent: solaris.item_id
        }
      }
    })

    return zone ? zone : null;
  }
}
