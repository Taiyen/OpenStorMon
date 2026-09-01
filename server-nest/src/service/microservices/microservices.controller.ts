import { Body, Controller, Delete, Get, HttpStatus, Param, Patch, Post, Put, Query, Req, Res, UseGuards } from '@nestjs/common';
import { AdminGuard } from '@xormon/guard/admin.guard';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BackendServiceResponseDTO, BackendServicesResponseDTO } from '@xormon/common/backendResponse.dto';
import { BasicResponseDTO } from '@xormon/common/basicResponse.dto';
import { MicroserviceJobsResponseDTO } from '@xormon/common/microserviceJob.dto';
import { MicroserviceRequestDTO } from '@xormon/common/microserviceRequest.dto';
import { MicroserviceJobIntervalDTO } from '@xormon/common/microserviceJobInterval.dto'
import { IConnectionTestResult, MicroserviceChangeStateResponseDTO, MicroserviceResponseDTO } from '@xormon/common/microserviceResponse.dto';
import { XormonException } from '@xormon/exception/xormon.exception';
import { Response } from 'express';
import { Microservice } from './Microservice';
import { MicroserviceJobIntervalService } from './microserviceJobInterval.service';
import { MicroservicesService } from './microservices.service';
import { MicroserviceDataDTO } from '@xormon/common/microserviceData.dto';
import { MicroserviceDataService } from './microserviceData.service';
import { Audit } from '../configuration/Audit';
import { User } from '../users/User';
import { auditEventId } from '@xormon/entity/auditEvent.entity';
import { Request } from 'express';

@ApiTags('Microservices')
@ApiBearerAuth()
@Controller('api/microservices')
@UseGuards(AdminGuard)
export class MicroservicesController {

  constructor(
    private readonly microservicesService: MicroservicesService,
    private configService: ConfigService,
    private microserviceJobsIntervalService: MicroserviceJobIntervalService,
    private readonly microserviceData: MicroserviceDataService,
  ) { }

  /** list all microservices */
  @Get('/')
  async listMicroservices(): Promise<BackendServicesResponseDTO> {
    const services = await this.microservicesService.getServices();

    return {
      statusCode: HttpStatus.OK,
      data: services
    }
  }

  /** register microservice */
  @Post('/')
  async registerMicroservice(
    @Body() microservice: MicroserviceRequestDTO
  ): Promise<BasicResponseDTO> {
    const registered = await this.microservicesService.registerService(microservice);

    if (registered) {
      return {
        statusCode: HttpStatus.CREATED,
        message: "Service successfully registered"
      }
    } else {
      throw new XormonException("Error occurred while registering the microservice", HttpStatus.BAD_GATEWAY)
    }
  }

  /** delete microservice */
  @Delete('/:microservice')
  async deleteMicroservice(
    @Res({ passthrough: true }) res: Response,
    @Param('microservice') microservice: string
  ): Promise<BasicResponseDTO> {
    let deleted = await this.microservicesService.deleteMicroservice(microservice);
    if (deleted) {
      return {
        statusCode: HttpStatus.OK,
        message: 'Microservice successfully deleted',
      };
    } else {
      throw new XormonException('Microservice has not been deleted', HttpStatus.BAD_REQUEST);
    }
  }

  /** desribe microservice */
  @Get('/:microservice')
  async describeMicroservice(
    @Param('microservice') microservice: string
  ): Promise<BackendServiceResponseDTO> {
    const ms = await this.microservicesService.describeService(microservice);

    if (ms) {
      return {
        statusCode: HttpStatus.OK,
        data: ms
      }
    } else {
      throw new XormonException('Error occured', HttpStatus.BAD_REQUEST);
    }
  }

  /** get microservice data */
  @Get('/:microservice/data/:hostcfg_id')
  async getMicroserviceData(
    @Param('microservice') microservice: string,
    @Param('hostcfg_id') hostcfg_id: string
  ): Promise<BasicResponseDTO> {
    const data = await this.microserviceData.getMicroserviceData(microservice, hostcfg_id);
    if (!data) {
      throw new XormonException('data not found', HttpStatus.NOT_FOUND);
    }

    return {
      statusCode: HttpStatus.OK,
      data: data.value
    }
  }

