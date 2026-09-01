import { Body, Controller, Delete, Get, HttpStatus, Param, ParseBoolPipe, Post, Put, Query, Req, UseGuards } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { BasicResponseDTO } from "@xormon/common/basicResponse.dto";
import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";
import { HostCfgDTO, HostCfgResponseDTO, HostCfgsDefinitionResponseDTO, HostCfgsResponseDTO } from "@xormon/common/hostCfgResponse.dto";
import { VendorModelsResponseDTO, VendorsWithModelsResponseDTO } from "@xormon/common/vendor.dto";
import { License } from "@xormon/config/License";
import { getDataSource } from "@xormon/config/dataSource";
import { auditEventId } from "@xormon/entity/auditEvent.entity";
import { HwType } from "@xormon/entity/hwType.entity";
import { User } from '@xormon/service/users/User';
import { XormonException } from "@xormon/exception/xormon.exception";
import { AdminRolesGuard } from "@xormon/guard/adminRoles.guard";
import { Audit } from "@xormon/service/configuration/Audit";
import { Item } from "@xormon/service/configuration/Item";
import { ConfigurationService } from "@xormon/service/configuration/configuration.service";
import { HostCfgService } from "@xormon/service/configuration/hostCfg.service";
import { VendorService } from "@xormon/service/vendor/vendor.service";
import { Request } from 'express';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { UserModifyGuard } from '@xormon/guard/userModify.guard';

@ApiTags('PublicHostcfg')
@Controller('api/public/v1/hostcfg')
export class HostcfgPublicController {
  constructor(
    private readonly hostCfgService: HostCfgService,
    private readonly configurationService: ConfigurationService,
    private readonly vendorService: VendorService,
  ) { }

