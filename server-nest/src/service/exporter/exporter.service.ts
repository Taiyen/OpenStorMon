import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ExportFormat, ExportType, SaveExport, TopInterval } from '@xormon/common/exporter.dto';
import { Export } from '@xormon/entity/export.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { Top } from '@xormon/entity/top.entity';
import { In, Not, Repository } from 'typeorm';
import { ItemGroupWrapper } from '../custom_group/ItemGroupWrapper';
import { XormonException } from '@xormon/exception/xormon.exception';
import { HttpStatus } from '@nestjs/common/enums';
import { ItemGroup } from '@xormon/entity/itemGroup.entity';
import { HostCfg } from '@xormon/entity/hostcfg.entity';
import { Vendors, vendorsBackup, vendorsLan, vendorsSan, vendorsStorage, vendorsTape } from '@xormon/common/constants/vendors.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { hostnameKeys } from '@xormon/common/hostcfgs/deviceProps';

const vendorMap: { [key in ClassKey]?: Vendors } = {
  "storage": vendorsStorage,
  "lan": vendorsLan,
  "san": vendorsSan,
  "backup": vendorsBackup,
  "tape": vendorsTape
}

@Injectable()
export class ExporterService {
  constructor(
    @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
    @InjectRepository(Top) private topRepository: Repository<Top>,
    @InjectRepository(Export) private exporterRepository: Repository<Export>,
    @InjectRepository(ItemGroup) private itemGroupRepository: Repository<ItemGroup>,
    @InjectRepository(HostCfg) private hostCfgRepository: Repository<HostCfg>
  ) { }

  async findItem(): Promise<ObjectItem[]> {
    return await this.objectItemsRepository.find();
  }

  async getItem(itemId: string): Promise<ObjectItem> {
    return await this.objectItemsRepository.findOneBy({ item_id: itemId });
  }

  async findInItems(itemIds: string[]): Promise<ObjectItem> {
    return await this.objectItemsRepository.findOneBy({ item_id: In(itemIds) });
  }

  arrList(arr: any[]) {
    let dbArray = '(\'\', ';
    for (const [i, value] of arr.entries()) {
      if (i === arr.length - 1) {
        dbArray += "'" + value + "')";
      } else {
        dbArray += "'" + value + "',";
      }
    }
    return dbArray;
  }

  toLocaleDateTime(datetime: number) {
    const tzoffset = new Date(datetime).getTimezoneOffset() * 60000; //offset in milliseconds
    return new Date(datetime - tzoffset).toISOString().slice(0, -1);
  }

  async getTop(uuids: string[], metric: string, interval: TopInterval) {
    return await this.topRepository.find({ where: { item_id: In(uuids), metric: metric, interval: interval }, relations: { _item: true } });
  }

  async getExports(user_id?: number) {
    return await this.exporterRepository.find({ order: { last_run: 'DESC' }, where: { user_id: user_id ? user_id : undefined }, relations: { _item_group: true } });
  }

  async getExport(export_id: string, detailed: boolean = false) {
    return await this.exporterRepository.findOne({
      where: {
        export_id: export_id
      }, relations: {
        _item_group: detailed
          ? {
            items: {
              _item: true
            },
            tags: {
              _tag: true
            },
            parents: {
              _item: true
            },
            regex_parents: true,
            parent_tags: {
              _tag: true
            }
          } : true
      }
    });
  }

  async deleteExport(export_id: string): Promise<boolean> {
    const exporter = await this.exporterRepository.findOneBy({ export_id: export_id });
    const deleted = await this.exporterRepository.delete(export_id);
    if (exporter && exporter.item_group_id) {
      await this.itemGroupRepository.delete({ item_group_id: exporter.item_group_id })
    }
    return deleted.affected === 1 ? true : false;
  }

