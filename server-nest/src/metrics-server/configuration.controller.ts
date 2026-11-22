import { Body, Controller, Delete, Get, HttpException, HttpStatus, Logger, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiHeader, ApiTags } from '@nestjs/swagger';
import rawbody from 'raw-body';
import { Architecture, ArchItemInterface, DeleteArchitecture } from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { HostcfgRelation } from '@entity/hostcfgRelation.entity';
import { ItemRelation, RelationOrigin } from '@entity/itemRelation.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { AgentMapping } from '@entity/agentMapping.entity';
import { StorageMapping } from '@entity/storageMapping.entity';
import { ConfigurationService, ItemPropertyObject } from './configuration.service';
import { AppService } from './app.service';
import { ItemProperty } from '@entity/itemProperty.entity';
import { TargetHostCfgDTO } from '@dto/hostCfgResponse.dto';
import { XormonException } from '@xormon/exception/xormon.exception';
import { MetricsTableService } from '@xormon/service/metrics/metricsTable.service';
import { Request } from 'express';
import { App } from '@xormon/service/configuration/App';
import { CustomTable } from '@entity/customTable.entity';
import { AgentMappingCandidate } from '@entity/agentMappingCandidate.entity';

@ApiTags('Configuration')
@ApiBearerAuth()
@Controller('api/configuration')
export class ConfigurationController {
  private logger = new Logger(AppService.name);
  constructor(
    private readonly configurationService: ConfigurationService,
    private readonly metricsTableService: MetricsTableService
  ) { }

  // /** stores configuration data from JSON format */
  // @ApiBody({
  //   schema: {
  //     type: 'object',
  //     example: {
  //       'f6969d67-453d-4337-970c-ccc72f5d8c43': {
  //         name: 'testItem',
  //         num_cpu: 6,
  //         ip: '10.0.0.2',
  //       },
  //     },
  //   },
  // })
  // @Post('v1/properties')
  // async saveConfigrationJSON(@Body() data): Promise<BasicResponseDTO> {

  //   let items = [];
  //   for (let uuid in data) {
  //     for (let item in data[uuid]) {
  //       let itemProperty: ItemProperties = {
  //         item_id: uuid,
  //         property_name: item,
  //         property_value: data[uuid][item],
  //       };
  //       items.push(itemProperty);
  //     }
  //   }

  //   this.logger.log("Saving " + items.length + " configuration json entries");

  //   let inserted = 0;
  //   try {
  //     inserted = await this.configurationService.saveItemProperties(items);
  //   } catch (error) {
  //     const itemIds = items
  //       .map((item) => item.item_id)
  //       .filter(function (elem, index, self) {
  //         return index === self.indexOf(elem);
  //       });
  //     const existedItemIds = await this.configurationService.getItemIds();
  //     const missing = itemIds.filter(item => existedItemIds.indexOf(item) < 0);
  //     if (missing.length >= 1) {
  //       console.error('Missing item_id in object_items [IDs: ' + missing.toString() + ']: ' + error);
  //     } else {
  //       console.error('Configuration store error [IDs: ' + missing.toString() + ']: ' + error);
  //     }
  //     throw new HttpException(
  //       {
  //         statusCode: HttpStatus.BAD_REQUEST,
  //         message: 'bad data',
  //         error: 'bad data',
  //       },
  //       HttpStatus.BAD_REQUEST
  //     );
  //   }

  //   return {
  //     statusCode: HttpStatus.CREATED,
  //     message: 'saved ' + inserted + ' rows',
  //   };
  // }

/** stores configuration data from JSON format */
@ApiBody({
  schema: {
    type: 'object',
    example: {
      'f6969d67-453d-4337-970c-ccc72f5d8c43': {
        name: 'testItem',
        num_cpu: 6,
        ip: '10.0.0.2',
      },
    },
  },
})
@Post('v1/custom_tables')
async saveCustomTable(@Body() data): Promise<BasicResponseDTO> {
  let items = [];

  for (let uuid in data) {
    for (let item in data[uuid]) {
      let itemProperty: CustomTable = {
        item_id: uuid,
        table_name: item,
        table_contents: data[uuid][item],
      };
      items.push(itemProperty);
    }
  }

  let inserted = 0;
  try {
    inserted = await this.configurationService.saveCustomTables(items);
  } catch (error) {
    const itemIds = items
      .map((item) => item.item_id)
      .filter(function (elem, index, self) {
        return index === self.indexOf(elem);
      });
    const existedItemIds = await this.configurationService.getItemIds();
    const missing = itemIds.filter(item => existedItemIds.indexOf(item) < 0);
    if (missing.length >= 1) {
      console.error('Missing item_id in object_items [IDs: ' + missing.toString() + ']: ' + error);
    } else {
      console.error('Configuration store error [IDs: ' + missing.toString() + ']: ' + error);
    }
    throw new XormonException("Error during save, bad data", HttpStatus.BAD_REQUEST);
  }

  return {
    statusCode: HttpStatus.CREATED,
    message: 'saved ' + inserted + ' rows',
  };
}

