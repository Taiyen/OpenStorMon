import { Body, Controller, Delete, ForbiddenException, Get, HttpException, HttpStatus, Param, Post, Put, Query, Req, Res, StreamableFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { UserModifyGuard } from '@xormon/guard/userModify.guard';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IMetric, Item } from '@xormon/common/architecture.dto';
import { BasicResponseDTO } from '@xormon/common/basicResponse.dto';
import { EXPORT_FORMAT, EXPORT_TYPE } from '@xormon/common/constants/exporter.constants';
import {
  ExportCapacityRequestDTO,
  ExportConfigurationRequestDTO,
  ExportFormat, ExportMappingRequestDTO, ExportMetricsRequestDTO, ExportTimeseriesRequestDTO,
  ExportTopRequestDTO,
  ExportValuesRequestDTO,
  ExporterDetailResponseDTO, ExporterHistoryResponseDTO,
  SaveExport
} from '@xormon/common/exporter.dto';
import { Metric } from '@xormon/service/metrics/Metric';
import { Request, Response } from 'express';
import { CustomGroupService } from '../custom_group/custom_group.service';
import { User } from '../users/User';
import { Exporter } from './Exporter';
import { ExporterFormatter } from './ExporterFormatter';
import { ExporterService } from './exporter.service';
import { ItemGroupWrapper } from '../custom_group/ItemGroupWrapper';
import { CustomGroupWrapper } from '../custom_group/CustomGroupWrapper';
import { License } from '@xormon/config/License';
import { XormonException } from '@xormon/exception/xormon.exception';
import { Item as ItemClass } from "../configuration/Item";
import { ItemGroupWithLabels } from '@xormon/common/customGroup.dto';
import { AdminGroupsInterceptor } from '@xormon/interceptor/adminGroups.interceptor';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Readable } from 'stream';
import { Audit } from '@xormon/service/configuration/Audit';
import { auditEventId } from '@xormon/entity/auditEvent.entity';
import { Settings } from '../configuration/Settings';

interface MetricItems {
  [item_id: string]: {
    [time: number]: number;
  };
}

const typeHeaderMap: { [key in ExportFormat]: { [key: string]: string; } } = {
  "json": {
    "Content-Type": "application/json",
    "Content-Disposition": "attachment; filename=cfg_table.json"
  },
  "csv": {
    "Content-Type": "text/csv",
    "Content-Disposition": "attachment; filename=cfg_table.csv"
  },
  "xlsx": {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": "attachment; filename=cfg_table.xlsx"
  }
};

@ApiTags('Exporter')
@ApiBearerAuth()
@Controller('api/exporter')
export class ExporterController {
  constructor(
    private readonly exporterService: ExporterService,
    private readonly customGroupService: CustomGroupService
  ) { }

  /**
   * Returns exports history
   * @returns exports history
   */
  @Get('v1/exports')
  async exports(@Req() request: Request): Promise<ExporterHistoryResponseDTO> {
    const user = await User.getUserByRequest(request);

    const exports = await this.exporterService.getExports(user.user_id);
    return {
      statusCode: HttpStatus.OK,
      data: exports.map((hist) => {
        return {
          export_id: hist.export_id,
          label: hist.label,
          format: hist.format,
          type: hist.type,
          last_run: hist.last_run,
          recurrence: hist.recurrence,
          created: hist.created.toISOString(),
        };
      }),
    };
  }

