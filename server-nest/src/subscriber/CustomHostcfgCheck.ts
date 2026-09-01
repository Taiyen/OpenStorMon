import { UpdateEvent } from "typeorm";
import { HostCfg } from '@xormon/entity/hostcfg.entity';
import { Microservice } from '@xormon/service/microservices/Microservice';
import { Crypto } from '@xormon/service/configuration/Crypto';
import { Item } from '@xormon/service/configuration/Item';

export class CustomHostcfgCheck {
  static async vdc(event: UpdateEvent<HostCfg>): Promise<void> {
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

    let vdcMapping: { [vdcId: string]: boolean } = {}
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

    let ipMapping: { [nodeIp: string]: string } = {};
    let mapping: { [vdcId: string]: Array<string> } = {};
    for (const vdcAlias in oldDecoded) {
      const vdcMs = oldDecoded[vdcAlias];
      const beforeVdc = beforeArray.find(vdc => vdc.alias === vdcAlias);
      if (beforeVdc) {
        for (const nodeIndex of [1, 2]) {
          if (beforeVdc[`node${nodeIndex}`] && vdcMs[`node${nodeIndex}`]) {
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

    let ipToRemove: string[] = [];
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
    vdcToDelete = vdcToDelete.filter(function (item, pos) {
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

  static async hcp(event: UpdateEvent<HostCfg>): Promise<void> {
    let microservice = new Microservice();
    await microservice.init('hcp');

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
      console.error("[HCP] [getId] Error: " + error);
    }

    const oldDecoded = JSON.parse(oldReceived.toString());

    let newMessage = {
      task: 'getId',
      data: JSON.parse(JSON.stringify(event.entity.data)),
    };
    newMessage.data['hostalias'] = event.databaseEntity.label;
    newMessage.data['hostcfg_id'] = event.entity.hostcfg_id;

    if (newMessage.data.tenants && Array.isArray(newMessage.data.tenants)) {
      for (const tenant of newMessage.data.tenants) {
        if (tenant.password) {
          tenant.password = await Crypto.decrypt(tenant.password);
        }
      }
    }

    // decrypt apiPassword from db
    if (newMessage.data.apiPassword) {
      newMessage.data.apiPassword = await Crypto.decrypt(newMessage.data.apiPassword);
    }

    let newReceived;
    try {
      newReceived = await microservice.sendData(JSON.stringify(newMessage));
    } catch (error) {
      console.error("[HCP] [getId] Error: " + error);
      return;
    }

    const newDecoded = JSON.parse(newReceived.toString());

    const removedAliases = Object.keys(oldDecoded).filter(alias => !(alias in newDecoded));
    const idsToDelete = removedAliases.map(alias => oldDecoded[alias]);

    console.log("[HCP] Removed Aliases:", removedAliases);
    console.log("[HCP] IDs to Delete:", idsToDelete);

    for (const tenantId of idsToDelete) {
      if (!tenantId) {
        continue;
      }
      try {
        Item.removeDeviceInfo(tenantId);
        console.log(`[HCP] Successfully deleted tenant ID: ${tenantId}`);
      } catch (error) {
        console.error(`[HCP] [removeDeviceInfo] Error: ${error}`);
      }
    }
  }
}