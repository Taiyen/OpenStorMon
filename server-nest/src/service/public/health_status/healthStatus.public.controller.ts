import { Controller, Get, HttpStatus, Param, UseInterceptors } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  HealthStatusSeverity,
  HealthStatusSeverityDTO,
} from '@xormon/common/healthStatus.dto';
import { Status } from '@xormon/entity/healthStatus.entity';
import { HostCfg } from '@xormon/entity/hostcfg.entity';
import { HealthStatusInterceptor } from '@xormon/interceptor/healthStatus.interceptor';
import { HealthStatusService } from '@xormon/service/health_status/healthStatus.service';

@ApiTags('PublicHealthStatus')
@Controller('api/public/v1/health_status')
export class HealthStatusPublicController {
  constructor(private readonly healthStatusService: HealthStatusService) { }

  @Get('/')
  @UseInterceptors(HealthStatusInterceptor)
  async getHealthStatus(): Promise<HealthStatusSeverityDTO> {
    let hostcfgs: HostCfg[] = await this.healthStatusService.getHostsCfg(undefined);
    let hsSever:HealthStatusSeverity[] = [];

    let healthStatusHostCfg = (await this.healthStatusService.getDeviceHS(hostcfgs, undefined)).filter(hscfg => hscfg.status);
    let nStatus = {...Status};
    //let nStatus = JSON.parse(JSON.stringify(Status));
    for (const health of healthStatusHostCfg) {
      let upperStatus = health.status.toString().toUpperCase();
      if(health.ignored){
        upperStatus = "IGNORED";
      }
      if (upperStatus in nStatus){
        if(!Array.isArray(nStatus[upperStatus])){
          nStatus[upperStatus] = [];
        }
        nStatus[upperStatus].push(health);
      }
    }
    for (const stat in nStatus) {
      let cleanArray = [];
      if(!Array.isArray(nStatus[stat])){
        nStatus[stat] = cleanArray;
      }
      cleanArray = nStatus[stat].sort((a, b) => (a.updatedAt > b.updatedAt ? -1 : 1));

      hsSever.push({status:stat, count:cleanArray.length, devices: cleanArray });
    }

    return {
      statusCode: HttpStatus.OK,
      data: hsSever,
    };
  }
  
  @Get('/:severity')
  @UseInterceptors(HealthStatusInterceptor)
  async getHealthStatusSpecificSeverity(@Param('severity') severity?: string): Promise<HealthStatusSeverityDTO> {
    severity = severity.toUpperCase();
    let ignored = undefined;
    if(severity === "IGNORED"){
      ignored = true;
    }

    let hostcfgs: HostCfg[] = await this.healthStatusService.getHostsCfg(ignored);
    let hsSever:HealthStatusSeverity[] = [];
    let healthStatusHostCfg = (await this.healthStatusService.getDeviceHS(hostcfgs, ignored === undefined ? Status[severity] : undefined)).filter(hscfg => hscfg.status);
    let nStatus = [];
    for (const health of healthStatusHostCfg) {
      let upperStatus = health.status.toString().toUpperCase();
      if(health.ignored){
        upperStatus = "IGNORED";
      }
      if (upperStatus === severity){
        nStatus.push(health);
      }
    }

    nStatus = nStatus.sort((a, b) => (a.updatedAt > b.updatedAt ? -1 : 1));

    hsSever.push({status:severity, count: nStatus.length, devices: nStatus });
    return {
      statusCode: HttpStatus.OK,
      data: hsSever,
    };
  }
}