import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { Body, Controller, HttpStatus, Post } from "@nestjs/common"
import { AixLog, OsagentLog } from '@xormon/common/log.dto';
import { LogService } from "./log.service";
import { XormonException } from "@xormon/exception/xormon.exception";

@Controller('api/log')
export class LogController {
  constructor(
    private readonly logService: LogService
  ) {}

  @Post('/aix')
  async logAix(@Body() logs: AixLog[]): Promise<BasicResponseDTO> {
    const cutoff = Date.now() - 12 * 60 * 60 * 1000;
    try {
        await this.logService.saveAixLogs(logs
            .filter(log => log.time * 1000 >= cutoff)
            .map(log => {
            return {
                ...log,
                time: new Date(log.time * 1000)
            }
        }));
    } catch(e) {
        console.error("[Log] [AIX] Error: " + e);
        throw new XormonException("Failed to save logs", HttpStatus.INTERNAL_SERVER_ERROR);
    }

    return {
      statusCode: HttpStatus.CREATED,
      message: "Log saved successfully"
    }
  }

  @Post('/')
  async log(@Body() logs: OsagentLog[]): Promise<BasicResponseDTO> {
    const cutoff = Date.now() - 12 * 60 * 60 * 1000;
    try {
      await this.logService.saveOsagentLogs(
        logs.filter(log => log.time * 1000 >= cutoff).map(log => ({
          log_id: null,
          item_id: log.item_id,
          time: new Date(log.time * 1000),
          message: log.message,
          severity: log.severity ?? '', // to avoid null issues
          metadata: log.metadata ?? null,
        }))
      );
    } catch (e) {
      console.error("[Log] Error: " + e);
      throw new XormonException("Failed to save logs", HttpStatus.INTERNAL_SERVER_ERROR);
    }

    return {
      statusCode: HttpStatus.CREATED,
      message: "Logs saved successfully"
    }
  }
}