  async saveExport(exporter: SaveExport, export_id?: string, user_id?: number) {
    let exp: Export = undefined;

    if (exporter.data === undefined) {
      exporter.data = {};
    }

    try {
      let oldItemGroupId: string = undefined;
      if (export_id) {
        const beforeUpdate = await this.exporterRepository.findOneBy({ export_id: export_id });
        if (beforeUpdate && beforeUpdate.item_group_id) {
          oldItemGroupId = beforeUpdate.item_group_id;
        }
      }

      // save item group
      const itemGroupId = !exporter.custom_group_id ? await ItemGroupWrapper.saveItemGroup(exporter, oldItemGroupId) : null;

      if ([ClassKey.SAN, ClassKey.STORAGE].includes(exporter.class as ClassKey)) {
        exporter.hw_type = null;
      } else if (exporter.custom_group_id) {
        exporter.hw_type = null;
        exporter.subsystem = null;
      }

      // save export
      exp = await this.exporterRepository.save({
        ...exporter,
        export_id: export_id ? export_id : undefined,
        item_group_id: itemGroupId,
        user_id: user_id ? user_id : null,
      });
    } catch (e) {
      console.error(e);
      throw new XormonException("Error while saving", HttpStatus.INTERNAL_SERVER_ERROR);
    }
    return exp;
  }

  async saveUsedTime(export_id: string): Promise<void> {
    this.exporterRepository.save({
      export_id: export_id,
      last_run: new Date().toISOString(),
    });
  }

  async checkExportOwner(export_id: string, user_id: number) {
    return await this.exporterRepository.findOne({
      where: {
        export_id: export_id,
        user_id: user_id
      }
    }) !== null;
  }

  async getExportHostcfgs(classType?: string, hw_type?: string) {
    return await this.hostCfgRepository.find({
      where: {
        hw_type_entity: {
          class: classType,
        },
        hw_type: hw_type
      },
      relations: {
        hw_type_entity: true
      }
    });
  }

  getHostcfgsExport(hostcfgs: HostCfg[], type: ExportFormat, addStorageType?: ClassKey): string {

    for (let hostcfg of hostcfgs) {
      if (hostcfg.hw_type_entity.class in vendorMap) {
        const _class = hostcfg.hw_type_entity.class;
        const vendor = hostcfg.data.device.split("__");
        let vendorLabel = "";
        if (vendor.length === 2) {
          vendorLabel = `${vendorMap[_class][vendor[0]].label ? vendorMap[_class][vendor[0]].label + " " : ""}` + vendorMap[_class][vendor[0]].devices[vendor[1]].label;
        }
        hostcfg.data.realVendor = vendorLabel;
      } else {
        hostcfg.data.realVendor = hostcfg.hw_type_entity.label;
      }
    }

    if (type === "csv") {
      let hostcfgsCsv = `device;type;hosts;description\n`;
      for (let hostcfg of hostcfgs) {
        hostcfg = this.extractHostnames(hostcfg);
        hostcfgsCsv += `${hostcfg.label};${hostcfg.data.realVendor};${hostcfg.data.hosts_string};${hostcfg.data.description ? hostcfg.data.description : ""}\n`;
      }
      return hostcfgsCsv;
    } else if (type === "json") {
      return JSON.stringify(hostcfgs.map(hostcfg => {
        hostcfg = this.extractHostnames(hostcfg);
        let exportJson = {
          device: hostcfg.label,
          type: hostcfg.data.realVendor,
          hosts: hostcfg.data.hosts_string,
          description: hostcfg.data.description,
        };
        return exportJson;
      }));
    }

    return "Unsupported format";
  }

  private extractHostnames(hostcfg: HostCfg): HostCfg {
    let hosts_string = "";

    for (const key in hostcfg.data) {
      if (key in hostnameKeys) {
        if (Array.isArray(hostnameKeys[key])) {

          const nestedKey = hostnameKeys[key][0];
          for (const obj of hostcfg.data[key]) {
            hosts_string += obj[nestedKey] + ",";
          }
        } else {
          hosts_string += hostcfg.data[key] + ",";
        }
      }
    }
    hosts_string = hosts_string.slice(0, -1);
    hostcfg.data.hosts_string = hosts_string;
    return hostcfg;
  }
}
