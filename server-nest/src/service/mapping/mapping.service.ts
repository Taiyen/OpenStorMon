import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In, Like } from 'typeorm';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';

const config = {
  powerSerialPropertyName: 'SerialNumber',
  vmwareOsUuidPropertyName: 'os_uuid',
};

@Injectable()
export class MappingService {
  constructor(
    @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
    @InjectRepository(ItemProperty) private itemPropertiesRepository: Repository<ItemProperty>,
    @InjectRepository(ItemRelation) private itemRelationsRepository: Repository<ItemRelation>
  ) { }

  async findVm(id: string, label?: string) {
    const vm = await this.objectItemsRepository.findOne({
      where: [
        { item_id: id.toLowerCase() },
        { item_id: id.toUpperCase() }
      ]
    });

    if (vm) {
      return vm;
    } else {
      return null;
    }
  }

  async findVmIbmcloud(id: string) {
    const part_id = id.split("-").slice(1).join("-");
    const vm = await this.objectItemsRepository.findOne({
      where: [
        { item_id: Like("%" + part_id.toLowerCase()) },
        { item_id: Like("%" + part_id.toUpperCase()) }
      ]
    });
    if (vm) {
      return vm;
    } else {
      return null;
    }
  }

  async findVmwareVmByOsUuid(id: string): Promise<string> {
    const vm = await this.itemPropertiesRepository.findOneBy({ property_name: config.vmwareOsUuidPropertyName, property_value: id.toUpperCase() });
    return vm ? vm.item_id : null;
  }

  async findVmwareVm(id: string, label?: string) {
    const vmId = await this.findVmwareVmByOsUuid(id);
    if (!vmId) {
      return null;
    }

    const vm = await this.objectItemsRepository.findOneBy({ item_id: vmId });

    if (vm) {
      return vm;
    } else {
      return null;
    }
  }

  async findPowerServerBySerial(serial: string): Promise<string> {
    const server = await this.itemPropertiesRepository.findOneBy({ property_name: config.powerSerialPropertyName, property_value: serial });
    return server ? server.item_id : null;
  }

  async findPowerVm(serverSerial: string, vmLabel: string) {
    const vms = await this.objectItemsRepository.findBy({ hw_type: 'power', subsystem: 'vm', label: vmLabel });
    if (vms.length === 0) {
      return null;
    } else if (vms.length === 1) {
      return vms[0];
    }

    const serverId = await this.findPowerServerBySerial(serverSerial);
    if (!serverId) {
      return null;
    }

    const children = await this.itemRelationsRepository.findBy({
      parent: serverId,
      child: In(
        vms.map((vm) => {
          return vm.item_id;
        })
      ),
    });
    if (children.length === 1) {
      return vms.find((vm) => vm.item_id === children[0].child);
    } else {
      return null;
    }
  }
}
