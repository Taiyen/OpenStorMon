import { Body, Controller, Delete, FileTypeValidator, ForbiddenException, Get, Headers, HttpCode, HttpStatus, Param, ParseFilePipe, Post, Put, Query, Req, Response, SetMetadata, UploadedFile, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileFieldsInterceptor, FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiHeader, ApiTags } from '@nestjs/swagger';
import { Architecture, ClassesResponseDTO, CustomTableDefinition, CustomTableResponseDTO, CustomTablesConfigurationRequest, HwTypesResponseDTO, ItemGroupConfigurationRequest, Property, PropsResponseDTO } from '@dto/architecture.dto';
import { ArrayResponseDTO, BasicResponseDTO } from '@dto/basicResponse.dto';
import { FindProperties, ItemProperties, ItemPropertiesDTO } from '@dto/configuration.dto';
import { ConfigurationChangeFilterDTO, ConfigurationChangeFiltersPreviewDTO, ConfigurationChangesDTO, SaveConfigurationChangeFilterRule } from '@dto/configurationChanges.dto';
import { ClassKey } from '@const/class.constants';
import { JOB_STATUS } from '@const/microserviceJob.constants';
import { BOX_TYPE } from '@const/pageResponse.constants';
import { TaskTypes } from '@const/taskQueue.constants';
import { Fabric, FabricResponseDTO, FabricsResponseDTO, SaveFabric } from '@dto/fabric.dto';
import { HostCfgDTO, HostCfgResponseDTO, HostCfgsResponseDTO } from '@dto/hostCfgResponse.dto';
import { PROTO } from '@dto/hostcfgs/hostcfgData.types';
import { LicenseResponseDTO } from '@dto/license.dto';
import { CreateMailGroupDTO, MailGroup, MailGroupResponseDTO, MailGroupsResponseDTO } from '@dto/mailGroup.dto';
import { MenuGroupDTO, MenuGroupResponseDTO, MenuGroupSubsystems } from '@dto/menuGroup.dto';
import { MicroserviceDataDTO } from '@dto/microserviceData.dto';
import { MicroserviceJobDTO, MicroserviceJobsResponseDTO } from '@dto/microserviceJob.dto';
import { MicroserviceVariableDTO, MicroserviceVariablesDTO, MicroserviceVariablesResponse } from '@dto/microserviceVariables.dto';
import { AgentStatusDTO } from '@dto/osAgent.dto';
import { PageResponseDTO, TextBox } from '@dto/pageResponse.dto';
import { ProxySyncResponse } from '@dto/proxy.dto';
import { MailTestDTO, SanPortAlertMode, SETTINGS_LABELS, SettingsItem, SettingsResponseDTO, WelcomeMessagePosition } from '@dto/settings.dto';
import { SaveTargetDestination, TargetDestinationResponseDTO, TargetDestinationsResponseDTO } from '@dto/targetDestination.dto';
import { TokenRequestDTO, TokenRequestWithURLDTO } from '@dto/tokenRequest.dto';
import { UpgradeHistoryResponseDTO } from '@dto/upgrade.dto';
import { TokenResponseDTO } from '@dto/tokenResponse.dto';
import { ILicenseData, License } from '@xormon/config/License';
import { HttpResponse } from '@xormon/dto/HttpResponse';
import { AgentMapping } from '@entity/agentMapping.entity';
import { AuditEvent, auditEventId } from '@entity/auditEvent.entity';
import { HostcfgRelation } from '@entity/hostcfgRelation.entity';
import { ItemProperty } from '@entity/itemProperty.entity';
import { ItemRelation, RelationOrigin } from '@entity/itemRelation.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { HealthStatus, Status, StatusType } from '@entity/healthStatus.entity';
import { HealthStatusHistory } from '@entity/healthStatusHistory.entity';
import { StorageMapping } from '@entity/storageMapping.entity';
import { Between, In, IsNull } from 'typeorm';
import { ProcessSnapshot } from '@entity/processSnapshot.entity';
import { ProcessSnapshotsResponseDTO } from '@dto/processSnapshot.dto';
import { deriveSanPortAlertStatus, buildSanPortOsrColorMapping } from '@xormon/service/menu/menu/San';
import { XormonException } from '@xormon/exception/xormon.exception';
import { AdminRolesGuard } from '@xormon/guard/adminRoles.guard';
import { AdminModifyGuard } from '@xormon/guard/adminModify.guard';
import { UserModifyGuard } from '@xormon/guard/userModify.guard';
import { AdminGuard } from '@xormon/guard/admin.guard';
import { AdminGroupsInterceptor } from '@xormon/interceptor/adminGroups.interceptor';
import { MailService } from '@xormon/mail/mail.service';
import { RequestBuilder, RequestMethod } from '@xormon/request/request.builder';
import { Backup, Cloud, Container, Database, Lan, San, Storage, Tape, Virtualization } from '@xormon/service/metrics/Classes';
import { User } from '@xormon/service/users/User';
import { Request } from 'express';
import https from "https";
import { resolve } from 'path';
import rawbody from 'raw-body';
import { v4 as uuidv4 } from 'uuid';
import { ItemGroupWrapper } from '../custom_group/ItemGroupWrapper';
import { Grafana } from '../dashboard/Grafana';
import { LinuxServerPage, getSelfMonitoringAgent } from '../menu/menu/Linux';
import { TimescaledbSelfmonitoringPage } from '../menu/menu/Timescaledb';
import { MetricsWrapper } from '../metrics/MetricsWrapper';
import { App } from './App';
import { Audit } from './Audit';
import { Certificate } from './Certificate';
import { Item } from './Item';
import { PM } from './PM';
import { Settings } from './Settings';
import { prepareLlmApiKeyForSave, prepareLlmWorkspaceIdForSave } from './llmSettings';
import { Upgrade } from './Upgrade';
import { VmWareSDK } from './VmWareSDK';
import { ConfigurationService } from './configuration.service';
import { ConfigurationChangesService } from './configurationChanges.service';
import { FabricService } from './fabric.service';
import { HostCfgService } from './hostCfg.service';
import { MailGroupService } from './mailgroup.service';
import { MenuGroupService } from './menuGroup.service';
import { MicroserviceVariablesService } from './microserviceVariable.service';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { getDataSource } from '@xormon/config/dataSource';
import { MicroservicesService } from "../microservices/microservices.service";
import { CreateCustomLinkColorDTO, CustomLinkColorResponseDTO, CustomLinkColorsResponseDTO, CustomLinkResponseDTO, CustomLinksByItemResponseDTO, CustomLinksFlatResponseDTO, CustomLinksResponseDTO, CreateCustomLinkDTO, UpdateCustomLinkColorDTO, UpdateCustomLinkDTO } from '@dto/customLinks.dto';
import { ObjectItemToArchItem, addRootParent } from '@xormon/service/metrics/Definitions';

@ApiTags('Configuration')
@ApiBearerAuth()
@Controller('api/configuration')
export class ConfigurationController {
  constructor(
    private readonly configurationService: ConfigurationService,
    private readonly mailService: MailService,
    private readonly microserviceVariablesService: MicroserviceVariablesService,
    private readonly hostCfgService: HostCfgService,
    private readonly fabricService: FabricService,
    private readonly mailGroupService: MailGroupService,
    private readonly menugroupService: MenuGroupService,
    private readonly configurationChangesService: ConfigurationChangesService,
  ) { }