  /**
   * Save new export
   * @returns output of export
   */
  @Post('v1/exports')
  @UseGuards(UserModifyGuard)
  async saveExport(@Req() request: Request, @Res() res: Response, @Body() exporter: SaveExport) {
    const user = await User.getUserByRequest(request);

    const isFree = !(await License.hasAnyValid());
    const exports = await this.exporterService.getExports(user.user_id);
    if (isFree) {
      if (exports.length >= 1) {
        throw new XormonException("You can only have 1 export in free version", HttpStatus.PAYMENT_REQUIRED);
      }
    }

    const technology = exporter.hw_type
      ? exporter.hw_type
      : exporter.class
        ? exporter.class
        : undefined;

    if (technology && !(await License.checkTechnology(technology)) && exports.length >= 1) {
      throw new XormonException("You do not have an active license for the given technology", HttpStatus.PAYMENT_REQUIRED);
    }

    if (exporter.data === null || exporter.data === undefined) {
      exporter.data = {};
    }

    const saved = await this.exporterService.saveExport(exporter, undefined, user.user_id);

    if (saved) {
      //audit
      Audit.log(request, auditEventId.EXPORT_ADD, exporter.label, user.user_id);
    }

    if (exporter.recurrence) {
      res.send({
        statusCode: HttpStatus.CREATED,
        message: 'exporter successfully saved',
      });
    } else {
      const savedWithRelations = await this.exporterService.getExport(saved.export_id);

      let items: Item[] = [];
      if (savedWithRelations.item_group_id) {
        items = await ItemGroupWrapper.getItems(savedWithRelations.item_group_id, 'export');
      }

      if (exporter.type === EXPORT_TYPE.timeseries) {
        return await this.timeseries(request, res, {
          ...savedWithRelations.data,
          uuids: items ? items.map(item => item.item_id) : undefined
        } as ExportTimeseriesRequestDTO, exporter.format);
      } else if (exporter.type === EXPORT_TYPE.mapping) {
        return await this.mapping(request, res, exporter, exporter.format);
      } else if (exporter.type === EXPORT_TYPE.configuration) {
        return await this.configuration(request, res, {
          ...exporter,
          properties: (exporter.data as ExportConfigurationRequestDTO).properties,
          uuids: items ? items.map(item => item.item_id) : undefined
        }, exporter.format);
      } else {
        throw new HttpException(
          {
            statusCode: HttpStatus.BAD_REQUEST,
            message: 'bad request',
            error: 'bad request',
          },
          HttpStatus.BAD_REQUEST
        );
      }
    }
  }

