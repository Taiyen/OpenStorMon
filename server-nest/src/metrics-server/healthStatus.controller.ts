import { Controller, Post, Body, HttpStatus, HttpException, Logger } from '@nestjs/common';
import { BasicResponseDTO } from '@xormon/common/basicResponse.dto';
import { HealthStatusService, IHostcfgStatus } from './healthStatus.service';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { HealthStatus, Status, StatusType } from '@xormon/entity/healthStatus.entity';
import { XormonException } from '@xormon/exception/xormon.exception';
import { App } from '@xormon/service/configuration/App';
import { PM2 } from '@xormon/service/configuration/PM2';
import { TaskTypes } from '@xormon/common/constants/taskQueue.constants';

@ApiTags('Health Status Metrics Server')
@ApiBearerAuth()
@Controller('api/health_status')
export class HealthStatusController {
  private logger = new Logger(HealthStatusController.name);
  constructor(private readonly healthStatusService: HealthStatusService) { }

  /** save health status */

  @Post('v1/store')
  async saveHealthStatus(@Body() healthStatus: HealthStatus[]): Promise<BasicResponseDTO> {
    // check last health status
    // await AlertTask.checkLastHealthStatus(healthStatus);
    const isDebug = await App.isDebug();
    let inserted = 0;
    const normalized = healthStatus.map(hs => {
      return {
        ...hs,
        type: hs.type ? hs.type : StatusType.HEALTH,
        data: hs.data ? hs.data : null,
        updatedAt: new Date()
      }
    });
    let silenced = new Set<string>();
    try {
      const insertedKeys = await this.healthStatusService.upsertHealthStatus(normalized);
      inserted = normalized.length;
      // Brand-new SAN ports that are already bad get a silent baseline instead of alerting on
      silenced = await this.healthStatusService.baselineFirstSeenSanPorts(insertedKeys, normalized);
    } catch (e) {
      this.logger.error("[saveHealthStatus] Error: " + e);
      if (e.message.includes("FK_99e3a748292ea5203b62e0b69b6")) {
        this.logger.error(e.detail); // item_id relation
      }
      if (isDebug) {
        this.logger.error("[saveHealthStatus] Input: " + JSON.stringify(healthStatus, null, 2));
      }

      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'an error occurred while saving health status',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const taskPayload = healthStatus.map(hs => {
      return {
        ...hs,
        type: hs.type ? hs.type : StatusType.HEALTH,
        data: hs.data ? hs.data : null,
      }
    }).filter(hs => !silenced.has(hs.item_id + hs.type));

    PM2.sendMessage('tasks-server', {
      action: "insert-task",
      taskType: TaskTypes.HEALT_STATUS,
      taskPayload,
      number_of_items: taskPayload.length
    });

    return {
      statusCode: HttpStatus.OK,
      message: 'saved ' + inserted + ' items',
    };
  }

  @Post(['v1/datatest', 'v1/conntest'])
  async saveStatus(@Body() hostcfgStatus: IHostcfgStatus): Promise<BasicResponseDTO> {
    let healthstatus: HealthStatus[] = [];

    if (hostcfgStatus.connection !== undefined) {
      if (hostcfgStatus.hwType) {
        await this.healthStatusService.propagateParents(hostcfgStatus, StatusType.CONNECTION);
      }
      healthstatus.push({
        item_id: hostcfgStatus.hostcfg_id,
        type: StatusType.CONNECTION,
        status: hostcfgStatus.connection ? Status.OK : Status.ERROR,
        data: hostcfgStatus.message,
      });
    }

    if (hostcfgStatus.data !== undefined) {
      if (hostcfgStatus.hwType && hostcfgStatus.hwType == "power") {
        await this.healthStatusService.propagateParents(hostcfgStatus, StatusType.DATA);
      }
      healthstatus.push({
        item_id: hostcfgStatus.hostcfg_id,
        type: StatusType.DATA,
        status: hostcfgStatus.data === -1 ? Status.UNKNOWN : (hostcfgStatus.data ? Status.OK : Status.ERROR),
        data: hostcfgStatus.message,
      } as HealthStatus);
    }

    const saved = await this.saveHealthStatus(healthstatus);
    if (!saved) {
      throw new XormonException("An error occurred while saving the hostcfg status", HttpStatus.BAD_REQUEST);
    }

    return {
      statusCode: HttpStatus.CREATED,
      message: "Successfully saved status"
    };
  }

}