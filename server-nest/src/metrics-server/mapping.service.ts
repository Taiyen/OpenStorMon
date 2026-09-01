import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In, Like, ILike } from 'typeorm';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { License } from '@xormon/config/License';
import { ClassKey } from '@dto/constants/class.constants';
import { HwTypeKey } from '@dto/constants/hwTypeKey.constants';
import { AgentMapping } from "../entity/agentMapping.entity";

const config = {
  powerSerialPropertyName: 'SerialNumber',
  vmwareOsUuidPropertyName: 'os_uuid',
  proxmoxUUIDPropertyName: 'uuid',
};

@Injectable()
export class MappingService {
  constructor(
    @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
    @InjectRepository(ItemProperty) private itemPropertiesRepository: Repository<ItemProperty>,
    @InjectRepository(ItemRelation) private itemRelationsRepository: Repository<ItemRelation>,
    @InjectRepository(AgentMapping) private agentMappingsRepository: Repository<AgentMapping>,
  ) { }

  private uuidMappingCache: { [id: string]: ObjectItem; } = {};

  async getExceededLimits(_class: ClassKey, hwType: HwTypeKey): Promise<boolean> {
    const limits = await License.getLimits();
    return limits[_class]?.hwTypes[hwType]?.agentLimits?.exceeded ?? false;
  }

  async isAlreadyMapped(id: string): Promise<ObjectItem> {
    const item = await this.agentMappingsRepository.findOne({
      relations: {
        _item: true,
      },
      where: {
        agent_id: In([`Linux_${id.toLowerCase()}`, `Linux_${id.toUpperCase()}`, id.toLowerCase(), id.toUpperCase()]),
      },
    });

    if (item) {
      return item._item;
    } else {
      return null;
    }
  }

  async findVm(id: string, label?: string): Promise<ObjectItem> {
    const cacheKey = `vm:${id}:${label}`;
    if (this.uuidMappingCache[cacheKey]) {
      return this.uuidMappingCache[cacheKey];
    }

    const vm = await this.objectItemsRepository.findOne({
      where: [
        { item_id: id.toLowerCase() },
        { item_id: id.toUpperCase() }
      ]
    });


    if (vm) {
      this.uuidMappingCache[cacheKey] = vm;
      return vm;
    } else {
      return null;
    }
  }

  async findVmIbmcloud(id: string): Promise<ObjectItem> {
    const cacheKey = `ibmcloud:${id}`;
    if (this.uuidMappingCache[cacheKey]) {
      return this.uuidMappingCache[cacheKey];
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
      this.uuidMappingCache[cacheKey] = vm;
      return vm;
    } else {
      return null;
    }
  }

