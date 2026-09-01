import { ConsoleLogger } from '@nestjs/common';
import { BaseDataElement } from '@xormon/common/elements/reportItem.elements';
import { getDataSource } from '@xormon/config/dataSource';
import { HealthStatus } from '@xormon/entity/healthStatus.entity';
import { Heatmap } from '@xormon/entity/heatmap.entity';
import { HostCfg } from '@xormon/entity/hostcfg.entity';
import { HostcfgRelation } from '@xormon/entity/hostcfgRelation.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { ReportItem } from '@xormon/entity/reportItem.entity';
import { StorageGroupDevice } from '@xormon/entity/storageGroupDevice.entity';
import { Top } from '@xormon/entity/top.entity';
import { Crypto } from '@xormon/service/configuration/Crypto';
import { Item } from '@xormon/service/configuration/Item';
import { Microservice } from '@xormon/service/microservices/Microservice';
import { EntitySubscriberInterface, EventSubscriber, In, InsertEvent, RemoveEvent, UpdateEvent } from 'typeorm';
import { CustomHostcfgCheck } from './CustomHostcfgCheck';
import { PasswordUtil } from "../common/util/PasswordUtil";

@EventSubscriber()
export class HostCfgSubscriber implements EntitySubscriberInterface<HostCfg> {

  /**
   * Indicates that this subscriber only listen to Post events.
   */
  listenTo() {
    return HostCfg;
  }

  /**
   * Called after entity is loaded.
   */
  async afterLoad(entity: any) {
    for (const key of Object.keys(entity.data).filter(item => PasswordUtil.KEYS_TO_HIDE.includes(item) ||
      (entity.data[item] && typeof entity.data[item] === 'object' && Object.keys(entity.data[item]).length >= 1))) {
      if (typeof entity.data[key] === 'object' && entity.data[key] !== null) {
        entity.data[key] = await this.findInObject(entity.data[key], false);
      } else {
        entity.data[key] = await Crypto.decrypt(entity.data[key]);
      }
    }
  }

  /**
   * Called before post insertion.
   */
  async beforeInsert(event: InsertEvent<HostCfg>) {
    for (const key of Object.keys(event.entity.data).filter(item => PasswordUtil.KEYS_TO_HIDE.includes(item) ||
      (event.entity.data[item] && typeof event.entity.data[item] === 'object' && Object.keys(event.entity.data[item]).length >= 1))) {
      if (typeof event.entity.data[key] === 'object' && event.entity.data[key] !== null) {
        event.entity.data[key] = await this.findInObject(event.entity.data[key], true);
      } else if (PasswordUtil.KEYS_TO_HIDE.includes(key)) {
        event.entity.data[key] = await Crypto.encrypt(event.entity.data[key]);
      }
    }
  }

  async findInObject(obj: {}, encrypt: boolean = true, old?: {}): Promise<{}> {
    if (Object.keys(obj).length >= 1) {
      for (const key in obj) {
        if (typeof obj[key] === 'object' && obj[key] !== null) {
          obj[key] = await this.findInObject(obj[key], encrypt, old && old[key] ? old[key] : {});
        } else if (PasswordUtil.KEYS_TO_HIDE.includes(key)) {
          if (encrypt) {
            if (obj[key] === null && old && old[key] !== undefined) {
              obj[key] = await Crypto.encrypt(old[key]);
            } else {
              obj[key] = await Crypto.encrypt(obj[key]);
            }
          } else {
            obj[key] = await Crypto.decrypt(obj[key]);
          }
        }
      }
    }
    return obj;
  }

  /**
   * Called before entity update.
   */
  async beforeUpdate(event: UpdateEvent<HostCfg>) {
    if (event.entity.data !== undefined) {
      for (const key of Object.keys(event.entity.data).filter(item => PasswordUtil.KEYS_TO_HIDE.includes(item) ||
        (event.entity.data[item] && typeof event.entity.data[item] === 'object' && Object.keys(event.entity.data[item]).length >= 1))) {
        if (typeof event.entity.data[key] === 'object' && event.entity.data[key] !== null) {
          event.entity.data[key] = await this.findInObject(event.entity.data[key], true, event.databaseEntity.data[key] ? event.databaseEntity.data[key] : {});
        } else if (PasswordUtil.KEYS_TO_HIDE.includes(key)) {
          if (event.entity.data[key] === null && event.databaseEntity.data[key] !== undefined) {
            event.entity.data[key] = await Crypto.encrypt(event.databaseEntity.data[key]);
          } else {
            event.entity.data[key] = await Crypto.encrypt(event.entity.data[key]);
          }
        }
      }

      if (event.entity.hw_type === 'ecs') {
        // vdc check for remove and duplicates
        await this.vdcHostcfgChecks(event);
      }
    }
  }