  public TMP_PATH = resolve('./files/tmp');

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
  @UseGuards(UserModifyGuard)
  async saveConfigrationJSON(@Body() data): Promise<BasicResponseDTO> {
    let items = [];
    for (let uuid in data) {
      for (let item in data[uuid]) {
        let itemProperty: ItemProperty = {
          item_id: uuid,
          property_name: item,
          property_value: data[uuid][item],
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
  @UseGuards(UserModifyGuard)
  async saveConfigrationCSV(@Req() req): Promise<BasicResponseDTO> {
    if (req.readable) {
      let items = [];
      const raw = await rawbody(req);
      const csv = raw.toString().trim().split('\n');
      const legend = csv[0].split(';');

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
        throw new XormonException("Error during save, bad data", HttpStatus.BAD_REQUEST);
      }

      return {
        statusCode: HttpStatus.CREATED,
        message: 'saved ' + inserted + ' rows',
      };
    } else {
      throw new XormonException("Error during save, bad request body", HttpStatus.BAD_REQUEST);
    }
  }

  /** returns configuration data based on the UUID */
  @Get('v1/properties/:uuid')
  async getConfigurationByUUID(@Param() params, @Response() res: Response) {
    if (params.uuid) {
      let data = await this.configurationService.getItemProperties(params.uuid, null);
      if (data.length === 0) {
        return HttpResponse.prototype.error(res, 'no data found');
      }

      let configuration = new Object();
      for (let i = 0; i < data.length; i++) {
        const item = data[i];
        if (configuration[item.item_id]) {
          configuration[item.item_id][item.property_name] = item.property_value;
        } else {
          configuration[item.item_id] = {
            [item.property_name]: item.property_value,
          };
        }
      }

      return HttpResponse.prototype.json(res, configuration);
    } else {
      throw new XormonException("Bad request", HttpStatus.BAD_REQUEST);
    }
  }

  @Get('v1/process_snapshots')
  async getProcessSnapshots(
    @Query('item_id') itemId: string,
    @Query('start') start: string,
    @Query('end') end: string,
  ): Promise<ProcessSnapshotsResponseDTO> {
    if (!itemId || !start || !end) {
      throw new XormonException('Bad request', HttpStatus.BAD_REQUEST);
    }
    const rows = await getDataSource().getRepository(ProcessSnapshot).find({
      where: {
        item_id: itemId,
        timestamp: Between(new Date(Number(start)), new Date(Number(end))),
      },
      order: { timestamp: 'DESC' },
    });
    return {
      data: rows.map(r => ({
        timestamp: r.timestamp.getTime(),
        reason: r.reason ?? undefined,
        processes: r.processes,
      })),
    };
  }

  @ApiBody({
    schema: {
      type: 'object',
      example: {
        data: {
          'f6969d67-453d-4337-970c-ccc72f5d8c43': {
            name: 'testItem',
            num_cpu: 6,
            ip: '10.0.0.2',
          },
        }
      },
    },
  })
  @Post('v1/properties/find')
  async findProperties(@Body() find: FindProperties): Promise<ItemPropertiesDTO> {
    const properties = await this.configurationService.getItemsProperties(find.uuids, find.properties);

    let itemsProperties: ItemProperties = {};
    for (const property of properties) {
      if (itemsProperties[property.item_id]) {
        itemsProperties[property.item_id][property.property_name] = property.property_value;
      } else {
        itemsProperties[property.item_id] = {
          [property.property_name]: property.property_value
        };
      }
    }

    return {
      data: itemsProperties
    };
  }

  /** returns configuration props based on hw_type & subsystem*/
  @Get('v1/props/:hw_type/:subsystem')
  async getConfigurationProperties(
    @Param('hw_type') hwType: string,
    @Param('subsystem') subsystem: string,
  ): Promise<PropsResponseDTO> {
    let props: Property[] = [];
    const properties = await MetricsWrapper.getConfigurationFindClass(hwType, subsystem);
    for (const propertyKey in properties) {
      props.push({
        property_name: propertyKey,
        label: properties[propertyKey] && properties[propertyKey].label ? properties[propertyKey].label : propertyKey
      });
    }

    return {
      statusCode: HttpStatus.OK,
      data: props
    };
  }

  /** returns configuration data based on the UUID and property name*/
  @Get('v1/properties/:uuid/:property_name')
  async getConfiguration(@Param() params, @Response() res: Response) {
    if (params.uuid && params.property_name) {
      let data = await this.configurationService.getItemProperties(params.uuid, params.property_name);
      if (data.length === 0) {
        return HttpResponse.prototype.error(res, 'no data found');
      }

      let configuration = new Object();
      for (let i = 0; i < data.length; i++) {
        const item = data[i];
        if (configuration[item.item_id]) {
          configuration[item.item_id][item.property_name] = item.property_value;
        } else {
          configuration[item.item_id] = {
            [item.property_name]: item.property_value,
          };
        }
      }
      return HttpResponse.prototype.json(res, configuration);
    } else {
      throw new XormonException("Bad request", HttpStatus.BAD_REQUEST);
    }
  }

  /** returns configuration keys */
  @Get('v1/properties_key/:uuid')
  async getConfigurationKeys(@Param('uuid') uuid: string): Promise<ArrayResponseDTO> {
    if (uuid) {
      const uuids: string[] = uuid.includes(",") ? uuid.split(",") : [uuid];
      const keys = await this.configurationService.getPropertiesKey(uuids);
      return {
        statusCode: HttpStatus.OK,
        data: keys
      };
    } else {
      throw new XormonException("No uuids sent", HttpStatus.BAD_REQUEST);
    }
  }

  /** save architecture */
  @Post('v1/architecture')
  @UseGuards(UserModifyGuard)
  async saveArchitecture(@Body() architecture: Architecture[], @Query('agent') agent: number = 0): Promise<BasicResponseDTO> {
    if (architecture && architecture.length >= 1) {
      const now = new Date();
      let objectItems: ObjectItem[] = [];
      let itemRelations: ItemRelation[] = [];
      let agentMapping: AgentMapping[] = [];
      let hostcfgRelations: HostcfgRelation[] = [];
      let storageMapping: StorageMapping[] = [];
      for (const arch of architecture) {
        objectItems.push({
          item_id: arch.item_id,
          label: arch.label,
          object_id: arch.hw_type.toLowerCase(),
          hw_type: arch.hw_type.toLowerCase(),
          subsystem: arch.subsystem.toLowerCase(),
          updatedAt: now,
        });
        if (arch.parents && arch.parents.length >= 1) {
          for (const parent of arch.parents) {
            itemRelations.push({
              parent: parent,
              child: arch.item_id,
              origin: RelationOrigin.child,
              updatedAt: now,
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
          });
        }
        if (arch.hostcfg_id) {
          hostcfgRelations.push({
            hostcfg_id: arch.hostcfg_id,
            item_id: arch.item_id,
            updatedAt: now,
          });
        }
        if (arch.wwn) {
          storageMapping.push({
            item_id: arch.item_id,
            wwn: arch.wwn,
          });
        }
        if (arch.wwns) {
          for (const wwn of arch.wwns) {
            storageMapping.push({
              item_id: arch.item_id,
              wwn: wwn,
            });
          }
        }
        if (arch.target_wwn) {
          storageMapping.push({
            item_id: arch.item_id,
            wwn: arch.target_wwn,
            target: true
          });
        }
        if (arch.target_wwns) {
          for (const wwn of arch.target_wwns) {
            storageMapping.push({
              item_id: arch.item_id,
              wwn: wwn,
              target: true
            });
          }
        }
      }

      // get objectItem ids and add them to a array itemIds
      let itemIds = objectItems.map(function (item) { return item.item_id; });

      //find out if there is any duplicate item_id in the objectItems array
      let duplicates = itemIds.filter((n, i) => itemIds.indexOf(n) !== i);
      if (duplicates.length > 0) {
        //console.error("Architecture duplicate ids " + valueArrWoutD.toString());
      } else {
        //console.error("Architecture error ");
      }

      let inserted_arch = 0;
      try {
        if (agent == 1) {
          inserted_arch = await this.configurationService.saveArchitectureAgent(objectItems);
        } else {
          inserted_arch = await this.configurationService.saveArchitecture(objectItems);
        }
      } catch (e) {

        // get objectItem ids and add them to a array itemIds
        let itemIds = objectItems.map(function (item) { return item.item_id; });

        //find out if there is any duplicate item_id in the objectItems array
        let duplicates = itemIds.filter((n, i) => itemIds.indexOf(n) !== i);
        if (duplicates.length > 0) {
          console.error("Architecture duplicate ids " + duplicates.toString());
        } else {
          console.error("Architecture error ");
        }
      }
      const inserted_rel = await this.configurationService.saveItemRelations(itemRelations);
      this.configurationService.saveAgentMapping(agentMapping);
      this.hostCfgService.saveHostcfgRelations(hostcfgRelations);
      this.configurationService.saveStorageMapping(storageMapping);

      return {
        statusCode: HttpStatus.OK,
        message: 'inserted ' + inserted_arch + ' items and ' + inserted_rel + ' relations',
      };
    }
  }

  /** returns target destinations */
  @SetMetadata('roles', ['admin'])
  @Get('v1/destinations')
  async getTargetDestinations(): Promise<TargetDestinationsResponseDTO> {
    const targetDestinations = await this.configurationService.getTargetDestinations();

    return {
      statusCode: HttpStatus.OK,
      data: targetDestinations.map(destination => {
        return {
          target_destination_id: destination.target_destination_id,
          destination: destination.url ? destination.url : destination.destination,
          url: destination.url,
          token: destination.token,
          port: destination.port,
          ip: destination.destination,
          hostcfgs: destination._target_destination_hostcfgs.length >= 1
            ? destination._target_destination_hostcfgs.map(hostcfg => {
              return {
                hostcfg_id: hostcfg._hostcfg.hostcfg_id,
                label: hostcfg._hostcfg.label
              };
            })
            : null
        };
      }),
    };
  }

  /** create target destination */
  @Post('v1/destinations')
  @UseGuards(AdminModifyGuard)
  async saveTargetDestinations(@Req() request: Request, @Body() destination: SaveTargetDestination): Promise<TargetDestinationResponseDTO> {
    const saved = await this.configurationService.saveTargetDestination(destination);

    if (saved) {
      Audit.log(
        request,
        auditEventId.PROXY_ADD,
        "Central site: " + saved.destination + " - " + await this.configurationService.joinDestinationDevices(destination)
      );

      return {
        statusCode: HttpStatus.OK,
        data: {
          target_destination_id: saved.target_destination_id,
          destination: saved.url ? saved.url : saved.destination,
          url: saved.url,
          port: saved.port,
          token: saved.token,
          hostcfgs: saved._target_destination_hostcfgs.length >= 1
            ? saved._target_destination_hostcfgs.map(hostcfg => {
              return {
                hostcfg_id: hostcfg._hostcfg.hostcfg_id,
                label: hostcfg._hostcfg.label
              };
            })
            : null
        }
      };
    } else {
      throw new XormonException("Error during save", HttpStatus.BAD_REQUEST);
    }
  }

  /** update target destination */
  @Put('v1/destination/:target_destination_id')
  @UseGuards(AdminModifyGuard)
  async updateTargetDestinations(@Req() request: Request, @Param('target_destination_id') target_destination_id: string, @Body() destination: SaveTargetDestination): Promise<BasicResponseDTO> {
    const saved = await this.configurationService.updateTargetDestination(target_destination_id, destination);

    if (saved) {
      Audit.log(
        request,
        auditEventId.PROXY_UPDATE,
        "Central site: " + saved.destination + " - " + await this.configurationService.joinDestinationDevices(destination)
      );
      return {
        statusCode: HttpStatus.OK,
        message: 'Target destination updated'
      };
    } else {
      throw new XormonException("Error during update", HttpStatus.BAD_REQUEST);
    }
  }

  /** delete target destination */
  @UseGuards(AdminModifyGuard)
  @Delete('v1/destination/:target_destination_id')
  async deleteTargetDestinations(@Req() request: Request, @Param('target_destination_id') target_destination_id: string): Promise<BasicResponseDTO> {
    const targetDestination = await this.configurationService.getTargetDestination(target_destination_id);
    const cfgIds = targetDestination._target_destination_hostcfgs && targetDestination._target_destination_hostcfgs.length
      ? targetDestination._target_destination_hostcfgs.map((targetCfg) => targetCfg.hostcfg_id)
      : await this.configurationService.getAllHostcfgIds();

    //do this bcos sometimes it can be /xormon-ng
    let failedToDelete = false;
    //was removed bcos we dont want it, its users choice to then delete the devices on central site manually or let cleanup do it later
    /*if (targetDestination.url) {
      failedToDelete = await this.configurationService.deleteMultipleCfgsOnTargetDestination(cfgIds, targetDestination);
    }*/

    const target = await this.configurationService.getTargetDestination(target_destination_id);
    const joinedDevices = await this.configurationService.joinDestinationDevices(target_destination_id);
    const deleted = await this.configurationService.deleteTargetDestination(target_destination_id);

    if (deleted) {
      Audit.log(
        request,
        auditEventId.PROXY_DELETE,
        "Central site: " + target.destination + " - " + joinedDevices
      );
      if (failedToDelete) {
        return {
          statusCode: HttpStatus.OK,
          message: 'Target destination deleted',
          error: "Failed to delete some device configurations on central destination, you might need to delete them manually."
        };
      }
      return {
        statusCode: HttpStatus.OK,
        message: 'Target destination deleted'
      };
    } else {
      throw new XormonException("Error during delete", HttpStatus.BAD_REQUEST);
    }
  }

  /** fetches central site proxy token, has to be done this way to bypass browser cors policy */

  @UseGuards(AdminModifyGuard)
  @Post("v1/destination/token")
  async fetchDestinationToken(@Body() tokenAuthDTO: TokenRequestWithURLDTO) {

    const tokenBody: TokenRequestDTO = {
      username: tokenAuthDTO.username,
      password: tokenAuthDTO.password
    };

    const options: https.RequestOptions = {
      agent: new https.Agent({
        rejectUnauthorized: false,
        //ca: caCrt
      }),
      method: "POST",
      timeout: 20000,
      headers: {
        'Content-Type': 'application/json'
      }
    };
    function doRequest(url: string, options: https.RequestOptions, body: TokenRequestDTO): Promise<TokenResponseDTO> {
      return new Promise((resolve, reject) => {
        const req = https.request(url, options, (res) => {
          res.setEncoding('utf8');
          let responseBody = '';

          if (res.statusCode !== 201) {
            if (res.statusCode === 401) {
              reject(new XormonException("Wrong credentials", HttpStatus.UNAUTHORIZED));
            }
            reject(new XormonException(res.statusMessage, res.statusCode));
          }

          res.on('data', (chunk) => {
            responseBody += chunk;
          });
          res.on('end', () => {
            resolve(JSON.parse(responseBody));
          });
        });

        req.on('timeout', () => {
          reject(new XormonException("Target destination unreachable", HttpStatus.REQUEST_TIMEOUT));
        });

        req.on('error', (err) => {
          reject(err);
        });

        req.write(JSON.stringify(body));
        req.end();
      });
    }

    try {
      return await doRequest(tokenAuthDTO.url, options, tokenBody);
    } catch (error) {
      console.error("[PROXY] ", error);
      if (error.code && error.code === "EHOSTUNREACH") {
        throw new XormonException(
          "No route to host",
          HttpStatus.SERVICE_UNAVAILABLE
        );
      }

      if (error.code && error.code === "ERR_INVALID_URL") {
        throw new XormonException(
          "No route to host",
          HttpStatus.SERVICE_UNAVAILABLE
        );
      }

      if (error instanceof XormonException) {
        if (error.getStatus() === HttpStatus.UNAUTHORIZED) {
          throw new XormonException("Wrong credentials", HttpStatus.I_AM_A_TEAPOT);
        }
        throw error;
      }

      throw new XormonException(
        "Couldn't reach destination",
        HttpStatus.SERVICE_UNAVAILABLE
      );
    }

  }

  /** returns hostcfg */
  @UseGuards(AdminRolesGuard, UserModifyGuard)
  @Get('v1/hostcfg')
  async getHostCfg(@Query('class') _class?: string, @Query('hw_type') hw_type?: string): Promise<HostCfgsResponseDTO> {
    let hostcfg = await this.hostCfgService.getHostCfgData(_class, hw_type);

    return {
      statusCode: HttpStatus.OK,
      data: (await License.checkHostcfgLimits(hostcfg))
        .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' })
        )
    };
  }

  /** save hostcfg */
  @UseGuards(AdminRolesGuard)
  @UseGuards(UserModifyGuard)
  @Post('v1/hostcfg')
  async saveHostCfg(@Req() request: Request, @Body() hostcfg: HostCfgDTO, @Query('source') source?: string): Promise<HostCfgResponseDTO> {

    const saved = await this.hostCfgService.saveHostcfgData(hostcfg, source);

    if (saved.hostcfg_id) {
      // audit
      Audit.log(
        request,
        auditEventId.HOSTCFG_ADD,
        hostcfg.label + ' [' + hostcfg.hw_type + ']'
      );

      return {
        statusCode: HttpStatus.CREATED,
        message: 'successfully saved',
        data: saved,
      };
    } else {
      throw new XormonException("An error occurred while saving hostcfg", HttpStatus.BAD_REQUEST);
    }
  }

  async checkHostCfgAuthorized(request: Request, hostcfg_id: string, item_id?: string) {
    if (!hostcfg_id && !item_id) {
      throw new XormonException("Hostcfg not found", HttpStatus.NOT_FOUND);
    }
    let hostcfg: Record<string, any> = await this.hostCfgService.getHostCfg(hostcfg_id);
    if (!hostcfg) {
      if (!item_id) {
        throw new XormonException("Hostcfg not found", HttpStatus.NOT_FOUND);
      }
      const objectItemsRepository = getDataSource().getRepository(ObjectItem);
      // assign ObjectItem into hostcfg - we only need hw_type for filterHostcfg
      hostcfg = await objectItemsRepository.findOneBy({ item_id });
    }

    if (!hostcfg) {
      throw new XormonException("Hostcfg not found", HttpStatus.NOT_FOUND);
    }

    const groups = (await User.getUserByRequest(request, true)).groups.map((group) => group.group_id);
    if ((await ACLCheck.filterHostcfg(groups, [hostcfg])).length < 1) {
      throw new XormonException("User not device manager for hostcfg", HttpStatus.FORBIDDEN);
    }
  }

  async getHostCfgIdForItem(item_id: string) {
    const hostcfg = await getDataSource().getRepository(ObjectItem).find({
      relations: {
        hostcfg_relations: {
          _hostcfg: true,
        },
      },
      where: {
        item_id,
      },
    });
    return (hostcfg[0] ?? {
      hostcfg_relations: [{
        _hostcfg: {
          hostcfg_id: undefined,
        },
      }],
    }).hostcfg_relations[0]?._hostcfg?.hostcfg_id;
  }

  /** update hostcfg */
  @Put('v1/hostcfg/:hostcfg_id')
  @UseGuards(AdminRolesGuard, UserModifyGuard)
  async updateHostCfg(@Req() request: Request, @Headers() headers, @Param('hostcfg_id') hostcfg_id: string, @Body() hostcfg: HostCfgDTO): Promise<BasicResponseDTO> {
    await this.checkHostCfgAuthorized(request, hostcfg_id);

    const [updated, old] = await this.hostCfgService.updateHostcfgData(hostcfg_id, hostcfg);

    if (updated) {
      // audit
      Audit.log(
        request,
        auditEventId.HOSTCFG_EDIT,
        hostcfg.label === old.label ? hostcfg.label + ' [' + hostcfg.hw_type + ']' : "Old alias: " + old.label + ", new alias: " + hostcfg.label + " [" + hostcfg.hw_type + "]"
      );

      return {
        statusCode: HttpStatus.OK,
        message: 'hostcfg successfully updated',
      };
    } else {
      throw new XormonException("An error occurred while updating hostcfg", HttpStatus.BAD_REQUEST);
    }
  }


  /** delete hostcfg */
  @Delete('v1/hostcfg/:hostcfg_id')
  @UseGuards(UserModifyGuard)
  async deleteHostCfg(@Req() request: Request, @Headers() headers, @Param('hostcfg_id') hostcfg_id: string): Promise<BasicResponseDTO> {
    let hostcfg = await this.hostCfgService.getHostCfg(hostcfg_id);
    if (!hostcfg || !hostcfg_id) {
      throw new XormonException("Hostcfg not found", HttpStatus.NOT_FOUND);
    }

    const groups = (await User.getUserByRequest(request, true)).groups.map((group) => group.group_id);
    if ((await ACLCheck.filterHostcfg(groups, [hostcfg])).length < 1) {
      throw new XormonException("User not device manager for hostcfg", HttpStatus.FORBIDDEN);
    }

    const targetDestinations = await this.configurationService.getTargetDestinationsByHostcfg(hostcfg_id);

    for (const targetDestination of targetDestinations) {
      if (targetDestination.url) {
        const baseDestiUrl = targetDestination.url.split("/dashboard")[0];
        //what if deleted before job to create hostcfg on desti ran, gonna leave the same error message for now
        console.log("deleting cfg on target destination with hostcfg_id:", hostcfg_id);
        try {
          new RequestBuilder(PROTO.HTTPS, `${baseDestiUrl}/api/configuration/v1/hostcfg/${hostcfg_id}`, RequestMethod.DELETE)
            .addAgent()
            .setHeaders({ Authorization: "Bearer " + targetDestination.token })
            .setRequestTimeout(2000)
            .processRequest();
        } catch (error) {
          console.log(error);
        }
      }
    }

    let deleted = undefined;
    try {
      if (await Item.removeDeviceInfo([hostcfg_id], true)) {
        const jobs = (await this.hostCfgService.getHostcfgJobsByStatus(hostcfg, JOB_STATUS.running));

        if (jobs && jobs.length) {
          for (const job of jobs) {
            try {
              process.kill(job.pid, 'SIGINT');
            } catch (error) {
              if (!error.toString().includes("kill ESRCH")) {
                throw new XormonException("An error occurred while killing desired PID", HttpStatus.INTERNAL_SERVER_ERROR);
              }
            }
          }
        }

        deleted = await this.hostCfgService.deleteHostCfg(hostcfg);
      }
    } catch (e) {
      console.error(e);
      throw new XormonException("An error occurred while deleting hostcfg items", HttpStatus.INTERNAL_SERVER_ERROR);
    }

    if (deleted) {
      // audit
      Audit.log(
        request,
        auditEventId.HOSTCFG_DELETE,
        hostcfg.label + ' [' + hostcfg.hw_type + ']'
      );

      PM.sendMessage('backend', {
        action: "refresh-menu"
      });

      PM.sendMessage('backend', {
        action: "refresh-top-menu"
      });

      return {
        statusCode: HttpStatus.OK,
        message: 'deleted ' + hostcfg.label,
      };
    } else {
      throw new XormonException("An error occurred while deleting hostcfg", HttpStatus.BAD_REQUEST);
    }
  }

  /** disable hostcfgs */
  @Post('v1/hostcfg/disable')
  @UseGuards(UserModifyGuard)
  async disableHostCfg(@Req() request: Request, @Body() hostcfgs: HostCfgDTO[]): Promise<HostCfgsResponseDTO> {
    const groups = (await User.getUserByRequest(request, true)).groups.map((group) => group.group_id);
    const filtered = (await ACLCheck.filterHostcfg(groups, hostcfgs));
    if (filtered.length !== hostcfgs.length) {
      throw new XormonException(`User not device manager for hw_types: ${filtered.map(x => x.hw_type)}`, HttpStatus.FORBIDDEN);
    }

    const hostcfgsPayload = hostcfgs.map(({ custom_links, ...hostcfgData }) => hostcfgData);
    const updated = await this.hostCfgService.disableHostCfgs(hostcfgsPayload);
    if (updated.length > 0 && hostcfgs.length > 0) {

      return {
        statusCode: HttpStatus.OK,
        message: 'hostcfgs successfully disabled',
        data: updated
      };

    } else {
      throw new XormonException("An error occurred while disabling hostcfgs", HttpStatus.BAD_REQUEST);
    }
  }

  @Post('v1/hostcfg/labels')
  @UseGuards(UserModifyGuard)
  async updateHostcfgLabels(@Body() hostcfgs: HostCfgDTO[]): Promise<BasicResponseDTO> {
    const updated = await this.hostCfgService.updateHostcfgLabel(hostcfgs);
    if (updated) {
      return {
        statusCode: HttpStatus.OK,
        message: 'hostcfg successfully updated',
      };
    } else {
      throw new XormonException("An error occurred while updating hostcfg labels", HttpStatus.BAD_REQUEST);
    }
  }

  /** delete object item and its relations */
  @Delete('v1/object_item/:item_id')
  @UseGuards(UserModifyGuard)
  async deleteObjectItemWithRelations(@Req() request: Request, @Headers() headers, @Param('item_id') item_id: string): Promise<BasicResponseDTO> {
    const hostcfg_id = await this.getHostCfgIdForItem(item_id);
    await this.checkHostCfgAuthorized(request, hostcfg_id, item_id);
    try {
      await Item.removeDeviceInfo([item_id], true);

      return {
        statusCode: HttpStatus.OK,
      };
    } catch {
      throw new XormonException("An error occurred while deleting object item", HttpStatus.BAD_REQUEST);
    }
  }

  /** delete object item and its relations */
  @Delete('v1/object_items')
  async deleteObjectItemsWithRelations(@Req() request: Request, @Body() item_ids: string[]): Promise<BasicResponseDTO> {
    for (const item_id of item_ids) {
      const hostcfg_id = await this.getHostCfgIdForItem(item_id);
      await this.checkHostCfgAuthorized(request, hostcfg_id, item_id);
    }
    try {
      await Item.removeDeviceInfo(item_ids, true);

      return {
        statusCode: HttpStatus.OK,
      };
    } catch {
      throw new XormonException("An error occurred while deleting object items", HttpStatus.BAD_REQUEST);
    }
  }

  @ApiBody({
    schema: {
      type: 'array',
      example: [
        {
          server: 'xormon',
          version: '7.60-5',
          timestamp: 1711022821,
          ip_address: '192.168.0.1',
          url: '/api/menu/v1/page/linux/server?item_id=uuid-uuid',
          uuid: 'uuid-uuid'
        },
      ]
    },
  })
  @Get('v1/os_agent')
  async getOSAgentStatus(@Req() request: Request,
    @Param('type') type: 'all' | 'linux' | 'as400' | 'windows' | 'solaris' | 'aix' | 'skytap' = 'all'
  ): Promise<AgentStatusDTO> {
    let agents = await this.configurationService.getOSAgentStatus(request, type);

    return {
      statusCode: HttpStatus.OK,
      data: agents && agents.length === 0 ? [] : agents
    };

  }

  /** returns fabric */
  @Get('v1/fabric')
  async getFabrics(): Promise<FabricsResponseDTO> {

    const fabrics = await this.fabricService.getFabrics();

    return {
      statusCode: HttpStatus.OK,
      data: fabrics.map(fabric => {
        return {
          fabric_id: fabric.item_id,
          label: fabric.label
        };
      }),
    };
  }

  /** save fabric */
  @Post('v1/fabric')
  @UseGuards(UserModifyGuard)
  async saveFabric(@Body() fabric: SaveFabric): Promise<FabricResponseDTO> {
    const saved = await this.fabricService.saveFabric({
      item_id: uuidv4(),
      object_id: 'sanbrcd',
      label: fabric.label,
      hw_type: 'sanbrcd',
      subsystem: 'fabric'
    });

    if (saved) {
      return {
        statusCode: HttpStatus.CREATED,
        message: 'successfully saved',
        data: {
          fabric_id: saved.item_id,
          label: saved.label
        }
      };
    } else {
      throw new XormonException("An error occurred while saving fabric", HttpStatus.BAD_REQUEST);
    }
  }

  /** update fabric */
  @Put('v1/fabric/:fabric_id')
  @UseGuards(UserModifyGuard)
  async updateFabric(@Param('fabric_id') fabric_id: string, @Body() fabric: Fabric): Promise<FabricResponseDTO> {

    const updated = await this.fabricService.updateFabric(fabric_id, {
      object_id: 'san',
      item_id: fabric_id,
      label: fabric.label,
      hw_type: 'sanbrcd',
      subsystem: 'fabric'
    });

    if (updated) {

      // update fabric info in hostcfg data jsonb
      const hostcfgs = await this.hostCfgService.getHostCfgByHWType('sanbrcd');
      hostcfgs.forEach(async hostcfg => {
        if (hostcfg['data']['fabric_id'] && hostcfg['data']['fabric_id'] === fabric_id) {
          hostcfg['data']['fabric_label'] = fabric.label;
          await this.hostCfgService.updateHostCfg(hostcfg.hostcfg_id, hostcfg);
        }
      });

      return {
        statusCode: HttpStatus.CREATED,
        message: 'successfully saved',
        data: {
          fabric_id: updated.item_id,
          label: updated.label
        }
      };
    } else {
      throw new XormonException("An error occurred while updating fabric", HttpStatus.BAD_REQUEST);
    }
  }

  /** delete fabric */
  @Delete('v1/fabric/:fabric_id')
  @UseGuards(UserModifyGuard)
  async deleteFabric(@Param('fabric_id') fabric_id: string): Promise<BasicResponseDTO> {
    try {
      // delete fabric_id in hostcfg data jsonb
      const hostcfgs = await this.hostCfgService.getHostCfgByHWType('sanbrcd');
      hostcfgs.forEach(async hostcfg => {
        if (hostcfg['data']['fabric_id'] && hostcfg['data']['fabric_id'] === fabric_id) {
          hostcfg['data']['fabric_id'] = null;
          if (hostcfg['data']['fabric_label']) {
            hostcfg['data']['fabric_label'] = null;
          }
          await this.hostCfgService.updateHostCfg(hostcfg.hostcfg_id, hostcfg);
        }
      });

      const deleted = await this.fabricService.deleteFabric(fabric_id);

      if (deleted) {
        return {
          statusCode: HttpStatus.CREATED,
          message: 'successfully deleted'
        };
      } else {
        throw new XormonException("An error occurred while deleting fabric", HttpStatus.BAD_REQUEST);
      }
    } catch (e) {
      throw new XormonException(e, HttpStatus.BAD_REQUEST);
    }
  }

  @Get('v1/menugroup/:type')
  async getMenugroups(@Param("type") type: MenuGroupSubsystems): Promise<MenuGroupResponseDTO> {

    const menuGroups = await this.menugroupService.getMenugroups(type);

    return {
      statusCode: HttpStatus.OK,
      data: menuGroups.map(group => {
        return {
          group_id: group.item_id,
          label: group.label
        };
      }),
    };
  }

  /** save menugroup */
  @Post('v1/menugroup')
  @UseGuards(UserModifyGuard)
  async saveMenugroup(@Body() menuGroup: MenuGroupDTO): Promise<MenuGroupResponseDTO> {
    const saved = await this.fabricService.saveFabric({
      item_id: uuidv4(),
      object_id: 'oracledb',
      label: menuGroup.label,
      hw_type: 'oracledb',
      subsystem: menuGroup.type
    });

    if (saved) {
      return {
        statusCode: HttpStatus.CREATED,
        message: 'successfully saved',
        data: {
          group_id: saved.item_id,
          label: saved.label
        }
      };
    } else {
      throw new XormonException("An error occurred while saving menugroup", HttpStatus.BAD_REQUEST);
    }
  }

  /** update menuGroup */
  @Put('v1/menugroup/:group_id')
  @UseGuards(UserModifyGuard)
  async updateMenuGroup(@Param('group_id') group_id: string, @Body() menuGroup: MenuGroupDTO): Promise<MenuGroupResponseDTO> {
    const getOne = await this.menugroupService.getMenuGroup(group_id);
    const updated = await this.menugroupService.saveMenuGroups({
      object_id: 'oracledb',
      item_id: group_id,
      label: menuGroup.label,
      hw_type: 'oracledb',
      subsystem: getOne.subsystem
    });

    if (updated) {

      // update menugroup info in hostcfg data jsonb
      const hostcfgs = await this.hostCfgService.getHostCfgByHWType('oracledb');
      hostcfgs.forEach(async hostcfg => {
        if (hostcfg['data']['main_group_id'] && hostcfg['data']['main_group_id'] === group_id) {
          hostcfg['data']['main_group_id'] = updated.object_id;
          hostcfg['data']['main_group'] = menuGroup.label;
          await this.hostCfgService.updateHostCfg(hostcfg.hostcfg_id, hostcfg);
        }
        else if (hostcfg["data"]["sub_group_id"] && hostcfg["data"]["sub_group_id"] === group_id) {
          hostcfg['data']['sub_group_id'] = updated.object_id;
          hostcfg['data']['sub_group'] = menuGroup.label;
          await this.hostCfgService.updateHostCfg(hostcfg.hostcfg_id, hostcfg);
        }
      });

      return {
        statusCode: HttpStatus.CREATED,
        message: 'successfully saved',
        data: {
          group_id: updated.item_id,
          label: updated.label
        }
      };
    } else {
      throw new XormonException("An error occurred while updating menugroup", HttpStatus.BAD_REQUEST);
    }
  }

  /** delete menugroup */
  @Delete('v1/menugroup/:group_id')
  @UseGuards(UserModifyGuard)
  async deleteMenugroup(@Param('group_id') group_id: string): Promise<BasicResponseDTO> {
    try {

      const hostcfgs = await this.hostCfgService.getHostCfgByHWType('oracledb');
      hostcfgs.forEach(async hostcfg => {
        if (hostcfg['data']['main_group_id'] && hostcfg['data']['main_group_id'] === group_id) {
          hostcfg['data']['main_group_id'] = null;
          if (hostcfg['data']['main_group']) {
            hostcfg['data']['main_group'] = null;
          }
          if (hostcfg["data"]["sub_group_id"]) {
            hostcfg['data']['sub_group_id'] = null;
          }
          if (hostcfg["data"]["sub_group"]) {
            hostcfg['data']['sub_group'] = null;
          }
          await this.hostCfgService.updateHostCfg(hostcfg.hostcfg_id, hostcfg);
        }
        else if (hostcfg['data']['sub_group_id'] && hostcfg['data']['sub_group_id'] === group_id) {
          if (hostcfg["data"]["sub_group_id"]) {
            hostcfg['data']['sub_group_id'] = null;
          }
          if (hostcfg["data"]["sub_group"]) {
            hostcfg['data']['sub_group'] = null;
          }
          await this.hostCfgService.updateHostCfg(hostcfg.hostcfg_id, hostcfg);
        }
      });

      const deleted = await this.menugroupService.deleteMenuGroup(group_id);

      if (deleted) {
        return {
          statusCode: HttpStatus.CREATED,
          message: 'successfully deleted'
        };
      } else {
        throw new XormonException("An error occurred while deleting menugroup", HttpStatus.BAD_REQUEST);
      }
    } catch (e) {
      throw new XormonException(e, HttpStatus.BAD_REQUEST);
    }
  }

  /** upload vmware sdk */
  @Post('v1/vmware-sdk')
  @UseInterceptors(FileInterceptor('file'))
  @UseGuards(AdminModifyGuard)
  async uploadVmwareSdk(
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new FileTypeValidator({ fileType: '.gz' }),
        ]
      })
    ) file: Express.Multer.File,
  ): Promise<BasicResponseDTO> {
    try {
      const fs = require('fs');
      if (!fs.existsSync(this.TMP_PATH)) {
        await fs.mkdirSync(this.TMP_PATH);
      }

      await fs.writeFileSync(this.TMP_PATH + "/vmware-sdk.tar.gz", file.buffer);

      const installed = await VmWareSDK.install();
      if (installed) {
        await Settings.save({ 'GLOB_VMWARE_SDK': '1' });

        return {
          statusCode: HttpStatus.CREATED,
          message: 'vmware sdk installed successfully'
        };
      } else {
        throw new XormonException("An error occurred while installing the SDK", HttpStatus.BAD_REQUEST);
      }

    } catch (e) {
      console.error("[VmWareSDKUploadError]: " + e);

      throw new XormonException("The VMware SDK archive is not valid", HttpStatus.BAD_REQUEST);
    }

  }

  // returns upgrade history, newest first
  @Get('v1/upgrade/history')
  async getUpgradeHistory(): Promise<UpgradeHistoryResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await Upgrade.getHistory(),
    };
  }

  /** upgrade */
  @Post('v1/upgrade')
  @UseInterceptors(FileInterceptor('file'))
  @UseGuards(AdminModifyGuard)
  async upgrade(
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new FileTypeValidator({ fileType: '.(gz|tar)' }),
        ]
      })
    ) file: Express.Multer.File,
  ): Promise<BasicResponseDTO> {
    try {
      const fs = require('fs');
      console.log(file.originalname);

      if (!fs.existsSync(this.TMP_PATH)) {
        await fs.mkdirSync(this.TMP_PATH);
      }

      const filename = "upgrade";
      let extension = '';
      if (file.originalname.endsWith(".tar.gz")) {
        extension = '.tar.gz';
      } else if (file.originalname.endsWith(".tar")) {
        extension = '.tar';
      }
      else {
        throw new XormonException("File extension not supported", HttpStatus.BAD_REQUEST);
      }
      await fs.writeFileSync(this.TMP_PATH + "/" + filename + extension, file.buffer);

      const upgraded = await Upgrade.install(filename + extension);
      if (upgraded.success) {
        return {
          statusCode: HttpStatus.CREATED,
          message: upgraded.message
        };
      } else {
        throw new XormonException("An error occured during upgrade: " + upgraded.message, HttpStatus.UNPROCESSABLE_ENTITY);
      }

    } catch (error) {
      console.error("[UpgradeError]: " + error);

      if (error instanceof XormonException) {
        throw error;
      } else {
        throw new XormonException("An error occured during upgrade: " + error, HttpStatus.UNPROCESSABLE_ENTITY);
      }
    }

  }

  /** save license */
  @UseGuards(AdminModifyGuard)
  @Post('v1/license')
  @UseInterceptors(FileInterceptor('file'))
  async saveLicense(
    @UploadedFile(
      new ParseFilePipe()
    )
    file: Express.Multer.File,
  ): Promise<LicenseResponseDTO> {

    if (!file.originalname.endsWith(".lic")) {
      throw new XormonException("File extension not supported", HttpStatus.BAD_REQUEST);
    }

    const fs = require('fs');

    let licenseCheck: ILicenseData;

    try {
      licenseCheck = await License.check(file.buffer.toString());
    } catch (e) {
      console.error("[LicenseUploadError]: " + e);
      throw new XormonException("License is not valid", HttpStatus.BAD_REQUEST);
    }

    if (licenseCheck.verified) {
      await fs.writeFileSync(License.LICENSE_PATH + "/xormon.lic", file.buffer);

      if (process.env['APP_FREE']) {
        process.env['APP_FREE'] = "false";
      }

      return {
        statusCode: HttpStatus.CREATED,
        message: 'successfully uploaded',
        data: {
          expirationDate: licenseCheck.expirationDate,
          technologies: licenseCheck.technologies
        }
      };
    } else if (licenseCheck.expirationDate && new Date(licenseCheck.expirationDate).getTime() < new Date().getTime()) {
      throw new XormonException("License is already expired", HttpStatus.BAD_REQUEST);
    } else {
      throw new XormonException("License is not valid", HttpStatus.BAD_REQUEST);
    }
  }

  /** @deprecated */
  @Post('v1/microservices/data')
  @UseGuards(AdminGuard)
  async saveMicroservicesData(@Body() data: MicroserviceDataDTO[]): Promise<BasicResponseDTO> {
    return {
      statusCode: HttpStatus.CREATED,
      message: '',
    };
  }

  /** @deprecated */
  @Get('v1/microservices/data/:microservice')
  @UseGuards(AdminGuard)
  async getMicroservicesData(@Param('microservice') microservice: string, @Query('key') key?: string) {
    return {
      data: {},
    };
  }

  /** save microservices job status */
  @Post('v1/microservices/job/status')
  @UseGuards(AdminGuard)
  async saveMicroservicesJob(@Body() job: MicroserviceJobDTO): Promise<BasicResponseDTO> {
    if (!Object.values(JOB_STATUS).includes(job.status)) {
      job.status = JOB_STATUS.unknown;
    }

    try {
      let status = await this.configurationService.getMicroservicesJobStatus(job.microservice, job.job, job.identification, job.pid);
      if (status && job.status) {
        // update status
        await this.configurationService.saveMicroserviceJobStatus([{
          microservice: job.microservice,
          job: job.job,
          identification: job.identification,
          pid: job.pid,
          status: job.status,
          start: job.start ? job.start : undefined,
          end: job.end ? job.end : undefined
        }]);
        if (job.hostcfg_id && job.status === 'successful') {
          this.configurationService.updateHostcgDataUpdatedAt(job.hostcfg_id);
        }
      } else {
        if (job.start && !job.end) {
          // save new status
          await this.configurationService.saveMicroserviceJobStatus([{
            microservice: job.microservice,
            job: job.job,
            identification: job.identification,
            pid: job.pid,
            status: 'running',
            start: job.start,
            end: null
          }]);
        }
      }
    } catch (e) {
      console.error(`[${job.microservice}] [${job.identification}] save status error: ${e}`);
      throw new XormonException("Bad job params", HttpStatus.BAD_REQUEST);
    }

    return {
      statusCode: HttpStatus.CREATED,
      message: 'job updated',
    };
  }

  /** get microservices job status */
  @Get('v1/microservices/job/status')
  @UseGuards(AdminGuard)
  async getMicroservicesJobStatus(@Query('microservice') microservice?: string): Promise<MicroserviceJobsResponseDTO> {
    let jobs = microservice
      ? await this.configurationService.getMicroservicesJobsStatus(microservice)
      : await this.configurationService.getMicroservicesJobsStatus();

    return {
      statusCode: HttpStatus.OK,
      data: jobs,
    };
  }

  @Get('v1/public-settings')
  async getPublicSettings() {
    let items = await Settings.get({
      keys: undefined,
      prefix: 'PUBLIC_'
    });

    return {
      statusCode: HttpStatus.OK,
      data: items
    };
  }

  /** returns settings */
  @Get('v1/settings')
  async getSettings(@Query('filter') filter?: string, @Query('prefix') prefix?: string): Promise<SettingsResponseDTO> {
    let filters = filter ? filter.split(',') : undefined;
    let items = filters || prefix ? await Settings.get({
      keys: filters as (keyof SettingsItem)[],
      prefix: prefix
    }) : await Settings.all();

    // hide
    for (const key in items) {
      if (Settings.hided.includes(key)) {
        items[key] = key === 'LLM_API_KEY'
          ? null
          : undefined;
      }
    }

    return {
      statusCode: HttpStatus.OK,
      data: items
    };
  }

  /** update settings */
  @ApiBody({
    schema: {
      example:
      {
        key1: "value1",
        key2: "value2"
      },
    },
  })
  @Put('v1/settings')
  @UseGuards(AdminModifyGuard)
  async updateSettings(@Req() request: Request, @Headers() headers, @Body() settings: SettingsItem): Promise<BasicResponseDTO> {

    if (settings['GLOB_WELCOME_MESSAGE_POSITION'] &&
      !Object.values(WelcomeMessagePosition).includes(settings['GLOB_WELCOME_MESSAGE_POSITION'] as WelcomeMessagePosition)) {
      throw new XormonException(
        `Invalid value for GLOB_WELCOME_MESSAGE_POSITION: ${settings['GLOB_WELCOME_MESSAGE_POSITION']}. Allowed values: ${Object.values(WelcomeMessagePosition).join(', ')}`,
        HttpStatus.BAD_REQUEST
      );
    }
    settings = prepareLlmWorkspaceIdForSave(settings);
    const firstKey = Object.keys(settings ?? {})[0];
    if (!firstKey) {
      throw new XormonException('No settings were sent, so nothing was saved.', HttpStatus.BAD_REQUEST);
    }
    const prefix = firstKey.split('_')[0];
    const settingsByPrefix = await Settings.get({ prefix: prefix });

    if (Object.keys(settings).includes("ALERTING_SAN_PORT_ALERT_MODE")) {
      const newMode = settings["ALERTING_SAN_PORT_ALERT_MODE"] as SanPortAlertMode;
      const oldMode = (settingsByPrefix["ALERTING_SAN_PORT_ALERT_MODE"] as SanPortAlertMode) || SanPortAlertMode.DEFAULT;
      if (newMode !== oldMode) {
        if (newMode === SanPortAlertMode.OFFLINE || newMode === SanPortAlertMode.ANY_CHANGE) {
          await this.baselineSanPortHistories(newMode);
        } else if (newMode === SanPortAlertMode.DEFAULT) {
          await this.closeSanPortHistories();
        }
      }
    }

    // null from the page means "keep the stored (encrypted) key", not "clear it"
    settings = await prepareLlmApiKeyForSave(settings);

    const update = await Settings.save(settings);

    if (update) {
      const user = await User.getUserByRequest(request);
      const changedSettings = [];
      for (const key in settings) {
        if (String(settingsByPrefix[key]) !== String(settings[key])) {
          changedSettings.push({ [key]: settings[key] });
        }
      }

      for (const setting of changedSettings) {
        Audit.log(
          request,
          auditEventId.SETTINGS_UPDATE,
          SETTINGS_LABELS[Object.keys(setting)[0]],
          user.user_id);
      };

      if (Object.keys(settings).includes("SMTP_HOST")) {
        PM.sendMessage('backend', {
          action: "refresh-transport"
        });
        PM.sendMessage('metrics-server', {
          action: "refresh-transport"
        });
        PM.sendMessage('tasks-server', {
          action: "refresh-transport"
        });
        if (settings['SMTP_HOST'] === "" || settings['SMTP_HOST'] === null) {
          this.mailService.destroyTransport();
        } else {
          this.mailService.refreshTransport();
        }
      } else if (Object.keys(settings).includes("GRAFANA_HOST")) {
        PM.sendMessage('backend', {
          action: "grafana",
          data: {
            active: settings['SMTP_HOST'] !== "" && settings['SMTP_HOST'] !== null
          }
        });
      } else if (Object.keys(settings).includes("LLM_ENABLED")) {
        PM.sendMessage('backend', {
          action: "llm",
          data: {
            active: settings['LLM_ENABLED'] !== "" && settings['LLM_ENABLED'].toString() !== "false" && settings['LLM_ENABLED'] !== null
          }
        });
      }

      if ((Object.keys(settings).includes("GRAFANA_FOLDER") && settings['GRAFANA_FOLDER'] !== "")
        || (Object.keys(settings).includes("GRAFANA_SYNC"))) {
        Grafana.check(true).then((activated) => {
          if (activated) {
            Grafana.syncRootFolder().catch(e => {
              console.error("[GrafanaSyncRootFolderError]: " + e);
            }).then(() => {
              Grafana.syncDashboardTree().catch(e => {
                console.error("[GrafanaSyncError]: " + e);
              });
            });
          }
        });
      }

      if (Object.keys(settings).includes("GLOB_TOKEN_EXPIRATION")) {
        process.env['SESSION_TIMEOUT'] = settings['GLOB_TOKEN_EXPIRATION'];
        PM.sendMessage('backend', {
          action: "session-timeout",
          data: {
            timeout: +settings['GLOB_TOKEN_EXPIRATION']
          }
        });
      }

      return {
        statusCode: HttpStatus.OK,
        message: 'Settings updated successfully',
      };
    } else {
      throw new XormonException(
        'Settings not updated',
        HttpStatus.BAD_REQUEST
      );
    }
  }

  private async baselineSanPortHistories(mode: SanPortAlertMode): Promise<void> {
    const ds = getDataSource();
    const ports = await ds.getRepository(ObjectItem).find({
      where: { subsystem: 'sanport', hw_type_entity: { class: ClassKey.SAN } },
      relations: { hw_type_entity: true },
    });
    if (!ports.length) {
      return;
    }
    const portIds = ports.map((p) => p.item_id);

    const [currentHs, running] = await Promise.all([
      ds.getRepository(HealthStatus).find({
        where: { item_id: In(portIds), type: StatusType.HEALTH },
      }),
      ds.getRepository(HealthStatusHistory).find({
        where: { item_id: In(portIds), type: StatusType.HEALTH, endedAt: IsNull() },
      }),
    ]);
    const runningByItem = new Map<string, HealthStatusHistory>();
    for (const h of running) {
      runningByItem.set(h.item_id, h);
    }

    const osrColorMapping = mode === SanPortAlertMode.ANY_CHANGE ? await buildSanPortOsrColorMapping() : {};

    const now = new Date();
    const toSave: Partial<HealthStatusHistory>[] = [];
    for (const hs of currentHs) {
      const status = deriveSanPortAlertStatus(hs.data, mode, osrColorMapping);
      const existing = runningByItem.get(hs.item_id);
      if (existing) {
        if (status === Status.ERROR || status === Status.WARNING) {
          if (existing.status !== status) {
            existing.status = status;
            existing.reason = hs.data;
            toSave.push(existing);
          }
        } else {
          // Port is no longer alertable under the new mode → close the running history.
          existing.endedAt = now;
          toSave.push(existing);
        }
      } else if (status === Status.ERROR || status === Status.WARNING) {
        toSave.push({
          item_id: hs.item_id,
          status,
          reason: hs.data,
          type: StatusType.HEALTH,
          silent: true,
        });
      }
    }
    if (toSave.length) {
      await ds.getRepository(HealthStatusHistory).save(toSave);
    }
  }


  private async closeSanPortHistories(): Promise<void> {
    const ds = getDataSource();
    const ports = await ds.getRepository(ObjectItem).find({
      where: { subsystem: 'sanport', hw_type_entity: { class: ClassKey.SAN } },
      relations: { hw_type_entity: true },
    });
    if (!ports.length) {
      return;
    }
    const portIds = ports.map((p) => p.item_id);

    const hsHistoryRepo = ds.getRepository(HealthStatusHistory);
    const running = await hsHistoryRepo.find({
      where: { item_id: In(portIds), type: StatusType.HEALTH, endedAt: IsNull() },
    });
    if (!running.length) {
      return;
    }
    const now = new Date();
    for (const history of running) {
      history.endedAt = now;
    }
    await hsHistoryRepo.save(running);
  }

  /** delete settings */
  @UseGuards(AdminModifyGuard)
  @Delete('v1/settings')
  async deleteSettings(@Req() request: Request, @Headers() headers, @Body() keys: string[]): Promise<BasicResponseDTO> {
    const deleted = await Settings.delete(keys);
    if (deleted) {
      Audit.log(
        request,
        auditEventId.SETTINGS_DELETE,
        keys.toString()
      );

      if (keys.includes("SMTP_HOST")) {
        this.mailService.refreshTransport();
      }

      return {
        statusCode: HttpStatus.OK,
        message: 'Settings deleted successfully',
      };
    } else {
      return {
        statusCode: HttpStatus.OK,
        message: 'Some keys are not deleted (non-existent or protected)',
      };
    }
  }

  @Post('v1/certificate')
  @UseInterceptors(FileFieldsInterceptor([
    { name: 'crt', maxCount: 1 },
    { name: 'key', maxCount: 1 },
  ]))
  @UseGuards(AdminModifyGuard)
  async saveCertificate(
    @Req() request: Request,
    @UploadedFiles() files: {
      crt: Express.Multer.File[],
      key: Express.Multer.File[];
    }): Promise<BasicResponseDTO> {

    if (files.crt[0] && files.crt[0]) {
      try {
        const user = await User.getUserByRequest(request);
        const { X509Certificate, createPrivateKey } = require('crypto');

        // Check certificate
        const crt = new X509Certificate(files.crt[0].buffer);
        if (new Date(crt.validTo).getTime() < Date.now()) {
          throw new XormonException("Certificate has expired", HttpStatus.BAD_REQUEST);
        }
        const key = createPrivateKey(files.key[0].buffer);
        const value = crt.checkPrivateKey(key);
        if (!value) {
          throw new XormonException("Certificate is not signed by the given public key", HttpStatus.BAD_REQUEST);
        }
        const tlsError = Certificate.tlsError(files.key[0].buffer, files.crt[0].buffer);
        if (tlsError) {
          throw new XormonException(tlsError, HttpStatus.BAD_REQUEST);
        }

        const fs = require('fs');
        if (!fs.existsSync(App.CERT_FILES_PATH)) {
          await fs.mkdirSync(App.CERT_FILES_PATH);
        }

        // save cert files
        let keyFileName = files.key[0].originalname;
        let crtFileName = files.crt[0].originalname;
        await fs.writeFileSync(App.CERT_FILES_PATH + "/" + keyFileName, files.key[0].buffer);
        await fs.writeFileSync(App.CERT_FILES_PATH + "/" + crtFileName, files.crt[0].buffer);

        // save paths
        await Settings.save({
          CERT_KEY: App.CERT_FILES_PATH + "/" + keyFileName,
          CERT_CRT: App.CERT_FILES_PATH + "/" + crtFileName
        });

        // add audit
        Audit.log(request, auditEventId.CERTIFICATE_ADD, null, user.user_id);

        // restart
        console.warn("[Certificate] Certificate changed, application restart");
        App.restart();
        //PM.restartService('backend');
      } catch (e) {
        if (e.response) {
          console.error(`[UploadCertificate] Error: ${e.response.error}`);
          throw new XormonException(`An error has occured. Error: ${e.response.error}`, HttpStatus.BAD_REQUEST);
        } else {
          console.error(`[UploadCertificate] Error: ${JSON.stringify(e, null, 2)}`);
          throw new XormonException("An error has occured (Invalid certificate files?)", HttpStatus.BAD_REQUEST);
        }
      }
    } else {
      throw new XormonException("Empty request", HttpStatus.BAD_REQUEST);
    }

    return {
      statusCode: HttpStatus.CREATED,
      message: "Certificate successfully uploaded"
    };
  }

  /** test mail settings */
  @Post('v1/mailtest')
  @UseGuards(UserModifyGuard)
  async mailTest(@Body() body: MailTestDTO): Promise<BasicResponseDTO> {
    try {
      await this.mailService.verifyTransport();
      await this.mailService.send([body.mail], "Test e-mail", "Test email from the OpenStorMon monitoring system");
    } catch (e) {
      let err = e.toString();
      if (e.library && e.reason) {
        err = `[${e.library}]: ${e.reason}`;
      }
      throw new XormonException(err, HttpStatus.BAD_REQUEST);
    }

    return {
      statusCode: HttpStatus.OK,
      message: 'test email sent',
    };
  }

  /** returns classes */
  @Get('v1/classes')
  async getClasses(@Query('active') active?: boolean): Promise<ClassesResponseDTO> {
    let classes = active ? await this.configurationService.getClasses(active) : await this.configurationService.getClasses();

    return {
      statusCode: HttpStatus.OK,
      data: classes,
    };
  }

  /** returns hw_types */
  @UseInterceptors(AdminGroupsInterceptor)
  @Get('v1/hw_types')
  async getHwTypes(@Query('active') active?: boolean): Promise<HwTypesResponseDTO> {
    let hw_types = active ? await this.configurationService.getHwTypes(active) : await this.configurationService.getHwTypes();

    return {
      statusCode: HttpStatus.OK,
      data: hw_types,
    };
  }

  /** returns subsystems */
  @Get('v1/subsystems')
  async getSubsystems(@Query('hw_type') hw_type?: string) {
    let subsystems = hw_type ? await this.configurationService.getSubsystems(hw_type) : await this.configurationService.getSubsystems();

    return {
      statusCode: HttpStatus.OK,
      data: subsystems,
    };
  }

  /** return email groups */
  @Get('v1/mail_groups')
  async getMailGroups(@Req() request: Request): Promise<MailGroupsResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    const mailGroups = await this.mailGroupService.getMailGroups(user.user_id, user.groups.map(g => g.group_id));
    return {
      statusCode: HttpStatus.OK,
      data: mailGroups.map(g => {
        return {
          mail_group_id: g.mail_group_id,
          label: g.label,
          mails: g.mails,
          group_id: g.group_id,
          user_id: g.user_id,
          username: g.created_by?.username,
          send_ok: g.send_ok,
          include_tags: g.include_tags,
          send_per_item: g.send_per_item,
        };
      }),
    };
  }

  /** create email group */
  @Post('v1/mail_groups')
  @UseGuards(UserModifyGuard)
  async createMailGroup(@Req() request: Request, @Body() mailGroup: CreateMailGroupDTO): Promise<MailGroupResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (mailGroup.group_id && user.groups.find(g => g.group_id === mailGroup.group_id) === undefined) {
      throw new ForbiddenException("You do not have permission to share a mail group with this user group.");
    }

    const createdMailGroup = await this.mailGroupService.saveMailGroup(mailGroup, user.user_id);
    if (createdMailGroup) {
      Audit.log(request, auditEventId.MAIL_GROUP_ADD, mailGroup.label, user.user_id);
      return {
        statusCode: HttpStatus.CREATED,
        message: 'mail group created',
        data: createdMailGroup,
      };
    } else {
      throw new XormonException(
        'error during mail group creation',
        HttpStatus.BAD_REQUEST
      );
    }
  }

  /** delete email group */
  @Delete('v1/mail_groups/:mail_group_id')
  @UseGuards(UserModifyGuard)
  async deleteMailGroup(@Req() request: Request, @Param('mail_group_id') mail_group_id: number): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    const mailGroupToDelete = await this.mailGroupService.getMailGroupById(mail_group_id);
    if (!(await this.mailGroupService.checkMailGroupOwner(mail_group_id, user.user_id, user.groups.map(g => g.group_id)))) {
      throw new ForbiddenException();
    }

    const deleted = await this.mailGroupService.deleteMailGroup(mail_group_id);
    if (deleted) {
      Audit.log(request, auditEventId.MAIL_GROUP_DELETE, mailGroupToDelete.label, user.user_id);
      return {
        statusCode: HttpStatus.OK,
        message: 'mail group deleted',
      };
    } else {
      throw new XormonException(
        'error during mail group deleting',
        HttpStatus.BAD_REQUEST
      );
    }
  }

  /** update email group */
  @Put('v1/mail_groups/:mail_group_id')
  @UseGuards(UserModifyGuard)
  async updateMailGroup(@Req() request: Request, @Param('mail_group_id') mail_group_id: number, @Body() mailGroup: MailGroup): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (!(await this.mailGroupService.checkMailGroupOwner(mail_group_id, user.user_id, user.groups.map(g => g.group_id)))) {
      throw new ForbiddenException();
    }

    const updated = await this.mailGroupService.updateMailGroup(mail_group_id, mailGroup);

    mailGroup.user_id = user.user_id;

    if (updated) {
      Audit.log(request, auditEventId.MAIL_GROUP_EDIT, mailGroup.label, user.user_id);
      return {
        statusCode: HttpStatus.OK,
        message: 'mail group updated',
      };
    } else {
      throw new XormonException(
        'error on mail group update',
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  /** return microserviceVariables */
  @Get('v1/microservices/variables')
  @UseGuards(AdminGuard)
  async getMicroserviceVariable(@Query("hw_type") hw_type?: string, @Query("hostcfg_id") hostcfg_id?: string): Promise<MicroserviceVariablesResponse> {

    if (hostcfg_id && hw_type) {
      throw new XormonException(
        'error only one query parameter needs to be specified',
        HttpStatus.BAD_REQUEST
      );
    }

    try {
      const microserviceVariables: MicroserviceVariablesDTO = {
        microserviceVariables: await this.microserviceVariablesService.getByTypeOrConfig(hw_type, hostcfg_id)
      };

      if (hw_type === "linux") {
        const jwt = require('jsonwebtoken');
        let token = await jwt.sign({ microservice: "linux" }, App.getSecret());

        microserviceVariables.microserviceVariables.push({
          key: 'token',
          value: token,
        });
      }

      return {
        statusCode: HttpStatus.OK,
        message: "succesfuly fetched microservice variable",
        data: microserviceVariables,
      };

    } catch (error) {
      throw new XormonException(
        'failed at fetching microservice variables',
        HttpStatus.BAD_REQUEST
      );

    }
  }

  /** create microserviceVariable */
  @Post('v1/microservices/variables')
  @UseGuards(AdminGuard)
  async createMicroserviceVariable(
    @Req() request: Request,
    @Body() createMicroserviceVariablesDTO: MicroserviceVariablesDTO
  ) {

    let microserviceVariables: MicroserviceVariableDTO[] = [];
    const auditLog = this.microserviceVariablesService.auditLog();

    for (const variable of createMicroserviceVariablesDTO.microserviceVariables) {
      if (!variable.key) {
        throw new XormonException(
          'error missing required field the key',
          HttpStatus.BAD_REQUEST
        );
      }
      if (!variable.value) {
        throw new XormonException(
          'error missing required field value in one of the values',
          HttpStatus.BAD_REQUEST
        );
      }

      if (variable.hostcfg_id && variable.hw_type) {
        throw new XormonException(
          'error both hostcfg_id and hw_type are specified in one of the values',
          HttpStatus.BAD_REQUEST
        );
      }
      try {
        const existsForKey = await this.microserviceVariablesService.checkIfKeyExistsForTypeOrConf(variable);
        if (existsForKey) {
          throw new XormonException(
            'error variable for specified key or key and configuration or key and hw_type already exists',
            HttpStatus.BAD_REQUEST
          );
        }
      } catch (error) {
        throw new XormonException(
          'error variable for specified key or key and configuration or key and hw_type already exists',
          HttpStatus.BAD_REQUEST
        );
      }

      try {
        const microserviceVariable = await this.microserviceVariablesService.createMicroserviceVariable(variable);
        microserviceVariables.push(microserviceVariable);

        Audit.log(
          request,
          auditEventId.VARIABLE_ADD,
          await auditLog(microserviceVariable)
        );

      } catch (error) {
        console.error(error);
        throw new XormonException(
          error,
          HttpStatus.INTERNAL_SERVER_ERROR
        );
      }
    }
    return {
      statusCode: HttpStatus.CREATED,
      message: `sucessfuly created microservice variable`,
      data: { microserviceVariables: microserviceVariables },
    };

  }

  /** delete microserviceVariable */
  @Delete('v1/microservices/variables')
  @UseGuards(AdminGuard)
  async deleteMicroserviceVariable(@Req() request: Request, @Body() deleteIds: { ids: string[]; }) {

    try {
      const variables = await this.microserviceVariablesService.getByIds(deleteIds.ids);
      const deleted = await this.microserviceVariablesService.deleteById(deleteIds.ids);
      const auditLog = this.microserviceVariablesService.auditLog();

      if (!deleted) {
        throw new XormonException(
          `error failed at deleting microservice variable`,
          HttpStatus.BAD_REQUEST
        );
      }

      for (const variable of variables) {
        Audit.log(
          request,
          auditEventId.VARIALBE_DELETE,
          await auditLog(variable)
        );
      }
    } catch (error) {
      console.error(error);
      if (error.statusCode) {
        throw new XormonException(
          `error failed at deleting microservice variables`,
          HttpStatus.BAD_REQUEST
        );
      }
      throw new XormonException(
        `error failed at deleting microservice variables`,
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }

    return {
      statusCode: HttpStatus.OK,
      message: `sucessfuly deleted microservice variables`,
    };
  }

  /** update microserviceVariable */
  @Put('v1/microservices/variables/:id')
  @UseGuards(AdminGuard)
  async updateMicroserviceVariable(@Req() request: Request, @Body() microserviceVariableDTO: MicroserviceVariableDTO, @Param("id") microservice_variables_id: string) {

    try {
      const exists = await this.microserviceVariablesService.findById(microservice_variables_id);
      if (!exists) {
        throw new XormonException(
          `error cannot update, microservice varialbe with id: ${microservice_variables_id} does not exist.`,
          HttpStatus.BAD_REQUEST
        );
      }

    } catch {
      throw new XormonException(
        `error cannot update, microservice varialbe with id: ${microservice_variables_id} does not exist.`,
        HttpStatus.BAD_REQUEST
      );
    }

    try {
      const updated = await this.microserviceVariablesService.updateMicroserviceVariable(microservice_variables_id, microserviceVariableDTO);
      if (updated) {
        if (updated.value !== microserviceVariableDTO.value || updated.key !== microserviceVariableDTO.key) {
          Audit.log(
            request,
            auditEventId.VARIABLE_UPDATE,
            await this.microserviceVariablesService.auditLog()(microserviceVariableDTO)
          );
        }
        return {
          statusCode: HttpStatus.OK,
          message: `sucessfuly updated microservice variable`,
          microserviceVariableDTO: microserviceVariableDTO
        };
      }
    } catch (error) {
      if (error.response && error.response.error === "key pair already exists") {
        throw new XormonException(
          `error failed at updating microservice variable with id: ${microservice_variables_id}, key already exists`,
          HttpStatus.BAD_REQUEST
        );
      }
      throw new XormonException(
        `error failed at updating microservice variable with id: ${microservice_variables_id}`,
        HttpStatus.BAD_REQUEST
      );
    }
    throw new XormonException(
      `error failed at updating microservice variable`,
      HttpStatus.BAD_REQUEST
    );
  }

  /** item group configuration properties */
  @Post('v1/props')
  @HttpCode(200)
  async itemGroupProperties(
    @Body() itemGroupConfigurationRequest: ItemGroupConfigurationRequest,
    @Query('type') type?: string,
  ): Promise<PropsResponseDTO> {

    return {
      statusCode: HttpStatus.OK,
      data: await ItemGroupWrapper.getPropertiesByData(itemGroupConfigurationRequest, itemGroupConfigurationRequest.subsystem, itemGroupConfigurationRequest.hw_type, itemGroupConfigurationRequest.class, type ?? undefined),
    };
  }

  /** item group configuration properties */
  @Post('v1/customtables')
  @HttpCode(200)
  async customTables(
    @Body() customTableConfigurationRequest: CustomTablesConfigurationRequest,
    @Query('type') type?: string,
  ): Promise<CustomTableResponseDTO> {
    const customTableDefinitions = MetricsWrapper.getCustomTableDefinitions(customTableConfigurationRequest.class as ClassKey, customTableConfigurationRequest.hw_type, customTableConfigurationRequest.subsystem);
    const tablenames: CustomTableDefinition[] = Object.keys(customTableDefinitions).map(table => ({ table: table, label: customTableDefinitions[table].label }));

    return {
      statusCode: HttpStatus.OK,
      data: tablenames,
    };
  }


  /** item group configuration properties */
  @Post('v1/customtables/:table/properties')
  @HttpCode(200)
  async customTables2(
    @Param('table') tablename: string,
    @Body() customTableConfigurationRequest: CustomTablesConfigurationRequest,
    @Query('type') type?: string,
  ): Promise<PropsResponseDTO> {

    const customTableDefinitions = MetricsWrapper.getCustomTableDefinitions(customTableConfigurationRequest.class as ClassKey, customTableConfigurationRequest.hw_type, customTableConfigurationRequest.subsystem);


    const tablenames: Property[] = customTableDefinitions[tablename].properties.map(property => {
      const label = property[Object.keys(property)[0]]?.label ? property[Object.keys(property)[0]].label : Object.keys(property)[0];
      return { property_name: Object.keys(property)[0], label: label };
    });;
    return {
      statusCode: HttpStatus.OK,
      data: tablenames,
    };
  }

  /** self monitoring */
  @Get('v1/monitoring')
  @HttpCode(200)
  async selfMonitoring(@Req() request: Request): Promise<PageResponseDTO> {

    const item = await getSelfMonitoringAgent();
    if (!item) {
      return {
        statusCode: HttpStatus.OK,
        data: {
          title: "Self monitoring",
          tabs: [{
            title: "Self monitoring",
            content: [{
              type: BOX_TYPE.TextBox,
              text: "No data found"
            } as TextBox]
          }]
        }
      };
    }
    let data = await (new LinuxServerPage(item.item_id, request)).getPage();
    data.menuContext = { hw_type: 'linux', type: 'server', item_id: item.item_id };
    let ndata = await (new TimescaledbSelfmonitoringPage('selfmonitdb')).getPage();
    data.tabs.push(...ndata.tabs);
    return {
      statusCode: HttpStatus.OK,
      data: data
    };
  }

  // @deprecated
  @Get('v1/events')
  async getConfigurationChanges(
    @Req() request: Request,
    @Query('start') start: number,
    @Query('end') end: number,
    @Query('item_ids') itemIdsString: string,
    @Query('hw_type') hwType: string,
    @Query('subsystem') subsystem: string,
    @Query('class') _class: string
  ): Promise<ConfigurationChangesDTO> {
    return await this.getTrackerEvents(request, start, end, itemIdsString, hwType, subsystem, _class, undefined);
  }

  @Get('v1/tracker/events')
  async getTrackerEvents(
    @Req() request: Request,
    @Query('start') start: number,
    @Query('end') end: number,
    @Query('item_ids') itemIdsString: string,
    @Query('hw_type') hwType: string,
    @Query('subsystem') subsystem: string,
    @Query('class') _class: string,
    @Query('filter_id') filterId: string,
  ): Promise<ConfigurationChangesDTO> {
    let itemIds: string[] = itemIdsString ? itemIdsString.split(",") : undefined;

    const data = filterId
      ? await this.configurationChangesService.getConfigurationChangesByFilter(request, filterId, start, end)
      : await this.configurationChangesService.getConfigurationChanges(request, itemIds, start, end, hwType, _class, subsystem);

    return {
      statusCode: HttpStatus.OK,
      data: data
    };
  }

  @Get('v1/tracker/filters')
  async getTrackerFilters(@Req() request: Request): Promise<ConfigurationChangeFiltersPreviewDTO> {
    const user = await User.getUserByRequest(request, true);

    return {
      statusCode: HttpStatus.OK,
      data: await this.configurationChangesService.getConfigurationChangeFilters(user.user_id, user.groups.map(group => group.group_id))
    };
  }

  @Get('v1/tracker/filter/:filter_id')
  async getTrackerFilter(@Req() request: Request, @Param('filter_id') filterId: string): Promise<ConfigurationChangeFilterDTO> {
    const user = await User.getUserByRequest(request, true);

    return {
      statusCode: HttpStatus.OK,
      data: await this.configurationChangesService.getConfigurationChangeFilter(filterId)
    };
  }

  @Post('v1/tracker/filters')
  @UseGuards(UserModifyGuard)
  async createTrackerFilter(@Req() request: Request, @Body() trackerFilter: SaveConfigurationChangeFilterRule): Promise<ConfigurationChangeFilterDTO> {
    const user = await User.getUserByRequest(request, true);

    try {
      const filterId = await this.configurationChangesService.saveConfigurationChangeFilter({ ...trackerFilter, user_id: user.user_id });
      Audit.log(request, auditEventId.CFG_TRACKER_FILTER_ADD, trackerFilter.label, user.user_id);
      return {
        statusCode: HttpStatus.CREATED,
        data: await this.configurationChangesService.getConfigurationChangeFilter(filterId)
      };
    } catch (e) {
      console.error(e);
      throw new XormonException("Failed to save Change Tracker filter", HttpStatus.BAD_REQUEST);
    }
  }

  @Put('v1/tracker/filter/:filter_id')
  @UseGuards(UserModifyGuard)
  async updateTrackerFilter(@Req() request: Request, @Param('filter_id') filterId: string, @Body() trackerFilter: SaveConfigurationChangeFilterRule): Promise<ConfigurationChangeFilterDTO> {
    const user = await User.getUserByRequest(request, true);

    const filter = await this.configurationChangesService.getConfigurationChangeFilter(filterId);
    if (filter.user_id !== user.user_id && !user.groups.map(group => group.group_id).includes(filter.group_id)) {
      throw new ForbiddenException();
    }

    try {
      const updatedFilterId = await this.configurationChangesService.updateConfigurationChangeFilter(filterId, { ...trackerFilter, user_id: user.user_id });
      Audit.log(request, auditEventId.CFG_TRACKER_FILTER_EDIT, trackerFilter.label, user.user_id);
      return {
        statusCode: HttpStatus.CREATED,
        data: await this.configurationChangesService.getConfigurationChangeFilter(updatedFilterId)
      };
    } catch (e) {
      console.error(e);
      throw new XormonException("Failed to update Change Tracker filter", HttpStatus.BAD_REQUEST);
    }
  }

  @Delete('v1/tracker/filter/:filter_id')
  @UseGuards(UserModifyGuard)
  async deleteTrackerFilter(@Req() request: Request, @Param('filter_id') filterId: string): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    const filter = await this.configurationChangesService.getConfigurationChangeFilter(filterId);
    if (filter.user_id !== user.user_id && !user.groups.map(group => group.group_id).includes(filter.group_id)) {
      throw new ForbiddenException();
    }

    try {
      await this.configurationChangesService.deleteConfigurationChangeFilter(filterId);
      Audit.log(request, auditEventId.CFG_TRACKER_FILTER_DELETE, filter.label, user.user_id);
      return {
        statusCode: HttpStatus.CREATED,
        message: "Successfully deleted"
      };
    } catch (e) {
      console.error(e);
      throw new XormonException("Failed to delete Change Tracker filter", HttpStatus.BAD_REQUEST);
    }
  }

  @Get('v1/tracker/info')
  getDetectionInfo() {
    const technologies = {
      Backup,
      Cloud,
      Container,
      Database,
      Lan,
      San,
      Storage,
      Virtualization,
      Tape,
    };

    function findDetectionPaths(obj, currentPath: string = '', paths: string[] = []): string[] {
      if (obj.hasOwnProperty('detection') && obj.detection === true) {
        paths.push(currentPath);
      }

      for (const key in obj) {
        if (obj.hasOwnProperty(key)) {
          const value = obj[key];
          const newPath = currentPath ? `${currentPath}.${key}` : key;

          if (typeof value === 'object' && value !== null) {
            findDetectionPaths(value, newPath, paths);
          }
        }
      }

      return paths;
    }

    function getTree(toParse) {
      const tree = {};

      for (const key in toParse) {
        tree[key] = {};
        for (const s of findDetectionPaths(toParse[key])) {
          const [hwType, subsystems, subsystem, configuration, config] = s.split(".");
          if ((subsystems !== "subsystems")
            || (configuration !== "configuration")) {
            throw new Error(`Wrong format - ${s}`);
          }
          const cl = tree[key];
          if (cl[hwType] === undefined) {
            cl[hwType] = {};
          }
          const ht = cl[hwType];
          if (ht[subsystem] === undefined) {
            ht[subsystem] = [];
          }
          ht[subsystem].push(config);
        }
      }

      return tree;
    }

    function getLabelTree(tree, source) {
      const ret = {};
      for (const key in tree) {
        ret[key] = {};
        for (const hwType in tree[key]) {
          const hwTypeLabel = source[key][hwType].label;
          ret[key][hwTypeLabel] = {};
          for (const subsystem in tree[key][hwType]) {
            const subsystemLabel = source[key][hwType].subsystems[subsystem].label;
            ret[key][hwTypeLabel][subsystemLabel] = [];
            for (const config of tree[key][hwType][subsystem]) {
              const configLabel = source[key][hwType].subsystems[subsystem].configuration[config].label;
              ret[key][hwTypeLabel][subsystemLabel].push(configLabel);
            }
          }
        }
      }
      return ret;
    }

    const toParse = {};
    for (const technology in technologies) {
      toParse[technology] = technologies[technology].technology;
    }

    const tree = getTree(toParse);

    const labelTree = getLabelTree(tree, toParse);

    return labelTree;
  }

  @Get("v1/task/queue/:task")
  async runTaskQueueJob(@Param("task") task: TaskTypes) {

    await this.configurationService.pushTaskToQueue(task);

    return {
      statusCode: HttpStatus.OK,
      message: `Task ${task} started`
    };

  }

  @Get("v1/proxy/table")
  async getProxyTable(): Promise<ProxySyncResponse> {
    const proxyTable = await this.configurationService.getProxySync();
    const version = App.getVersion();
    try {
      return {
        statusCode: HttpStatus.OK,
        data: proxyTable.map(item => ({
          ...item,
          version_tooltip: version !== item.version ? `Versions do not match: Current Version: ${version}, Remote Version: ${item.version}` : undefined,
        }))
      };
    } catch (error) {
      console.error(error);
      throw new XormonException(error, HttpStatus.INTERNAL_SERVER_ERROR, "Error while fetching proxy table");
    }
  }

  // Custom Links

  @Get('v1/custom-links')
  async getCustomLinksTest(): Promise<CustomLinksResponseDTO> {
    const allLinks = await this.configurationService.getAllLinks(null);
    return {
      statusCode: HttpStatus.OK,
      data: allLinks ? allLinks : [],
    };
  }

  @Get('v1/custom-links/colors')
  async getCustomLinkColors(): Promise<CustomLinkColorsResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await this.configurationService.getCustomLinkColors(),
    };
  }

  @Get('v1/custom-links/:item_id')
  async getCustomLinksByItem(@Param('item_id') itemId: string): Promise<CustomLinksByItemResponseDTO> {
    const itemLinks = await this.configurationService.getAllLinks(itemId);
    return {
      statusCode: HttpStatus.OK,
      data: itemLinks ? itemLinks : [],
    };
  }

  @Post('v1/custom-links/colors')
  @UseGuards(UserModifyGuard)
  async createCustomLinkColor(@Body() body: CreateCustomLinkColorDTO | CreateCustomLinkColorDTO[]): Promise<CustomLinkColorsResponseDTO> {
    const colors = Array.isArray(body) ? body : [body];
    if (colors.some(color => !color || typeof color !== 'object')) {
      throw new XormonException('Invalid request body, expected a color or an array of colors', HttpStatus.BAD_REQUEST);
    }
    return {
      statusCode: HttpStatus.CREATED,
      message: 'custom link colors created',
      data: await this.configurationService.createCustomLinkColors(colors),
    };
  }

  @Put('v1/custom-links/colors')
  @UseGuards(UserModifyGuard)
  async updateCustomLinkColors(@Body() body: UpdateCustomLinkColorDTO | UpdateCustomLinkColorDTO[]): Promise<CustomLinkColorsResponseDTO> {
    const colors = Array.isArray(body) ? body : [body];
    if (colors.some(color => !color || typeof color !== 'object')) {
      throw new XormonException('Invalid request body, expected a color or an array of colors', HttpStatus.BAD_REQUEST);
    }
    return {
      statusCode: HttpStatus.OK,
      message: 'custom link colors updated',
      data: await this.configurationService.updateCustomLinkColors(colors),
    };
  }


  @Delete('v1/custom-links/colors/:id')
  @UseGuards(UserModifyGuard)
  async deleteCustomLinkColor(@Param('id') id: string): Promise<CustomLinkColorResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      message: 'custom link color deleted',
      data: await this.configurationService.deleteCustomLinkColor(id),
    };
  }

  @Post('v1/custom-links')
  @UseGuards(UserModifyGuard)
  async createCustomLink(@Req() request: Request, @Body() body: CreateCustomLinkDTO | CreateCustomLinkDTO[]): Promise<CustomLinkResponseDTO | CustomLinksFlatResponseDTO> {
    if (Array.isArray(body)) {
      const data = await Promise.all(body.map(link => this.configurationService.createCustomLink(link)));
      Audit.log(request, auditEventId.CUSTOM_LINK_ADD, data.map(link => link.label).join(', '));
      return {
        statusCode: HttpStatus.CREATED,
        message: 'custom links created',
        data,
      };
    } else {
      throw new XormonException('Invalid request body, expected an array of custom links', HttpStatus.BAD_REQUEST);
    }
  }

  @Post('v1/custom-links/:item_id')
  @UseGuards(UserModifyGuard)
  async createOrReplaceCustomLinksByItem(
    @Req() request: Request,
    @Param('item_id') item_id: string,
    @Body() body: UpdateCustomLinkDTO | UpdateCustomLinkDTO[]
  ): Promise<CustomLinkResponseDTO | CustomLinksFlatResponseDTO> {
    if (Array.isArray(body)) {
      const links = body.map(({ id, ...rest }) => rest);
      const data = await this.configurationService.updateCustomLinksByItem(item_id, links);
      Audit.log(request, auditEventId.CUSTOM_LINK_EDIT, data.map(link => link.label).join(', '));
      return {
        statusCode: HttpStatus.OK,
        message: 'custom links replaced',
        data,
      };
    }

    const { id, ...rest } = body;
    const data = await this.configurationService.updateCustomLinksByItem(item_id, rest);
    Audit.log(request, auditEventId.CUSTOM_LINK_EDIT, data[0]?.label);
    return {
      statusCode: HttpStatus.OK,
      message: 'custom link replaced',
      data: data[0],
    };
  }

  @Put('v1/custom-links/:item_id')
  @UseGuards(UserModifyGuard)
  async updateCustomLinkByItem(
    @Req() request: Request,
    @Param('item_id') item_id: string,
    @Body() body: UpdateCustomLinkDTO | UpdateCustomLinkDTO[]
  ): Promise<CustomLinkResponseDTO | CustomLinksFlatResponseDTO> {
    if (Array.isArray(body)) {
      const links = body.map(({ id, ...rest }) => rest);
      const data = await this.configurationService.updateCustomLinksByItem(item_id, links);
      Audit.log(request, auditEventId.CUSTOM_LINK_EDIT, data.map(link => link.label).join(', '));
      return {
        statusCode: HttpStatus.OK,
        message: 'custom links replaced',
        data,
      };
    }

    const { id, ...rest } = body;
    const data = await this.configurationService.updateCustomLinksByItem(item_id, rest);
    Audit.log(request, auditEventId.CUSTOM_LINK_EDIT, data[0]?.label);
    return {
      statusCode: HttpStatus.OK,
      message: 'custom link replaced',
      data: data[0],
    };
  }

  @Put('v1/custom-links')
  @UseGuards(UserModifyGuard)
  async updateCustomLink(@Req() request: Request, @Body() body: UpdateCustomLinkDTO | UpdateCustomLinkDTO[]): Promise<CustomLinkResponseDTO | CustomLinksFlatResponseDTO> {
    const updateOne = async (link: UpdateCustomLinkDTO) => {
      const { id, ...rest } = link;
      if (!id) {
        throw new XormonException('Custom link id is required', HttpStatus.BAD_REQUEST);
      }

      return this.configurationService.updateCustomLink(id, rest);
    };

    if (Array.isArray(body)) {
      const data = await Promise.all(body.map(link => updateOne(link)));
      Audit.log(request, auditEventId.CUSTOM_LINK_EDIT, data.map(link => link.label).join(', '));
      return {
        statusCode: HttpStatus.OK,
        message: 'custom links updated',
        data,
      };
    }

    const data = await updateOne(body);
    Audit.log(request, auditEventId.CUSTOM_LINK_EDIT, data.label);

    return {
      statusCode: HttpStatus.OK,
      message: 'custom link updated',
      data,
    };
  }

  @Delete('v1/custom-links/:id')
  @UseGuards(UserModifyGuard)
  async deleteCustomLink(@Req() request: Request, @Param('id') id: string): Promise<CustomLinkResponseDTO> {
    const data = await this.configurationService.deleteCustomLink(id);
    Audit.log(request, auditEventId.CUSTOM_LINK_DELETE, data.label);
    return {
      statusCode: HttpStatus.OK,
      message: 'custom link deleted',
      data,
    };
  }
}