  /**
   * Update export
   */
  @Put('v1/exports/:export_id')
  @UseGuards(UserModifyGuard)
  async updateExport(@Req() request: Request, @Param('export_id') export_id: string, @Body() exporter: SaveExport): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request);

    if (!await this.exporterService.checkExportOwner(export_id, user.user_id)) {
      throw new ForbiddenException();
    }
    const saved = await this.exporterService.saveExport(exporter, export_id, user.user_id);
    if (saved) {
      //audit
      Audit.log(request, auditEventId.EXPORT_EDIT, exporter.label, user.user_id);
    }
    return {
      statusCode: HttpStatus.CREATED,
      message: 'exporter successfully updated',
    };
  }

  /**
   * Delete export by id
   * @param export_id export id
   */
  @Delete('v1/exports/:export_id')
  @UseGuards(UserModifyGuard)
  async deleteExport(@Req() request: Request, @Param('export_id') export_id: string): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request);

    if (!await this.exporterService.checkExportOwner(export_id, user.user_id)) {
      throw new ForbiddenException();
    }

    const exportObject = await this.exporterService.getExport(export_id);
    const deleted = await this.exporterService.deleteExport(export_id);
    if (deleted) {

      //audit
      Audit.log(request, auditEventId.EXPORT_DELETE, exportObject.label, user.user_id);

      return {
        statusCode: HttpStatus.OK,
        message: 'exporter successfully deleted',
      };
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'Error occurred while deleting the export',
          error: 'Export not deleted',
        },
        HttpStatus.BAD_REQUEST
      );
    }
  }

  /**
   * Run the export
   * @returns output of export
   */
  @Get('v1/exports/:export_id')
  async export(@Req() request: Request, @Res() res: Response, @Param('export_id') export_id?: string) {
    const user = await User.getUserByRequest(request);

    if (!await this.exporterService.checkExportOwner(export_id, user.user_id)) {
      throw new ForbiddenException();
    }

    const detail = await this.exporterService.getExport(export_id);
    if (!detail) {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'Export not found',
          error: 'Export not found',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    let items: Item[] = undefined;
    if (detail.item_group_id) {
      items = await ItemGroupWrapper.getItems(detail.item_group_id, 'export');
    } else if (detail.custom_group_id) {
      items = await CustomGroupWrapper.getItems(detail.custom_group_id);
    }

    switch (detail.type) {
      case EXPORT_TYPE.timeseries: {
        const data = detail.data as ExportTimeseriesRequestDTO;

        if (detail.recurrence) {
          const interval = Exporter.getTimeseriesInterval(data, detail.recurrence.freq);
          if (interval.start && interval.end) {
            data.start = interval.start;
            data.end = interval.end;
          }
        }

        await this.exporterService.saveUsedTime(export_id);

        return await this.timeseries(request, res, {
          ...detail.data,
          uuids: items ? items.map(item => item.item_id) : undefined
        } as ExportTimeseriesRequestDTO, detail.format);
      }
      case EXPORT_TYPE.mapping: {
        await this.exporterService.saveUsedTime(export_id);

        return await this.mapping(request, res, {
          ...detail.data,
          uuids: items ? items.map(item => item.item_id) : undefined,
          subsystem: detail.subsystem
        }, detail.format);
      }
      case EXPORT_TYPE.configuration: {
        await this.exporterService.saveUsedTime(export_id);

        return await this.configuration(request, res, {
          ...detail.data,
          uuids: items ? items.map(item => item.item_id) : undefined
        }, detail.format);
      }
    }

    throw new HttpException(
      {
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'bad request',
        error: 'bad request',
      },
      HttpStatus.BAD_REQUEST
    );
  }

  /**
  * Returns export detail
  * @returns export detail
  */
  @Get('v1/exports/:export_id/detail')
  async exportDetail(@Req() request: Request, @Param('export_id') export_id?: string): Promise<ExporterDetailResponseDTO> {
    const user = await User.getUserByRequest(request);

    if (!await this.exporterService.checkExportOwner(export_id, user.user_id)) {
      throw new ForbiddenException();
    }

    const detail = await this.exporterService.getExport(export_id, true);
    if (!detail) {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'export not found',
          error: 'export not found',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    return {
      statusCode: HttpStatus.OK,
      data: {
        export_id: detail.export_id,
        label: detail.label,
        format: detail.format,
        type: detail.type,
        class: detail.class,
        hw_type: detail.hw_type,
        subsystem: detail.subsystem,
        data: detail.data,
        recurrence: detail.recurrence,
        last_run: detail.last_run ? detail.last_run : null,
        custom_group_id: detail.custom_group_id ? detail.custom_group_id : null,
        ...ItemGroupWrapper.formatItemGroup<ItemGroupWithLabels>(detail._item_group)
      },
    };
  }

  /**
   * Export timeseries data
   */
  @Post('v1/timeseries')
  async timeseries(@Req() request: Request, @Res() res: Response, @Body() exportRequest: ExportTimeseriesRequestDTO, @Query('format') format?: ExportFormat) {
    if (!Exporter.isValid(exportRequest)) {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'filter is missing',
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const exportData = await Exporter.timeseries(exportRequest, request);

    //if (!exportData || exportData.items.length === 0) {
    //  throw new HttpException(
    //    {
    //      statusCode: HttpStatus.BAD_REQUEST,
    //      message: 'no items found',
    //      error: 'bad request',
    //    },
    //    HttpStatus.BAD_REQUEST
    //  );
    //}
    const user = await User.getUserByRequest(request);

    const valuesSeparator = user.configuration && user.configuration.csvSeparator ? user.configuration?.csvSeparator : undefined;
    const decimalSeparator = user.configuration && user.configuration.decimalSeparator ? user.configuration?.decimalSeparator : undefined;
    const formatter = new ExporterFormatter(exportData);
    formatter.setStartEnd({ start: exportRequest.start, end: exportRequest.end });
    if (valuesSeparator) {
      formatter.setValuesSeparator(valuesSeparator);
    }
    if (decimalSeparator) {
      formatter.setDecimalSeparator(decimalSeparator);
    }
    return await formatter.exportTimeseriesToResponse(format, res, exportRequest.values);
  }

  /**
 * Export timeseries data
 */
  @Post('v1/mapping')
  async mapping(@Req() request: Request, @Res() res: Response, @Body() exportRequest: ExportMappingRequestDTO, @Query('format') format?: ExportFormat) {
    const data = await Exporter.mapping(exportRequest, request, format, res);
    if (format !== 'xlsx') {
      res.send(data);
    }
  }

  @Post('v1/metrics')
  async metrics(@Res() res: Response, @Body() request: ExportMetricsRequestDTO, @Query('format') format?: ExportFormat) {
    if (!request.hw_type || !request.subsystem) {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'some parameters is missing',
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }
    let metrics: IMetric[] = [];
    const rows = await Metric.getMetrics(request.hw_type, request.subsystem);
    for (const row of rows) {
      metrics.push({
        label: row.label,
        metric: row.metric,
        unit: row.unit,
        shortcut: row.shortcut
      });
    }
    if (!format || format === EXPORT_FORMAT.json) {
      res.send(metrics);
    } else if (format === EXPORT_FORMAT.csv) {
      let response = 'label;metric;unit;\n';

      for (const metric of metrics) {
        response += metric.label + ';' + metric.metric + ";" + metric.unit + ";\n";
      }

      res.send(response);
    } else if (format === EXPORT_FORMAT.xlsx) {
      const ExcelJS = require('exceljs');
      const workbook = new ExcelJS.Workbook();

      const sheet = workbook.addWorksheet("Export");

      let header = ['label', 'metric', 'unit'];
      sheet.addRow(header);

      for (const metric of metrics) {
        let row = [metric.label, metric.metric, metric.unit];
        sheet.addRow(row);
      }

      const fileName = 'export.xlsx';
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename=' + fileName);
      await workbook.xlsx.write(res);
      res.end();
    } else {
      res.send(null);
    }
  }

  @Post('v1/configuration')
  async configuration(@Req() request: Request, @Res() res: Response, @Body() exportRequest: ExportConfigurationRequestDTO, @Query('format') format?: ExportFormat) {
    const data = await Exporter.configuration(exportRequest, request, format, res);
    if (format !== 'xlsx') {
      res.send(data);
    }
  }

  @Post('v1/capacity')
  async capacity(@Req() request: Request, @Res() res: Response, @Body() exportRequest: ExportCapacityRequestDTO, @Query('format') format?: ExportFormat) {
    const data = await Exporter.capacity(exportRequest, request, format, res);
    if (format !== 'xlsx') {
      res.send(data);
    }
  }

  @Post('v1/values')
  async values(@Req() request: Request, @Res() res, @Body() exportRequest: ExportValuesRequestDTO, @Query('format') format?: ExportFormat) {
    let data;

    switch (format) {
      case EXPORT_FORMAT.json:
        data = await Exporter.valuesToJson(exportRequest, request);
        break;
      case EXPORT_FORMAT.csv:
        data = await Exporter.valuesToCsv(exportRequest, request);
        break;
      case EXPORT_FORMAT.xlsx:
        data = await Exporter.valuesToXlsx(exportRequest, request, res);
        return;
      default:
        data = await Exporter.valuesToCsv(exportRequest, request);
        break;
    }
    res.send(data);
  }

  @Post('v1/alerting')
  async alerting(@Param('format') format?: ExportFormat) { }

  /**
   * Export TOP data
   */
  @Post('v1/top')
  async top(@Res() res: Response, @Body() request: ExportTopRequestDTO, @Query('format') format?: ExportFormat) {
    if (!request.uuids || !request.metric || !request.interval) {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'some parameters is missing',
          error: 'bad request',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const tops = await this.exporterService.getTop(request.uuids, request.metric, request.interval);

    // load metric def
    const metricDefinitions = await ItemClass.getMetrics(request.uuids);
    const metricDefinition = metricDefinitions.find(metricObj => metricObj.metric === request.metric);

    if (!format || format === EXPORT_FORMAT.json) {
      interface TopJSON {
        [item_id: string]: {
          label: string;
          avg: number;
          max: number;
        };
      }
      let jsonTops: TopJSON = {};
      for (const top of tops) {
        jsonTops[top.item_id] = {
          label: top._item.label,
          avg: top.avg,
          max: top.max,
        };
      }
      res.send(jsonTops);
    } else if (format === EXPORT_FORMAT.csv) {
      let csvTops = 'item_id;label;avg;max;';
      if (metricDefinition) {
        csvTops = `item_id;label;avg [${metricDefinition.shortcut}];max [${metricDefinition.shortcut}];`;
      }
      for (const top of tops) {
        csvTops += `\n${top.item_id};${top._item.label};${top.avg};${top.max};`;
      }
      res.send(csvTops);
    } else if (format === EXPORT_FORMAT.xlsx) {
      const ExcelJS = require('exceljs');
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Export');
      const row = sheet.getRow(1);
      row.getCell('A').value = 'Item ID';
      row.getCell('B').value = 'Label';
      if (metricDefinition) {
        row.getCell('C').value = `Avg [${metricDefinition.shortcut}]`;
        row.getCell('D').value = `Max [${metricDefinition.shortcut}]`;
      } else {
        row.getCell('C').value = 'Avg';
        row.getCell('D').value = 'Max';
      }
      let i = 2;
      for (const top of tops) {
        const row = sheet.getRow(i);
        row.getCell('A').value = top.item_id;
        row.getCell('B').value = top._item.label;
        row.getCell('C').value = top.avg;
        row.getCell('D').value = top.max;
        i++;
      }
      const fileName = 'export.xlsx';
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename=' + fileName);
      await workbook.xlsx.write(res);
    } else {
      res.send(null);
    }
  }

  @Get('v1/hostcfg')
  //@UseInterceptors(AdminGroupsInterceptor)
  async exportHostcfgs(@Res({ passthrough: true }) res, @Query('format') format: ExportFormat = "csv", @Query('class') classType?: ClassKey, @Query('hw_type') hwType?: HwTypeKey) {
    const hostcfgs = await this.exporterService.getExportHostcfgs(classType, hwType);
    const exportData = this.exporterService.getHostcfgsExport(hostcfgs, format, classType);

    const stream = Readable.from(exportData);
    res.set(typeHeaderMap[format]);

    return new StreamableFile(stream);
  }
}