  /** store microservice data */
  @Put('/:microservice/data')
  async storeMicroserviceData(
    @Param('microservice') microservice: string,
    @Body() data: MicroserviceDataDTO
  ): Promise<BasicResponseDTO> {
    const store = await this.microserviceData.saveMicroserviceData(data);
    if (store === false) {
      throw new XormonException('an error occurred while saving data', HttpStatus.BAD_REQUEST);
    }

    return {
      statusCode: HttpStatus.CREATED,
      message: 'microservice data stored'
    }
  }

  /** microservice jobs */
  @Get('/:microservice/jobs')
  async microserviceJobs(
    @Param('microservice') microservice: string
  ) {
    const jobs = await this.microservicesService.getMicroserviceJobs(microservice);

    return {
      statusCode: HttpStatus.OK,
      data: jobs
    }
  }

  /** microservice jobs history*/
  @Get('/:microservice/jobs/history')
  async microserviceJobsHistory(
    @Param('microservice') microservice: string
  ): Promise<MicroserviceJobsResponseDTO> {
    const jobs = await this.microservicesService.getMicroserviceJobsHistory(microservice);

    return {
      statusCode: HttpStatus.OK,
      data: jobs.map(job => {
        return {
          job: job.job,
          identification: job.identification,
          status: job.status,
          pid: job.pid,
          start: job.start,
          end: job.end
        }
      })
    }
  }

  /** reset microservice job interval */
  @Get(':microservice/job/:job/reset')
  async resetMicroserviceJobInterval(
    @Param("microservice") microservice: string,
    @Param("job") job: string
  ) {

    if (!microservice || !job) {
      throw new XormonException(
        `Missing parameters`,
        HttpStatus.BAD_REQUEST
      );
    }

    let reset: boolean = false;
    try {

      for (let microserviceJob of Microservice.jobs()) {
        if (microserviceJob.microservice === microservice && microserviceJob.job === job) {
          reset = await this.microserviceJobsIntervalService.resetInterval(microserviceJob);
          break;
        }
      }

    } catch (error) {
      throw new XormonException(
        `Failed at resetting job interval for microservice: ${microservice} and specific job: ${job}`,
        HttpStatus.BAD_REQUEST
      );
    }

    if (!reset) {
      throw new XormonException(
        `Failed at resetting job interval for microservice: ${microservice} and specific job: ${job}`,
        HttpStatus.BAD_REQUEST
      );
    }

    return {
      statusCode: HttpStatus.OK,
      message: `Successfuly resetted job interval for microservice: ${microservice} and job: ${job}`
    };
  }

  /** update microservice job interval */
  @Put(':microservice/job/:job')
  async updateMicroserviceJobInterval(
    @Body() microserviceJobIntervalDTO: MicroserviceJobIntervalDTO,
    @Param("microservice") microservice: string,
    @Param("job") job: string
  ) {

    let updated = await this.microserviceJobsIntervalService.updateInterval(microservice, job, microserviceJobIntervalDTO.interval);

    if (!updated) {
      throw new XormonException(
        `Failed at updating job interval for microservice: ${microservice} and job: ${job}`,
        HttpStatus.BAD_REQUEST
      );
    }

    return {
      statusCode: HttpStatus.OK,
      message: `Successfuly updated job interval for microservice: ${microservice} and job: ${job}`
    };
  }

  // /** microservice metrics */
  // @Get('/:microservice/metrics')
  // async metricsMicroservice(
  //   @Res({ passthrough: true }) res: Response,
  //   @Param('microservice') microservice: string,
  //   @Query('start') start?: number,
  //   @Query('end') end?: number
  // ) {
  //   const namespace = this.configService.get<string>('UUID_NAMESPACE');
  //   const now = new Date();
  //   const end_time = end ? new Date(end * 1000) : new Date(now.getTime() - now.getTimezoneOffset() * 60 * 1000);
  //   const start_time = start ? new Date(start * 1000) : new Date(end_time.getTime() - 3600000);
  //   const item_id = uuidv5(microservice, namespace);
  //   const service_metrics = ['cpu_percent', 'memory_byte'];

  //   let items = [];
  //   for (let m = 0; m < service_metrics.length; m++) {
  //     let itemTimeserieObj = {};
  //     let metrics = await this.microservicesService.getMetricsGapFill(
  //       item_id,
  //       service_metrics[m],
  //       start_time.toISOString(),
  //       end_time.toISOString(),
  //       1,
  //       'avg'
  //     );
  //     for (let i = 0; i < metrics.length; i++) {
  //       itemTimeserieObj[this.microservicesService.toIso(metrics[i].newtime)] = metrics[i].value;
  //     }