  async vdcHostcfgChecks(event: UpdateEvent<HostCfg>): Promise<void> {
    let microservice = new Microservice();
      await microservice.init('ecs');

      if (!microservice.isActive()) {
        return;
      }

      let oldMessage = {
        task: 'getId',
        data: event.databaseEntity['data'],
      };
      oldMessage.data['hostalias'] = event.databaseEntity.label;
      oldMessage.data['hostcfg_id'] = event.entity.hostcfg_id;

      let oldReceived;
      try {
        oldReceived = await microservice.sendData(JSON.stringify(oldMessage));
      } catch (error) {
        console.error("[ECS] [getId] Error: " + error);
      }

      const oldDecoded = JSON.parse(oldReceived.toString());

      // Second getId task for new data
      let newMessage = {
        task: 'getId',
        data: JSON.parse(JSON.stringify(event.entity.data)),
      };
      newMessage.data['hostalias'] = event.databaseEntity.label;
      newMessage.data['hostcfg_id'] = event.entity.hostcfg_id;

      if (newMessage.data.vdc && Array.isArray(newMessage.data.vdc)) {
        for (const vdc of newMessage.data.vdc) {
          if (vdc.password) {
            vdc.password = await Crypto.decrypt(vdc.password);
          }
        }
      }

      let newReceived;
      try {
        newReceived = await microservice.sendData(JSON.stringify(newMessage));
      } catch (error) {
        console.error("[ECS] [getId] Error: " + error);
        return;
      }

      const newDecoded = JSON.parse(newReceived.toString());

      let vdcMapping:{[vdcId: string]: boolean} = {}
      for (const vdc in newDecoded) {
        if (vdcMapping[newDecoded[vdc].node1] || vdcMapping[newDecoded[vdc].node2]) {
          throw new Error("Same VDC id used for different configured VDCs");
        } else if (newDecoded[vdc].node2 && newDecoded[vdc].node1 !== newDecoded[vdc].node2) {
          throw new Error("Nodes VDC id not matching");
        } else {
            vdcMapping[newDecoded[vdc].node1] = true;
        }
      }

      // check removed vdc
      let beforeArray = event.databaseEntity.data['vdc'];
      let afterArray = event.entity.data['vdc'];

      let ipMapping:{[nodeIp: string]: string} = {};
      let mapping:{[vdcId: string]: Array<string>} = {};
      for (const vdcAlias in oldDecoded) {
        const vdcMs = oldDecoded[vdcAlias];
        const beforeVdc = beforeArray.find(vdc => vdc.alias === vdcAlias);
        if (beforeVdc) {
          for (const nodeIndex of [1,2]) {
            if (beforeVdc[`node${nodeIndex}`] && vdcMs[`node${nodeIndex}`] ) {
              const vdcId = vdcMs[`node${nodeIndex}`];
              if (!mapping[vdcId]) {
                mapping[vdcId] = [];
              }
              ipMapping[beforeVdc[`node${nodeIndex}`]] = vdcId;
              mapping[vdcId].push(beforeVdc[`node${nodeIndex}`]);
            }
          }
        }
      }
      // console.log(mapping);
      let afterVdc = afterArray.map(vdc => [vdc.node1, vdc.node2].sort());
      let removedVdc = beforeArray.filter(vdc => afterVdc.find(nodes => nodes.includes(vdc.node1)) === undefined && afterVdc.find(nodes => nodes.includes(vdc.node2)) === undefined);
      // console.log("Removed:", removedVdc);

      let ipToRemove:string[] = [];
      for (const removedIndex in removedVdc) {
        const vdc = removedVdc[removedIndex];
        if (vdc.node1) {
          ipToRemove.push(vdc.node1)
        }
        if (vdc.node2) {
          ipToRemove.push(vdc.node2)
        }
      }
      // console.log("IP to remove: ", ipToRemove);
      // console.log("IP Mapping", ipMapping);

      let vdcToDelete = ipToRemove.map(ip => ipMapping[ip]);
      // remove duplicates
      vdcToDelete = vdcToDelete.filter(function(item, pos) {
        return vdcToDelete.indexOf(item) == pos;
      });

      for (const vdc of vdcToDelete) {
        if (!vdc) {
          continue;
        }
        const mappedIps = mapping[vdc];
        const ipCheck = mappedIps.filter(mappedIp => ipToRemove.includes(mappedIp));
        // delete vdc and relations
        if (ipCheck.length === mappedIps.length) {
          try {
            Item.removeDeviceInfo([vdc]);
          } catch (error) {
            console.error(`[ECS] [removeDeviceInfo] Error: ${error}`);
          }
        }
      }
  }

  //async beforeRemove(event: RemoveEvent<HostCfg>) {
  //  let id = event.entityId;
  //  if (id !== undefined){
  //    //let tableRes = await getDataSource().getRepository(HostcfgRelations).find({ select: ["item_id"], where: { hostcfg_id: id }});
  //    //let hostsIds = await this.getArrayFromResponse(tableRes, "item_id");
  //    //let nids     = await getDataSource().getRepository(ItemRelations).find({ select: ["child"], where: { parent: In(hostsIds) }});
  //    //let nidsCh   = await this.getArrayFromResponse(nids, "child");
  //    //let dupes = hostsIds.filter(item => nidsCh.indexOf(item) == 0);
  //    let ids = await getDataSource().getRepository(HostcfgRelation).find({ select: ["item_id"], where: { hostcfg_id: id }});
  //    let hostsIds:string[] = await this.getArrayFromResponse(ids, "item_id");
  //    if (hostsIds.length == 1){
  //      let keepId = hostsIds[0];
  //      let ids = await getDataSource().getRepository(ItemRelation).find({ select: ["child"], where: { parent: keepId}});
  //      hostsIds = await this.getArrayFromResponse(ids, "child");
  //      hostsIds.push(keepId);
  //    }
  //    hostsIds.push(id);
//
  //    //storage group
  //    getDataSource().getRepository(StorageGroupDevice).delete({ item_id : In(hostsIds)});
  //    //hleath Status
  //    getDataSource().getRepository(HealthStatus).delete({ item_id: In(hostsIds)});
  //    //object Items
  //    getDataSource().getRepository(ObjectItem).delete({ item_id: In(hostsIds)});
  //    //top
  //    getDataSource().getRepository(Top).delete({ item_id: In(hostsIds)});
  //    //heatmap
  //    getDataSource().getRepository(Heatmap).delete({ item_id: In(hostsIds)});
//
  //  }
  //}

}
