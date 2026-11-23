import { Controller, Get, HttpStatus, Param, Query, UseInterceptors } from '@nestjs/common';
import { ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import * as Joi from 'joi';
import {
  PublicHealthDevice,
  PublicHealthSeverity,
  PublicHealthStatusDTO,
} from './health-status.public.dto';
import { STATUS } from '@const/healthStatus.constants';
import { Status } from '@entity/healthStatus.entity';
import { HostCfg } from '@entity/hostcfg.entity';
import { XormonException } from '@xormon/exception/xormon.exception';
import { HealthStatusInterceptor } from '@xormon/interceptor/healthStatus.interceptor';
import { JoiValidationPipe } from '@xormon/pipe/joiValidation.pipe';
import { HealthStatusService } from '@xormon/service/health_status/healthStatus.service';
import { getStatusDefinitions } from '@xormon/service/metrics/Definitions';
import { PublicHealthFilters, filterPublicHealthRows, withSubsystem } from './health-rows';

const FILTER_QUERY_SCHEMA = Joi.object({
  hw_type: Joi.string().optional(),
  item_id: Joi.string().optional(),
}).unknown(true).optional();

function severityOf(device: PublicHealthDevice): string {
  return device.ignored ? 'IGNORED' : device.status.toString().toUpperCase();
}

function newestFirst(devices: PublicHealthDevice[]): PublicHealthDevice[] {
  return devices.sort((a, b) => (a.updatedAt > b.updatedAt ? -1 : 1));
}

const STORED: string[] = Object.values(Status);
const UI_NAMES: Record<string, string> = STATUS;

// A stored state by its own name or by its UI name in STATUS, where CRITICAL is error; undefined for anything else.
function statusKeyOf(asked: string): string | undefined {
  const word = String(asked ?? '').toLowerCase();
  const value = STORED.includes(word) ? word : UI_NAMES[word.toUpperCase()];
  return Object.keys(Status).find((key) => Status[key] === value);
}

const KNOWN_SEVERITIES = [
  ...STORED,
  ...Object.entries(UI_NAMES).filter(([name, value]) => STORED.includes(value) && name.toLowerCase() !== value)
    .map(([name, value]) => `${name.toLowerCase()} (${value})`),
].join(', ');

@ApiTags('PublicHealthStatus')
@Controller('api/public/v1/health_status')
export class HealthStatusPublicController {
  constructor(private readonly healthStatusService: HealthStatusService) { }

  @ApiQuery({ name: 'hw_type', required: false })
  @ApiQuery({ name: 'item_id', required: false })
  @ApiResponse({ status: HttpStatus.OK, type: PublicHealthStatusDTO })
  @Get('/')
  @UseInterceptors(HealthStatusInterceptor)
  async getHealthStatus(
    @Query(new JoiValidationPipe(FILTER_QUERY_SCHEMA)) query: PublicHealthFilters = {},
  ): Promise<PublicHealthStatusDTO> {
    const hostcfgs: HostCfg[] = await this.healthStatusService.getHostsCfg(undefined);
    const devices = await this.readDevices(hostcfgs, undefined, query);

    const hsSever: PublicHealthSeverity[] = [];
    for (const stat of Object.keys(Status)) {
      const bucket = newestFirst(devices.filter((device) => severityOf(device) === stat));
      hsSever.push({ status: stat, count: bucket.length, devices: bucket });
    }

    return {
      statusCode: HttpStatus.OK,
      data: hsSever,
    };
  }

  @ApiParam({ name: 'severity', description: `One of ${KNOWN_SEVERITIES}, case aside` })
  @ApiQuery({ name: 'hw_type', required: false })
  @ApiQuery({ name: 'item_id', required: false })
  @ApiResponse({ status: HttpStatus.OK, type: PublicHealthStatusDTO })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'A severity NG does not know' })
  @Get('/:severity')
  @UseInterceptors(HealthStatusInterceptor)
  async getHealthStatusSpecificSeverity(
    @Param('severity') severity: string,
    @Query(new JoiValidationPipe(FILTER_QUERY_SCHEMA)) query: PublicHealthFilters = {},
  ): Promise<PublicHealthStatusDTO> {
    severity = statusKeyOf(severity);
    if (!severity) {
      throw new XormonException(`Unknown health severity; use one of ${KNOWN_SEVERITIES}`, HttpStatus.BAD_REQUEST);
    }
    const ignored = severity === 'IGNORED' ? true : undefined;

    const hostcfgs: HostCfg[] = await this.healthStatusService.getHostsCfg(ignored);
    const devices = await this.readDevices(hostcfgs, ignored === undefined ? Status[severity] : undefined, query);
    const bucket = newestFirst(devices.filter((device) => severityOf(device) === severity));

    return {
      statusCode: HttpStatus.OK,
      data: [{ status: severity, count: bucket.length, devices: bucket }],
    };
  }

  // A device without a computed status is left out, as it always was.
  private async readDevices(hostcfgs: HostCfg[], byStatus: Status, filters: PublicHealthFilters): Promise<PublicHealthDevice[]> {
    const definitions = getStatusDefinitions();
    const rows = (await this.healthStatusService.getDeviceHS(hostcfgs, byStatus)).filter((hscfg) => hscfg.status);
    const devices = withSubsystem(
      rows,
      hostcfgs,
      (hwType) => (hwType && definitions[hwType] ? definitions[hwType].explicit : undefined),
    );
    return filterPublicHealthRows(devices, filters || {});
  }
}