  //     let metricItem: TimeserieItem = {
  //       metadata: {
  //         name: microservice,
  //         metric: service_metrics[m],
  //       },
  //       timeserie: itemTimeserieObj,
  //     };

  //     items.push(metricItem);
  //   }

  //   return {
  //     statusCode: HttpStatus.OK,
  //     data: items,
  //   };
  // }

  /** start microservice */
  @Patch('/:microservice/start')
  async startMicroservice(
    @Req() request: Request,
    @Param('microservice') microservice: string
  ): Promise<MicroserviceChangeStateResponseDTO> {
    const data = await this.microservicesService.startService(microservice, true);

    if (data) {
      Audit.log(
        request,
        auditEventId.MICROSERVICE_START,
        data.label
      );
      return {
        statusCode: HttpStatus.OK,
        data: data
      }
    } else {
      throw new XormonException('Error occured', HttpStatus.BAD_REQUEST);
    }
  }

  /** stop microservice */
  @Patch('/:microservice/stop')
  async stopMicroservice(
    @Req() request: Request,
    @Param('microservice') microservice: string
  ): Promise<MicroserviceChangeStateResponseDTO> {
    let data = await this.microservicesService.stopService(microservice, true);

    if (data) {
      Audit.log(
        request,
        auditEventId.MICROSERVICE_STOP,
        data.label
      );
      return {
        statusCode: HttpStatus.OK,
        message: "Service stopped successfully",
        data: data
      }
    } else {
      throw new XormonException('Error occured', HttpStatus.BAD_REQUEST);
    }
  }

  /** restart microservice */
  @Patch('/:microservice/restart')
  async restartMicroservice(
    @Res({ passthrough: true }) res: Response,
    @Param('microservice') microservice: string
  ): Promise<BasicResponseDTO> {
    const restarted = await this.microservicesService.restartService(microservice);

    if (restarted) {
      return {
        statusCode: HttpStatus.OK,
        message: "Service restarted successfully"
      }
    } else {
      throw new XormonException('Error occured', HttpStatus.BAD_REQUEST);
    }
  }

  /** apitest /datatest to microservice */
  @Post('/:microservice/test')
  async testkMicroservice(
    @Param('microservice') microservice: string,
    @Body() data,
    @Query('hostcfg_id') hostcfg_id?: number
  ): Promise<MicroserviceResponseDTO> {
    if (hostcfg_id) {
      let cfg = await this.microservicesService.getCfg(hostcfg_id);
      if (!cfg) {
        throw new XormonException("Hostcfg does not exist", HttpStatus.NOT_FOUND);
      }
      if (cfg.data) {
        data = cfg.data;
        data['hostcfg_id'] = cfg.hostcfg_id;
        data['hostalias'] = cfg.label;
      }
    }

    const returned = await this.microservicesService.sendTask(microservice.toLowerCase(), 'test', data) as IConnectionTestResult;

    return {
      statusCode: HttpStatus.OK,
      data: returned
    }

  }

  /** send task to microservice */
  @Post('/:microservice/:task')
  async taskMicroservice(
    @Param('microservice') microservice: string,
    @Param('task') task: string,
    @Body() data: {} = {},
    @Query('hostcfg_id') hostcfg_id?: string
  ): Promise<MicroserviceResponseDTO> {
    if (hostcfg_id) {
      let cfg = await this.microservicesService.getCfg(hostcfg_id);
      if (!cfg) {
        throw new XormonException("Hostcfg does not exist", HttpStatus.NOT_FOUND);
      }
      if (cfg.data) {
        data = cfg.data;
        data['hostcfg_id'] = cfg.hostcfg_id;
        data['hostalias'] = cfg.label;
      } else {
        throw new XormonException("Invalid host configuration data", HttpStatus.NOT_FOUND);
      }
    } else if (Object.keys(data).length === 0) {
      throw new XormonException("No data provided", HttpStatus.BAD_REQUEST);
    }

    const returned = await this.microservicesService.sendTask(microservice.toLowerCase(), task, data, ['namespaces', 'projects', 'regions'].includes(task)) as IConnectionTestResult;

    return {
      statusCode: HttpStatus.OK,
      data: returned
    }
  }
}

