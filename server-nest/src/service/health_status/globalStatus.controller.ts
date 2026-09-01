import { Controller, Get, HttpStatus, Param, Post, Req, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  Count,
  CountDTO,
  HealthStatusSeverityDTO,
  HostcfgStatus,
  HostcfgStatusDTO,
  StatusHostCfgBase,
} from '@xormon/common/healthStatus.dto';
import { HostCfg } from '@xormon/entity/hostcfg.entity';
import { Request } from 'express';
import { HealthStatusService } from './healthStatus.service';
import { HealthStatusInterceptor } from '@xormon/interceptor/healthStatus.interceptor';
import { DeviceStatusBody, HealthStatus } from '../menu/menu/HealthStatus';
import { Status } from '@xormon/entity/healthStatus.entity';

@ApiTags('Global Status')
@ApiBearerAuth()
@Controller('api/global_status')
export class HealthStatusController {
  constructor(private readonly healthStatusService: HealthStatusService) { }

  @Get('v1/count')
  async getHealthStatusCount(@Req() request: Request): Promise<CountDTO> {
    let deviceStatuses: DeviceStatusBody[] = await (new HealthStatus().setAcl(request)).getGlobalStatus(undefined, undefined, undefined);
    const count: Count = {
      bell: 0,
      error: 0,
      warning: 0,
      unknown: 0,
      ok: 0,
      ignored: 0,
      data: 0,
      connection: 0,
    };

    for (const device of deviceStatuses) {
      for (const state in Status) {
        let addState = 0;
        for (const statusType of ['health', 'connection', 'data']) {
          if (addState === 1) {
            break;
          }
          addState = device[statusType] == Status[state] ? 1 : 0;
        }
        count[Status[state]] += addState;
      }
    }
    count.bell = count.error;

    return {
      statusCode: HttpStatus.OK,
      data: count,
    };
  }

  @Get('v1/health/severity/:severity')
  async getHealthStatusSpecificSeverity(@Req() request: Request, @Param('severity') severity?: string): Promise<HealthStatusSeverityDTO> {
    severity = severity.toUpperCase();

    let deviceStatuses: DeviceStatusBody[] = await (new HealthStatus().setAcl(request)).getGlobalStatus(undefined, undefined, undefined);

    let nStatus: StatusHostCfgBase[] = [];
    for (const device of deviceStatuses) {

      const baseStatus: StatusHostCfgBase = {
        types: [],
        class: device.class,
        hw_type: device.hwType,
        hw_type_label: device.hwTypeLabel,
        label: device.name,
        status: device.health,
        item_id: device.id,
        updatedAt: device.healthUpdatedAt ? device.healthUpdatedAt.getTime() : 0,
        note: device.reason,
        ignored: device.ignored,
        ignore_reason: device.ignore_reason,
        url: device.url.toString(),
      };
      for (const statusType of ['Health', 'Connection', 'Data']) {
        if (device[statusType.toLowerCase()].toString().toUpperCase() === severity) {
          baseStatus.types.push(statusType);
        }
      }

      if (baseStatus.types.length > 0) {
        nStatus.push(baseStatus);
      }
    }

    nStatus = nStatus.sort((a, b) => (a.updatedAt > b.updatedAt ? -1 : 1));

    return {
      statusCode: HttpStatus.OK,
      data: [{ status: severity, count: nStatus.length, devices: nStatus }],
    };
  }

  @Get('v1/status/:type')
  @UseInterceptors(HealthStatusInterceptor)
  async getDataStatus(@Req() request: Request,
    @Param('type') type: "data" | "connection"): Promise<HostcfgStatusDTO> {

    const name = (type === "data" || type === "connection") ? type.charAt(0).toUpperCase() + type.slice(1) : type;

    let wholeStatus: HostcfgStatus = {
      name: name,
      count: 0,
      devices: []
    };

    if (name !== "Data" && name !== "Connection") {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: "Unknown parameter",
        error: "Unknown parameter",
        data: wholeStatus,
      };
    }

    //const user = await User.getUserByRequest(request, true);
    //const groupIds = user ? user.groups.map(group => group.group_id) : [];
    //if(groupIds !== undefined && await ACLCheck.getHwTypeStatus(groupIds, hostcfg_entity.hw_type) !== ITEM_STATUS.granted){
    //  continue;
    //}
    const hostcfgs: HostCfg[] = await this.healthStatusService.getHostCfgStatus(false);

    for (const hostcfg_entity of hostcfgs) {
      const entityStatus = this.healthStatusService.getStatus(hostcfg_entity, type);
      //TODO: use this after development
      //if(entityStatus.status === Status.ERROR){
      //  wholeStatus.count++;
      //  wholeStatus.devices.push(entityStatus);
      //}
      wholeStatus.count += entityStatus.status === Status.ERROR ? 1 : 0;
      wholeStatus.devices.push(entityStatus);
    }

    return {
      statusCode: HttpStatus.OK,
      data: wholeStatus,
    };
  }
}