import { Body, Controller, Get, HttpException, HttpStatus, Param, Post, Query, Req, Res, StreamableFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { BasicResponseDTO, TextResponseDTO } from '@xormon/common/basicResponse.dto';
import { AixLog, LogRequest, LogsResponseDTO, UILog, AgentLogsRequest, AgentLogRowsResponseDTO, AixAgentLogRowsResponseDTO } from '@xormon/common/log.dto';
import { LogService } from './log.service';
import { createReadStream } from 'fs';
import { Dump } from '../configuration/Dump';
import { XormonException } from '@xormon/exception/xormon.exception';
import { Response } from 'express';
import { LoggerFactory } from './WinstonLogger';
import { Request } from 'express';
import { User } from '../users/User';
import { AdminGuard } from '@xormon/guard/admin.guard';
import { LogInterceptor } from '@xormon/interceptor/log.interceptor';

@ApiTags('Log')
@ApiBearerAuth()
@Controller('api/log')
export class LogController {
  constructor(private readonly logService: LogService) {}

  @Get('/')
  @UseInterceptors(LogInterceptor)
  async list(): Promise<LogsResponseDTO> {
    const logs = await this.logService.listLogs();

    return {
      statusCode: HttpStatus.OK,
      data: logs,
    };
  }

  @Post('v1/data')
  async data(@Req() request: Request, @Body() logRequest: AgentLogsRequest): Promise<AgentLogRowsResponseDTO> {
    const logs = await this.logService.getLogs(logRequest, request);
    return {
      statusCode: HttpStatus.OK,
      data: logs,
    };
  }

  @Post('v1/data/aix')
  async aixData(@Req() request: Request, @Body() logRequest: AgentLogsRequest): Promise<AixAgentLogRowsResponseDTO> {
    const logs = await this.logService.getAixAgentLogs(logRequest, request);
    return {
      statusCode: HttpStatus.OK,
      data: logs,
    };
  }

  @Post('/')
  @UseGuards(AdminGuard)
  async genLogs(@Res({ passthrough: true }) res: Response, @Req() request: Request, @Body() logRequest: LogRequest): Promise<StreamableFile> {
    let tarFile: string;
    const dump = new Dump(false, logRequest.compact ?? false, request);

    try {
      if (logRequest.sql) {
        await dump.sql(logRequest.sql).catch(e => {
          console.error("[Dump] [SQL] Error: " + e);
        });
      }
      await dump.generate();
      tarFile = await dump.gzip();
    } catch(e) {
      console.error("Failed to generate logs. Error: " + e);
      throw new XormonException("Failed to generate logs", HttpStatus.INTERNAL_SERVER_ERROR);
    }

    const file = createReadStream(tarFile);

    res.set({
      'Content-Type': 'application/x-tar',
      'Content-Disposition': `attachment; filename="logs.tar.gz"`,
    });
    res.on("finish", () => {
      try {
        const fs = require('fs');
        fs.rmSync(tarFile);
      } catch (error) {
        console.log(error);
      }
    })
    return new StreamableFile(file);
  }

  /** backend logs */
  @ApiQuery({ name: 'lines' })
  @Get('backend')
  @UseGuards(AdminGuard)
  async backendLogs(@Query() query): Promise<TextResponseDTO> {
    const logs = await this.logService.openLog('backend', query.lines);
    if (logs === null) {
      throw new HttpException(
        {
          statusCode: HttpStatus.NOT_FOUND,
          message: 'logs not found',
          error: 'logs not found',
        },
        HttpStatus.BAD_REQUEST
      );
    }
    return {
      statusCode: HttpStatus.OK,
      data: logs
    }
    //return this.logService.openLog('backend', query.lines);
  }

  /** alerting logs */
  @ApiQuery({ name: 'lines' })
  @Get('alerting')
  @UseGuards(AdminGuard)
  async alertingLogs(@Query() query): Promise<TextResponseDTO> {
    const logs = await this.logService.openLog('alerting', query.lines);
    if (logs === null) {
      throw new HttpException(
        {
          statusCode: HttpStatus.NOT_FOUND,
          message: 'logs not found',
          error: 'logs not found',
        },
        HttpStatus.BAD_REQUEST
      );
    }
    return {
      statusCode: HttpStatus.OK,
      data: logs
    }
  }

  @ApiQuery({ name: 'lines' })
  @Get(':file')
  @UseInterceptors(LogInterceptor)
  async getLogs(@Param('file') file: string, @Query() query): Promise<TextResponseDTO> {
    const logs = await this.logService.openLog(file, query.lines);
    if (logs === null) {
      throw new HttpException(
        {
          statusCode: HttpStatus.NOT_FOUND,
          message: 'logs not found',
          error: 'logs not found',
        },
        HttpStatus.BAD_REQUEST
      );
    }
    return {
      statusCode: HttpStatus.OK,
      data: logs
    }
  }

  /** microservices logs */
  @ApiQuery({ name: 'lines' })
  @Get('microservice/:microservice')
  @UseGuards(AdminGuard)
  async microserviceLogs(@Param('microservice') microservice: string, @Query() query): Promise<TextResponseDTO> {
    const logs = await this.logService.openLog(microservice, query.lines);
    if (logs === null) {
      throw new HttpException(
        {
          statusCode: HttpStatus.NOT_FOUND,
          message: 'logs not found',
          error: 'logs not found',
        },
        HttpStatus.BAD_REQUEST
      );
    }
    return {
      statusCode: HttpStatus.OK,
      data: logs
    }
  }

  @Post('/ui')
  async logUI(@Req() request: Request, @Body() log: UILog): Promise<BasicResponseDTO> {

    const user = await User.getUserByRequest(request);

    const logger = LoggerFactory('ui');
    if (typeof log.log === 'object') {
      logger.log(log.level, `${user ? '[' + user.username + ']' : ''} ${JSON.stringify(log.log, null, 2)}`);
    } else {
      logger.log(log.level, `${user ? '[' + user.username + ']' : ''} ${log.log}`)
    }
    logger.close();

    return {
      statusCode: HttpStatus.CREATED,
      message: "Log saved successfully"
    }
  }
}