  /** returns hostcfg */
  @UseGuards(AdminRolesGuard)
  @Get('/')
  async getHostCfg(@Query('class') _class?: string, @Query('hw_type') hw_type?: string): Promise<HostCfgsResponseDTO> {
    let hostcfg = await this.hostCfgService.getHostCfgData(_class, hw_type);

    return {
      statusCode: HttpStatus.OK,
      data: (await License.checkHostcfgLimits(hostcfg))
        .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' })
        )
    };
  }

  @Get('/definitions')
  async getHostCfgDefinitions(@Req() request: Request): Promise<HostCfgsDefinitionResponseDTO> {
    const HostcfgDefinitions = this.hostCfgService.getHostcfgDefinition();

    const groups = (await User.getUserByRequest(request, true)).groups.map((group) => group.group_id);
    if (groups.includes(1)) {
      return {
        statusCode: HttpStatus.OK,
        data: HostcfgDefinitions,
      };
    }

    const hw_types = await ACLCheck.getManagedHwTypes(groups);

    const ret: any = {};
    for (const hw_type of hw_types) {
      ret[hw_type] = HostcfgDefinitions[hw_type];
    }

    return {
      statusCode: HttpStatus.OK,
      data: ret,
    };
  }

  @Get('/vendors')
  async getVendors(
    @Query('class') className?: string,
    @Query('include_models', new ParseBoolPipe({ optional: true })) includeModels?: boolean,
  ): Promise<VendorsWithModelsResponseDTO> {
    const data = await this.vendorService.getVendors(className, includeModels);
    return { statusCode: HttpStatus.OK, data };
  }

  @Get('/vendors/models')
  async getModelsByClass(@Query('class') className: string): Promise<VendorModelsResponseDTO> {
    const data = await this.vendorService.getModelsByClass(className);
    return { statusCode: HttpStatus.OK, data };
  }

  @Get('/vendors/:vendor_key/models')
  async getModels(@Param('vendor_key') vendorKey: string, @Query('class') className?: string): Promise<VendorModelsResponseDTO> {
    console.log("get models for vendor", vendorKey, "and class", className);
    const data = await this.vendorService.getModels(vendorKey, className);
    return { statusCode: HttpStatus.OK, data };
  }

  @Get('/definitions/:hw_type')
  async getHostCfgDefinitionsHwType(@Req() request: Request, @Param("hw_type") hwType: string): Promise<HostCfgsDefinitionResponseDTO> {
    const groups = (await User.getUserByRequest(request, true)).groups.map((group) => group.group_id);
    if (!groups.includes(1)) {
      const hw_types = await ACLCheck.getManagedHwTypes(groups);
      if (!hw_types.has(hwType)) {
        throw new XormonException("User not device manager for hw type", HttpStatus.FORBIDDEN);
      }
    }

    const HostcfgDefinitions = this.hostCfgService.getHostcfgDefinition(hwType as HwTypeKey);

    return {
      statusCode: HttpStatus.OK,
      data: HostcfgDefinitions
    };
  }

  /** save hostcfg */
  @UseGuards(AdminRolesGuard)
  @Post('/')
  async saveHostCfg(@Req() request: Request, @Body() hostcfg: HostCfgDTO, @Query('source') source?: string): Promise<HostCfgResponseDTO> {

    if (!hostcfg.vendor_key) {
      throw new XormonException("vendor_key is required", HttpStatus.BAD_REQUEST);
    }
    if (!hostcfg.model_key) {
      throw new XormonException("model_key is required", HttpStatus.BAD_REQUEST);
    }

    const hwType = await getDataSource().getRepository(HwType).findOneBy({ hw_type: hostcfg.hw_type });
    const technology = ['san', 'storage'].includes(hwType.class)
      ? hwType.class
      : hwType.hw_type;
    if (!(await License.checkTechnology(technology, true))) {
      throw new XormonException("You do not have an active API license for the given technology", HttpStatus.PAYMENT_REQUIRED);
    }

    const { custom_links, ...hostcfgData } = hostcfg;
    const saved = await this.hostCfgService.saveHostcfgData(hostcfgData, source);

    if (saved.hostcfg_id && custom_links) {
      await this.configurationService.updateCustomLinksByHostcfg(saved.hostcfg_id, custom_links);
    }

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

  /** update hostcfg */
  @UseGuards(AdminRolesGuard)
  @Put('/:hostcfg_id')
  async updateHostCfg(@Req() request: Request, @Param('hostcfg_id') hostcfg_id: string, @Body() hostcfg: Partial<HostCfgDTO>): Promise<BasicResponseDTO> {
    const oldHostcfg = await this.hostCfgService.getHostCfg(hostcfg_id);
    if (!oldHostcfg || !hostcfg_id) {
      throw new XormonException("Hostcfg to update not found", HttpStatus.NOT_FOUND);
    }

    const groups = (await User.getUserByRequest(request, true)).groups.map((group) => group.group_id);
    if ((await ACLCheck.filterHostcfg(groups, [oldHostcfg])).length < 1) {
      throw new XormonException("User not device manager for hostcfg", HttpStatus.FORBIDDEN);
    }

    const hwType = await getDataSource().getRepository(HwType).findOneBy({ hw_type: oldHostcfg.hw_type });
    const technology = ['san', 'storage'].includes(hwType.class)
      ? hwType.class
      : hwType.hw_type;
    if (!(await License.checkTechnology(technology, true))) {
      throw new XormonException("You do not have an active API license for the given technology", HttpStatus.PAYMENT_REQUIRED);
    }

    hostcfg.hw_type = hwType.hw_type;

    const { custom_links, ...hostcfgData } = hostcfg;
    const [updated, old] = await this.hostCfgService.updateHostcfgData(hostcfg_id, hostcfgData);

    if (updated && custom_links) {
      await this.configurationService.updateCustomLinksByHostcfg(hostcfg_id, custom_links);
    }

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
  @UseGuards(UserModifyGuard)
  @Delete('/:hostcfg_id')
  async deleteHostCfg(@Req() request: Request, @Param('hostcfg_id') hostcfg_id: string): Promise<BasicResponseDTO> {
    // TODO share code from configuration controller?
    let hostcfg = await this.hostCfgService.getHostCfg(hostcfg_id);
    if (!hostcfg || !hostcfg_id) {
      throw new XormonException("Hostcfg not found", HttpStatus.NOT_FOUND);
    }

    const groups = (await User.getUserByRequest(request, true)).groups.map((group) => group.group_id);
    if ((await ACLCheck.filterHostcfg(groups, [hostcfg])).length < 1) {
      throw new XormonException("User not device manager for hostcfg", HttpStatus.FORBIDDEN);
    }

    const hwType = await getDataSource().getRepository(HwType).findOneBy({ hw_type: hostcfg.hw_type });
    const technology = ['san', 'storage'].includes(hwType.class)
      ? hwType.class
      : hwType.hw_type;
    if (!(await License.checkTechnology(technology, true))) {
      throw new XormonException("You do not have an active API license for the given technology", HttpStatus.PAYMENT_REQUIRED);
    }

    let deleted = undefined;
    try {
      await Item.removeDeviceInfo([hostcfg_id], true);
      deleted = await this.hostCfgService.deleteHostCfg(hostcfg);

    } catch (e) {
      throw new XormonException("An error occurred while deleting hostcfg", HttpStatus.INTERNAL_SERVER_ERROR);
    }

    if (deleted) {
      // audit
      Audit.log(
        request,
        auditEventId.HOSTCFG_DELETE,
        hostcfg.label + ' [' + hostcfg.hw_type + ']'
      );

      return {
        statusCode: HttpStatus.OK,
        message: 'deleted ' + hostcfg.label,
      };
    } else {
      throw new XormonException("An error occurred while deleting hostcfg", HttpStatus.BAD_REQUEST);
    }
  }
}