  async findSkytapVm(id: string): Promise<ObjectItem> {
    const cacheKey = `skytap:${id}`;
    if (this.uuidMappingCache[cacheKey]) {
      return this.uuidMappingCache[cacheKey];
    }
    const limits = await License.getLimits();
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
      this.uuidMappingCache[cacheKey] = vm;
      return vm;
    } else {
      return null;
    }

  }

  async findVmwareVmByOsUuid(id: string): Promise<string> {
    const vm = await this.itemPropertiesRepository.findOneBy({ property_name: config.vmwareOsUuidPropertyName, property_value: id.toUpperCase() });
    return vm ? vm.item_id : null;
  }

  async findVmwareVm(id: string, label?: string): Promise<ObjectItem> {
    const cacheKey = `vmware:${id}`;
    if (this.uuidMappingCache[cacheKey]) {
      return this.uuidMappingCache[cacheKey];
    }

    const vmId = await this.findVmwareVmByOsUuid(id);
    if (!vmId) {
      return null;
    }

    const vm = await this.objectItemsRepository.findOneBy({ item_id: vmId });

    if (vm) {
      this.uuidMappingCache[cacheKey] = vm;
      return vm;
    } else {
      return null;
    }
  }

  async findProxmoxVmByUuid(id: string): Promise<string> {
    const vms = await this.itemPropertiesRepository.find({ where: { property_name: config.proxmoxUUIDPropertyName } });
    const lcId = id.toLowerCase();
    const vm = vms.find(vm => vm.property_value.toLowerCase().includes(lcId));
    return vm ? vm.item_id : null;
  }

  async findKubernetesNodeByUuid(id: string): Promise<ObjectItem> {
    const cacheKey = `kubernetes:${id}`;
    if (this.uuidMappingCache[cacheKey]) {
      return this.uuidMappingCache[cacheKey];
    }

    const node = await this.itemPropertiesRepository.findOne({
      where: {
        property_name: "uuid",
        property_value: id,
        _item: {
          hw_type: In(["kubernetes", "openshift"]),
        },
      },
      relations: {
        _item: true,
      },
    });

    if (node?._item) {
      this.uuidMappingCache[cacheKey] = node._item;
      return node._item;
    }

    return null;
  }

  async findProxmoxVM(id: string): Promise<ObjectItem> {
    const cacheKey = `proxmox:${id}`;
    if (this.uuidMappingCache[cacheKey]) {
      return this.uuidMappingCache[cacheKey];
    }

    const vmId = await this.findProxmoxVmByUuid(id);
    if (!vmId) {
      return null;
    }

    const vm = await this.objectItemsRepository.findOneBy({ item_id: vmId });

    if (vm) {
      this.uuidMappingCache[cacheKey] = vm;
      return vm;
    } else {
      return null;
    }
  }

  // Convert SMBIOS/DMI mixed-endian UUID to RFC 4122 big-endian format.
  // SMBIOS stores the first 3 groups in little-endian byte order,
  // while XenServer (XenAPI) uses standard big-endian (RFC 4122).
  private smbiosUuidToRfc4122(uuid: string): string {
    const parts = uuid.toLowerCase().split('-');
    if (parts.length !== 5) return null;
    const reverseBytes = (hex: string) =>
      hex.match(/.{2}/g)?.reverse().join('') ?? hex;
    return [
      reverseBytes(parts[0]),
      reverseBytes(parts[1]),
      reverseBytes(parts[2]),
      parts[3],
      parts[4],
    ].join('-');
  }

  async findXenserverVm(id: string): Promise<ObjectItem> {
    const cacheKey = `xenserver:${id}`;
    if (this.uuidMappingCache[cacheKey]) {
      return this.uuidMappingCache[cacheKey];
    }

    // Some XenServer versions pass the UUID unchanged (SMBIOS == XenAPI),
    // others use SMBIOS mixed-endian format requiring byte-swap conversion.
    // Try both: original UUID first, then the byte-swapped variant.
    const candidates = [id.toLowerCase()];
    const convertedUuid = this.smbiosUuidToRfc4122(id);
    if (convertedUuid && convertedUuid !== candidates[0]) {
      candidates.push(convertedUuid);
    }

    const vm = await this.objectItemsRepository.findOne({
      where: candidates.map(uuid => ({
        item_id: uuid,
        hw_type: 'xenserver',
        subsystem: 'vm',
      })),
    });

    if (vm) {
      this.uuidMappingCache[cacheKey] = vm;
      return vm;
    }
    return null;
  }

  async findOvirtVm(id: string): Promise<ObjectItem> {
    const cacheKey = `ovirt:${id}`;
    if (this.uuidMappingCache[cacheKey]) {
      return this.uuidMappingCache[cacheKey];
    }

    // oVirt VM item_id is the engine VM UUID, which equals the SMBIOS system
    // UUID presented to the guest. The direct (canonical) match is already
    // handled by findVm(); here we additionally cover guests that report the
    // UUID in SMBIOS mixed-endian byte order (same case as XenServer).
    const candidates = [id.toLowerCase()];
    const convertedUuid = this.smbiosUuidToRfc4122(id);
    if (convertedUuid && convertedUuid !== candidates[0]) {
      candidates.push(convertedUuid);
    }

    const vm = await this.objectItemsRepository.findOne({
      where: candidates.map(uuid => ({
        item_id: uuid,
        hw_type: 'ovirt',
        subsystem: 'vm',
      })),
    });

    if (vm) {
      this.uuidMappingCache[cacheKey] = vm;
      return vm;
    }
    return null;
  }

  async findPowerServerBySerial(serial: string): Promise<string> {
    const server = await this.itemPropertiesRepository.findOneBy({ property_name: config.powerSerialPropertyName, property_value: serial });
    return server ? server.item_id : null;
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

  async findPowerVm(serverSerial: string, vmLabel: string, lpar_id?: string): Promise<ObjectItem> {
    const cacheKey = `power:${serverSerial}:${vmLabel}:${lpar_id}`;
    if (this.uuidMappingCache[cacheKey]) {
      return this.uuidMappingCache[cacheKey];
    }

    // Run both queries in parallel since they're independent
    const [vms, serverId] = await Promise.all([
      this.objectItemsRepository.findBy(lpar_id ? [
        {
          hw_type: 'power', subsystem: 'vm', properties: {
            property_name: 'PartitionID', property_value: lpar_id
          }
        },
        { hw_type: 'power', subsystem: 'vm', label: vmLabel }
      ] : [
        { hw_type: 'power', subsystem: 'vm', label: vmLabel }
      ]),
      this.findPowerServerBySerial(serverSerial)
    ]);

    if (vms.length === 0 || !serverId) {
      return null;
    }

    const children = await this.itemRelationsRepository.findBy({
      parent: serverId,
      child: In(vms.map(vm => vm.item_id)),
    });

    if (children.length !== 1) {
      return null;
    }

    const result = vms.find(vm => vm.item_id === children[0].child);
    this.uuidMappingCache[cacheKey] = result;
    return result;
  }
}
