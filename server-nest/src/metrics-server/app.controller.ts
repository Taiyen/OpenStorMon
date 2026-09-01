import { Body, Controller, Get, HttpException, HttpStatus, Post, Query, Req, Res } from '@nestjs/common';
import { BasicResponseDTO } from '@xormon/common/basicResponse.dto';
import { MetricsBodyDTO } from '@xormon/dto/metricsBody.dto';
import { AppService } from './app.service';
import { Response } from 'express';
import rawbody from 'raw-body';
import { MetricSimpleItem } from '@xormon/service/metrics/Metric';
import { XormonException } from '@xormon/exception/xormon.exception';

@Controller('api/metrics')
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Post('v1/data/store')
  async saveMetrics(
    @Res({ passthrough: true }) res: Response,
    @Body() data,
    @Query('hw_type') hw_type?: string,
    @Query('subsystem') subsystem?: string
  ): Promise<BasicResponseDTO> {
    const metrics = [];

    //for each item
    for (const item in data) {
      //for each time in item
      for (const time in data[item]) {
        let datetime = new Date(parseInt(time) * 1000).toISOString();
        for (const metric of data[item][time]) {
          if (!data[item][time][time][metric] || data[item][time][metric].length == 0) {
            delete data[item][time][metric];
          }
        }

        let metric: MetricsBodyDTO = {
          time: datetime,
          item_id: item,
          data: data[item][time],
        };

        metrics.push(metric);
      }
    }

    let inserted = 0;
    if (hw_type && subsystem) {
      inserted = await this.appService.saveMetrics(metrics, hw_type, subsystem);
    } else {
      inserted = await this.appService.saveMetrics(metrics);
    }

    res.status(HttpStatus.CREATED);
    return {
      statusCode: HttpStatus.CREATED,
      message: 'saved ' + inserted + ' rows',
    };
  }

  /** stores metrics data from JSON format */
  @Post('v3/data/store')
  async saveMetrics2(@Res({ passthrough: true }) res: Response, @Body() data): Promise<BasicResponseDTO> {
    let metrics = [];
    let inserted = 0;

    //for each item
    for (const hwType in data) {
      for (const subsystem in data[hwType]) {
        for (const item_id in data[hwType][subsystem]) {
          for (const time in data[hwType][subsystem][item_id]) {
            for (const metric in data[hwType][subsystem][item_id][time]) {
              if (
                data[hwType][subsystem][item_id][time][metric] === undefined ||
                data[hwType][subsystem][item_id][time][metric] === null ||
                data[hwType][subsystem][item_id][time][metric].length == 0
              ) {
                delete data[hwType][subsystem][item_id][time][metric];
              }
            }
            let metric: MetricsBodyDTO = {
              time: new Date(parseInt(time) * 1000).toISOString(),
              item_id: item_id,
              data: data[hwType][subsystem][item_id][time],
            };
            metrics.push(metric);
          }
        }
        inserted += await this.appService.saveMetrics(metrics, hwType, subsystem);
        metrics = [];
      }
    }

    res.status(HttpStatus.CREATED);
    return {
      statusCode: HttpStatus.CREATED,
      message: 'saved ' + inserted + ' rows',
    };
  }

  /** stores metrics data from CSV format */
  @Post('v2/data/store')
  async saveMetricsCSV(@Req() req, @Query('hw_type') hw_type?: string, @Query('subsystem') subsystem?: string): Promise<BasicResponseDTO> {
    if (req.readable) {
      let metrics: MetricsBodyDTO[] = [];

      let raw: Buffer;
      try {
        raw = await rawbody(req);
      } catch(e) {
        throw new XormonException("Unable to process incoming data", HttpStatus.BAD_REQUEST)
      }

      //console.log(raw);
      const csv = raw.toString().trim().split('\n');
      const legend = csv[0].split(';');

      for (let i = 1; i < csv.length; i++) {
        if (csv[i].charAt(0) == " ") {
          csv[i] = csv[i].substring(1);
        }
        const sublines = csv[i].split('|');
        if (sublines.length >= 2) {
          const m_line = csv[i].split(';');
          const item_id = m_line[0];
          for (let sub_index = 0; sub_index < sublines.length; sub_index++) {
            const subline = sublines[sub_index];
            const line = subline.split(';');
            const l_offset = sub_index == 0 ? 0 : 1;
            const d_offset = sub_index == 0 ? 1 : 0;
            const datetime = new Date(parseInt(line[d_offset]) * 1000).toISOString();
            let data: MetricSimpleItem = {};
            for (let x = 1 + d_offset; x < line.length; x++) {
              if (!legend[x + l_offset] || legend[x + l_offset].length === 0) {
                continue;
              }
              let value = line[x] && line[x].length >= 1 ? this.appService.checkValue(line[x]) : null;
              if (value) {
                data[legend[x + l_offset]] = value;
              }
            }
            if (Object.keys(data).length >= 1) {
              let metric: MetricsBodyDTO = {
                time: datetime,
                item_id: item_id,
                data: data,
              };
              metrics.push(metric);
            }
          }
        } else {
          const line = csv[i].split(';');
          const datetime = new Date(parseInt(line[1]) * 1000).toISOString();
          let data: MetricSimpleItem = {};
          for (let x = 2; x < line.length; x++) {
            if (!legend[x] || legend[x].length === 0) {
              continue;
            }
            let value = line[x] ? this.appService.checkValue(line[x]) : null;
            if (value) {
              data[legend[x]] = value;
            }
          }
          if (Object.keys(data).length >= 1) {
            let metric: MetricsBodyDTO = {
              time: datetime,
              item_id: line[0],
              data: data,
            };
            metrics.push(metric);
          }
        }
      }
      //console.log(metrics);
      let inserted = 0;
      if (hw_type && subsystem) {
        inserted = await this.appService.saveMetrics(metrics, hw_type, subsystem);
      } else {
        inserted = await this.appService.saveMetrics(metrics);
      }
      return {
        statusCode: HttpStatus.CREATED,
        message: 'saved ' + inserted + ' rows',
      };
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  @Get("v1/info")
  async getInfo(): Promise<BasicResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      message: "Metrics server is up and running"
    }
  }
}