  /** stores configuration data from JSON format */
  @ApiBody({
    schema: {
      type: 'object',
      example: {
        'f6969d67-453d-4337-970c-ccc72f5d8c43': {
          name: 'testItem',
          num_cpu: 6,
          ip: '10.0.0.2',
        },
      },
    },
  })
  @Post('v1/properties')
  async saveConfigrationJSON(
    @Req() req: Request,
    @Body() data: ItemPropertyObject,
    @Query('hw_type') hwType?: string,
    @Query('subsystem') subsystem?: string
  ): Promise<BasicResponseDTO> {

    const isDebug = await App.isDebug();
    await this.configurationService.checkFreeLicenceForProxyHeader(req);

    const hash = this.configurationService.hashCode(new Date().getTime().toString());

    let items: ItemProperty[] = this.configurationService.transformObjToItemProperties(data);

    this.logger.log(`[${hash}] Incoming ${items.length} configuration json entries`);

    let inserted = 0;
    let errors: string[] = [];

    const chunk = 1000;
    for (let index = 0; index < items.length; index += chunk) {
      const toSaveChunk = items.slice(index, index + chunk);

      try {
        this.logger.log(`[${hash}] Saving ${toSaveChunk.length} configuration json entries`);
        inserted += await this.configurationService.saveItemProperties(toSaveChunk, hwType, subsystem);
        this.logger.log(`[${hash}] Saved ${toSaveChunk.length} configuration json entries`);
      } catch (e: any) {
        if (e?.message?.includes("FK_3278f31c56fea0c4ae769f5167e")) {
          this.logger.error(`[${hash}] Foreign key violation error during saving configuration properties: ${e.detail}`);
          errors.push(`Foreign key violation error during saving configuration properties: ${e.detail}`);
        } else {
          this.logger.error(`[${hash}] Error during saving configuration properties: ${e.message}`);
          errors.push(`Error during saving configuration properties: ${e.message}`);
        }

        if (isDebug) {
          this.logger.error("[saveConfiguration] Input: " + JSON.stringify(toSaveChunk, null, 2));
        }
      }
    }

    if (errors.length >= 1) {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: errors,
          error: 'error occurred while saving configurations data',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    return {
      statusCode: HttpStatus.CREATED,
      message: 'saved ' + inserted + ' rows',
    };
  }

  /** stores configuration data from CSV format */
  @ApiBody({
    schema: {
      type: 'string',
      example:
        'uuid;name;num_cpu;ip;\n\
        f6969d67-453d-4337-970c-ccc72f5d8c43;testItem;6;10.0.0.2;\n\
        4aa4351f-3b05-420f-9060-5814740fe5ac;testItem2;6;10.0.0.3;',
    },
  })
  @ApiHeader({ name: 'Content-Type', description: 'text/plain' })
  @Post('v2/properties')
  async saveConfigrationCSV(@Req() req): Promise<BasicResponseDTO> {
    await this.configurationService.checkFreeLicenceForProxyHeader(req);

    if (req.readable) {
      let items = [];
      const raw = await rawbody(req);
      const csv = raw.toString().trim().split('\n');
      const legend = csv[0].split(';');
      this.logger.log("Saving " + csv.length + " configuration csv lines");


      for (let i = 1; i < csv.length; i++) {
        const line = csv[i].split(';');
        for (let x = 1; x < line.length; x++) {
          if (legend[x].length === 0) {
            continue;
          }
          let itemProperty: ItemProperty = {
            item_id: line[0],
            property_name: legend[x],
            property_value: line[x],
          };
          items.push(itemProperty);
        }
      }

      let inserted = 0;
      try {
        inserted = await this.configurationService.saveItemProperties(items);
      } catch (error) {
        const itemIds = items
          .map((item) => item.item_id)
          .filter(function (elem, index, self) {
            return index === self.indexOf(elem);
          });
        console.error('Configuration store error [IDs: ' + itemIds.toString() + ']: ' + error);
        throw new HttpException(
          {
            statusCode: HttpStatus.BAD_REQUEST,
            message: 'bad data',
            error: 'bad data',
          },
          HttpStatus.BAD_REQUEST
        );
      }

      return {
        statusCode: HttpStatus.CREATED,
        message: 'saved ' + inserted + ' rows',
      };
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'bad request body',
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  /** save architecture */
  @Post('v1/architecture')
  async saveArchitecture(@Req() req: Request, @Body() architecture: Architecture[], @Query('agent') agent: number = 0): Promise<BasicResponseDTO> {
    await this.configurationService.checkFreeLicenceForProxyHeader(req);

    if (architecture && architecture.length >= 1) {
      this.logger.log("Saving " + architecture.length + " architecture entries");
      const now = new Date();
      let objectItems: ObjectItem[] = [];
      let itemRelations: Array<ItemRelation & {skipDelete?: boolean}> = [];
      let agentMapping: AgentMapping[] = [];
      let hostcfgRelations: HostcfgRelation[] = [];
      let storageMapping: StorageMapping[] = [];
      let itemInterfaces: ArchItemInterface[] = [];
      let mappingCandidates: AgentMappingCandidate[] = [];

      for (const arch of architecture) {

        if (arch.item_id === "") {
          continue;
        }

        objectItems.push({
          item_id: arch.item_id,
          label: arch.label,
          object_id: arch.hw_type.toLowerCase(),
          hw_type: arch.hw_type.toLowerCase(),
          subsystem: arch.subsystem.toLowerCase(),
          updatedAt: now,
          deletedAt: null
        });
        if (arch.parents && arch.parents.length >= 1) {
          for (const parent of arch.parents) {
            itemRelations.push({
              parent: parent,
              child: arch.item_id,
              origin: RelationOrigin.child,
              updatedAt: now,
              skipDelete: ['node_vm', 'host_vm', 'server_vm', 'esxi_vm'].includes(arch.subsystem)
            });
          }
        }
        if (arch.children && arch.children.length >= 1) {
          for (const child of arch.children) {
            itemRelations.push({
              parent: arch.item_id,
              child: child,
              origin: RelationOrigin.parent,
              updatedAt: now,
            });
          }
        }
        if (arch.agent_mapping) {
          agentMapping.push({
            agent_id: arch.item_id,
            item_id: arch.agent_mapping,
            type: arch.hw_type.toLowerCase() === "windows" ? "windows" : arch.agent_type || 'linux',
            updatedAt: now,
          });
        }
        if (arch.hostcfg_id) {
          hostcfgRelations.push({
            hostcfg_id: arch.hostcfg_id,
            item_id: arch.item_id,
            updatedAt: now,
          });
        }
        if (arch.wwn !== undefined) {
          storageMapping.push({
            item_id: arch.item_id,
            wwn: arch.wwn,
          });
        }
        if (arch.wwns !== undefined) {
          for (const wwn of arch.wwns) {
            storageMapping.push({
              item_id: arch.item_id,
              wwn: wwn,
            });
          }
        }
        if (arch.target_wwn !== undefined) {
          storageMapping.push({
            item_id: arch.item_id,
            wwn: arch.target_wwn,
            target: true
          });
        }
        if (arch.target_wwns !== undefined) {
          for (const wwn of arch.target_wwns) {
            storageMapping.push({
              item_id: arch.item_id,
              wwn: wwn,
              target: true
            });
          }
        }
        if (arch.interfaces) {
          itemInterfaces.push(
            ...arch.interfaces.map(intf => ({ item_id: arch.item_id, ...intf }))
          );
        }
        if (arch.mapping_value) {
          mappingCandidates.push({
            item_id: arch.item_id,
            value: arch.mapping_value,
            updatedAt: now
          });
        }
      }

      const isDebug = await App.isDebug();

      // Object items
      let inserted: number = 0;
      let errors: string[] = [];
      // if (agent == 1) {
      //   await this.configurationService.saveArchitectureAgent(objectItems)
      //     .then(output => inserted = output)
      //     .catch(e => {
      //       this.logger.error("[saveArchitectureAgent] Error: " + e);
      //       if (isDebug) {
      //         this.logger.error("[saveArchitectureAgent] Input: " + JSON.stringify(objectItems, null, 2));
      //       }
      //       errors.push("saveArchitectureAgent error");
      //     });
      // }

      await this.configurationService.saveArchitecture(objectItems)
        .then(output => inserted = output)
        .catch(e => {
          this.logger.error("[saveArchitecture] Error: " + e);
          if (e.message.includes("PK_4433d14fb839775f030587b5279")) {
            // item_id duplicates
            const itemIds = objectItems.map(objectItem => objectItem.item_id);
            const duplicates = itemIds.filter((item, index) => itemIds.indexOf(item) !== index);
            let error = "Duplicates in architecture: " + duplicates.toString();
            this.logger.error(error);
            errors.push(`[Architecture] ${error}`);
          } else {
            errors.push(`[Architecture] ${e.message}`);
          }
          if (isDebug) {
            this.logger.error("[saveArchitecture] Input: " + JSON.stringify(objectItems, null, 2));
          }
        });

      // Item relations
      await this.configurationService.saveItemRelations(itemRelations)
        .catch(e => {
          this.logger.error("[saveItemRelations] Error: " + e);
          if (e.message.includes("FK_e469d55961845e794cc353079d8") || e.message.includes("FK_142c8dd549586c659ab97ab8c07")) {
            this.logger.error(e.detail); // parent or children relations
            errors.push(`[ItemRelations] ${e.detail}`);
          } else {
            errors.push(`[ItemRelations] ${e.message}`);
          }
          if (isDebug) {
            this.logger.error("[saveItemRelations] Input: " + JSON.stringify(itemRelations, null, 2));
          }
        });

      // Agent mapping - non blocking
      this.configurationService.saveAgentMapping(agentMapping)
        .catch(e => {
          this.logger.error("[saveAgentMapping] Error: " + e);
          errors.push(`[AgentMapping] ${e.message}`);
          this.logger.error(`[AgentMapping] ${e.detail}`);
          if (isDebug) {
            this.logger.error("[saveAgentMapping] Input: " + JSON.stringify(agentMapping, null, 2));
          }
        });

      // Agent mapping candidates - non blocking
      this.configurationService.saveAgentMappingCandidates(mappingCandidates)
        .catch(e => {
          this.logger.error("[saveAgentMappingCandidates] Error: " + e);
          errors.push(`[AgentMappingCandidates] ${e.message}`);
          this.logger.error(`[AgentMappingCandidates] ${e.detail}`);
          if (isDebug) {
            this.logger.error("[saveAgentMappingCandidates] Input: " + JSON.stringify(mappingCandidates, null, 2));
          }
        });

      // Hostcfg relations - non blocking
      this.configurationService.saveHostcfgRelations(hostcfgRelations)
        .catch(e => {
          this.logger.error("[saveHostcfgRelations] Error: " + e);
          errors.push(`[HostcfgRelation] ${e.message}`);
          this.logger.error(`[saveHostcfgRelations] ${e.detail}`);
          if (isDebug) {
            this.logger.error("[saveHostcfgRelations] Input: " + JSON.stringify(hostcfgRelations, null, 2));
          }
        });

      // Storage mapping - non blocking
      this.configurationService.saveStorageMapping(storageMapping)
        .catch(e => {
          this.logger.error("[saveStorageMapping] Error: " + e);
          errors.push(`[StorageMapping] ${e.message}`);
          this.logger.error(`[StorageMapping] ${e.detail}`);
          if (isDebug) {
            this.logger.error("[saveStorageMapping] Input: " + JSON.stringify(storageMapping, null, 2));
          }
        });

      // Item interfaces - non blocking
      if (itemInterfaces.length >= 1) {
        this.configurationService.saveItemInterfaces(itemInterfaces)
          .catch(e => {
            this.logger.error("[saveItemInterfaces] Error: " + e);
            errors.push(`[ItemInterfaces] ${e.message}`);
            this.logger.error(`[saveItemInterfaces] ${e.detail}`);
            if (isDebug) {
              this.logger.error("[saveItemInterfaces] Input: " + JSON.stringify(itemInterfaces, null, 2));
            }
          });
      }

      if (errors.length >= 1) {
        throw new HttpException(
          {
            statusCode: HttpStatus.BAD_REQUEST,
            message: errors,
            error: 'error occurred while saving architecture data',
          },
          HttpStatus.BAD_REQUEST
        );
      }


      // let insterted_arch = 0;
      // let duplicates;
      // let inserted_rel;
      // try {
      //   if (agent == 1) {
      //     insterted_arch = await this.configurationService.saveArchitectureAgent(objectItems);
      //   } else {
      //     insterted_arch = await this.configurationService.saveArchitecture(objectItems);
      //   }

      //   // get objectItem ids and add them to a array itemIds
      //   let itemIds = objectItems.map(function(item){ return item.item_id });

      //   //find out if there is any duplicate item_id in the objectItems array
      //   duplicates = itemIds.filter((n, i) => itemIds.indexOf(n) !== i);

      //   if (duplicates.length > 0){
      //     console.error("Architecture duplicate ids " + duplicates.toString());
      //   }

      //   inserted_rel = await this.configurationService.saveItemRelations(itemRelations);
      //   this.configurationService.saveAgentMapping(agentMapping);
      //   this.configurationService.saveHostcfgRelations(hostcfgRelations);
      //   this.configurationService.saveStorageMapping(storageMapping);

      // } catch (e) {
      //   if (duplicates.length > 0){
      //     console.error("Architecture error - Duplicates in architecture (" + duplicates.length + ") or item relations ("+inserted_rel+")");
      //   } else if (inserted_rel === undefined || inserted_rel === null){
      //     console.error("Architecture error - Item relations not saved");
      //   } else {
      //     console.error("Architecture error - other")
      //   }
      //   throw new XormonException("Architecture error", HttpStatus.BAD_REQUEST)
      // }

      return {
        statusCode: HttpStatus.OK,
        message: 'inserted ' + inserted + ' items',
      };
    } else {
      throw new XormonException("No architecture data", HttpStatus.BAD_REQUEST)
    }
  }

  /* Target destination HostCfg */
  @Post('v1/hostcfg')
  async saveHostCfg(@Body() hostcfg: TargetHostCfgDTO, @Req() request: Request): Promise<any> {

    await this.configurationService.checkFreeLicenceForProxyHeader(request);

    if (request?.ip) {
      try {
        const ipv4 = request.ip.split("f:").at(-1);
        this.configurationService.saveProxySync({
          ip_host: ipv4,
          alerted: false,
          updated_at: new Date(),
          version: hostcfg?.data?.version_proxy ? hostcfg.data.version_proxy : undefined,
        });
      }
      catch (e) {
        console.error(e);
      }
    }

    const address = request.ip ? request.ip.split("f:").at(-1) : "unknown";
    const data: Record<string, string | Array<string>> = {
      sourceAddress: address,
      ...hostcfg.data
    };

    if (hostcfg.data.node1Host) {
      data.node1Host = hostcfg.data.node1Host;
    }
    if (hostcfg.data.node2Host) {
      data.node2Host = hostcfg.data.node2Host
    }
    if (hostcfg.data.host) {
      data.host = hostcfg.data.host;
    }
    if (hostcfg.data.hosts && hostcfg.data.hosts.length > 0) {
      data.hosts = hostcfg.data.hosts;
    }
    if (hostcfg.data?.sshHost) {
      data.sshHost = hostcfg.data.sshHost;
    }
    let ignoreHealthStatus = false;
    if (hostcfg.data?.ignore_health_status) {
      ignoreHealthStatus = hostcfg.data.ignore_health_status === 'true' || (hostcfg.data.ignore_health_status as any) === true;
      delete hostcfg.data.ignore_health_status;
    }

    // check free version hostcfg limit
    //const isFree = !(await License.checkTechnology(hostcfg.hw_type));
    //if (isFree) {
    //  throw new XormonException("This functionality is not available in the free version", HttpStatus.PAYMENT_REQUIRED);
    //}

    const saved = await this.configurationService.saveHostCfg({
      hostcfg_id: hostcfg.hostcfg_id,
      label: hostcfg.label,
      target: true,
      hw_type: hostcfg.hw_type,
      data: data,
      vendor_key: data.vendor_key as string ?? undefined,
      model_key: data.model_key as string ?? undefined,
      ignore_health_status: ignoreHealthStatus
    });

    if (saved.hostcfg_id) {

      // db table check & gen
      this.metricsTableService.generate();

      return {
        statusCode: HttpStatus.CREATED,
        message: 'successfully saved',
        data: saved,
      };
    } else {
      throw new XormonException("An error occurred while saving hostcfg", HttpStatus.BAD_REQUEST);
    }
  }

  /**
   * Delete architecture relations by hostcfg_id
   * WIP
   */
  @Delete('v1/architecture')
  async deleteArchitecture(@Body() architecture: DeleteArchitecture): Promise<BasicResponseDTO> {
    if (architecture.hostcfg_id) {
      let affected = this.configurationService.deleteArchitecture(architecture.hostcfg_id);
      return {
        statusCode: HttpStatus.OK,
        message: 'architecture deleted successfully',
      };
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'missing hostcfg_id in request body',
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  @Get('v1/uuid/check/:item_id')
  async checkArchitectureUUID(@Param('item_id') item_id: string): Promise<BasicResponseDTO> {
    if (item_id) {
      const real_id = await this.configurationService.checkArchitectureLcUcItemId(item_id, "linux", "server");
      return {
        statusCode: HttpStatus.OK,
        message: 'check architecture uuid',
        data: real_id,
      };
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'missing uuid in request query',
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }


}
