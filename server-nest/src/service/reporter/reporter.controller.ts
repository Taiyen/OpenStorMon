import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpStatus, MethodNotAllowedException, NotFoundException, OnModuleInit, Param, Post, Put, Req, Res, StreamableFile, UseGuards } from "@nestjs/common";
import { UserModifyGuard } from '@xormon/guard/userModify.guard';
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { GetReportResponseDTO, GetReportsResponseDTO, LiveReport, LiveReportResponseDTO, NewReport, PlainReport, SaveReportResponseDTO, SavedReport, UpdateReport } from "@dto/report.dto";
import { GetReportFileResponseDTO } from "@dto/reportFile.dto";
import { GetReportTemplatesResponseDTO, generateReportFromTemplateRequestDTO, generateReportFromTemplateResponseDTO } from "@dto/reportTemplate.dto";
import { Request, Response } from 'express';
import { createReadStream } from 'fs';
import { ReportTemplateService } from "./ReportTemplate.service";
import { Reporter } from "./Reporter";
import { ReporterService } from "./reporter.service";
import { PM } from "../configuration/PM";
import { License } from "@xormon/config/License";
import { XormonException } from "@xormon/exception/xormon.exception";
import { User } from "../users/User";
import { PageResponseDTO } from "@dto/pageResponse.dto";
import { Audit } from '@xormon/service/configuration/Audit';
import { auditEventId } from '@entity/auditEvent.entity';

@ApiTags('Reporter')
@ApiBearerAuth()
@Controller('api/reporter')
export class ReporterController implements OnModuleInit {
  constructor(
    private readonly reporterService: ReporterService,
    private readonly reportTemplateService: ReportTemplateService,
  ) { }

  async onModuleInit(): Promise<any> {
    if (PM.isMasterBackend()) {
      return Reporter.ensureExportPath();
    }
  }

  @Post('v1/generate')
  async generateReportFromSchema(@Req() request: Request, @Res({ passthrough: true }) res: Response, @Body() plainReport: PlainReport): Promise<StreamableFile> {
    const reportFile = await Reporter.generateReport(plainReport, request);
    const path = Reporter.getReportFilePath(reportFile);
    const file = createReadStream(path);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${reportFile.file_name}"`,
    });
    return new StreamableFile(file);
  }

  @Post('v1/generate')
  async generateReportFromPage(@Req() request: Request, @Res({ passthrough: true }) res: Response, @Body() plainReport: PlainReport): Promise<StreamableFile> {
    const reportFile = await Reporter.generateReport(plainReport, request);
    const path = Reporter.getReportFilePath(reportFile);
    const file = createReadStream(path);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${reportFile.file_name}"`,
    });
    return new StreamableFile(file);
  }

  @Get('v1/reports')
  async reports(@Req() request: Request): Promise<GetReportsResponseDTO> {
    let user = await this.reporterService.getUser(request);

    const reports = await this.reporterService.getReportsOnly(user.user_id, user.groups.map(group => group.group_id));

    return {
      data: reports as SavedReport[]
    };
  }

  @Get('v1/reports/:report_id')
  async report(@Req() request: Request, @Param('report_id') report_id: string): Promise<GetReportResponseDTO> {
    const report = await this.reporterService.getReportWithRelations(report_id, request.session['userId'], undefined, true);
    if (!report) {
      throw new NotFoundException(`Requested report with ID ${report_id} not found.`);
    }

    let userId = await this.reporterService.getUserId(request);
    if (report.user_id !== userId) {
      //throw new ForbiddenException\('You are not the owner of this report\.'\);
    }
    delete report.user_id;

    // transform item groups
    report.report_items = this.reporterService.transformReportItem(report.report_items);

    return {
      data: report as SavedReport
    };
  }

  @Post('v1/reports/:report_id/generate')
  async generateReport(@Req() request: Request, @Res({ passthrough: true }) res: Response, @Param('report_id') report_id: string): Promise<StreamableFile> {
    const report = await this.reporterService.getReportWithItems(report_id);
    if (!report) {
      throw new NotFoundException(`Requested report with ID ${report_id} not found.`);
    }

    let userId = await this.reporterService.getUserId(request);
    if (report.user_id !== userId) {
      //throw new ForbiddenException\('You are not the owner of this report\.'\);
    }

    const reportFile = await Reporter.generateReport(report, request);

    if (report.on_generate_create_report_file) {
      await this.reporterService.saveReportFile(reportFile);
    }
    await this.reporterService.updateReportLastRunAt(report, reportFile.created_at);

    const path = Reporter.getReportFilePath(reportFile);
    const file = createReadStream(path);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${reportFile.file_name}"`,
    });
    return new StreamableFile(file);
  }

  @Put('v1/reports/:report_id')
  @UseGuards(UserModifyGuard)
  async updateReport(@Req() request: Request, @Body() updateReport: UpdateReport, @Param('report_id') report_id?: string): Promise<SaveReportResponseDTO> {
    // Check data first
    if (updateReport['report_id'] && updateReport['report_id'] !== report_id) {
      throw new BadRequestException('report_id mismatch');
    }
    if ('data' in updateReport) {
      throw new BadRequestException('Report PUT api called with deprecated attribute data');
    }

    const oldReport = await this.reporterService.getReportWithItems(report_id);
    if (!oldReport) {
      throw new NotFoundException(`Requested report with ID ${report_id} not found.`);
    }

    let userId = await this.reporterService.getUserId(request);
    //if (oldReport.user_id !== userId) {
      //throw new ForbiddenException\('You are not the owner of this report\.'\);
    //}
    // Then process them
    updateReport.user_id = userId;
    await this.reporterService.saveReport(updateReport, oldReport);
    const reportForResponse = await this.reporterService.getReportWithRelations(report_id, request.session['userId'], undefined, updateReport.report_items?.findIndex(item => item.withDeleted === true) !== -1)
    delete reportForResponse.user_id;

    //audit
    Audit.log(request, auditEventId.REPORT_EDIT, updateReport.label, userId);

    // transform item groups
    reportForResponse.report_items = this.reporterService.transformReportItem(reportForResponse.report_items);

    return {
      message: `Updated report with id: ${report_id}`,
      data: reportForResponse as SavedReport
    };
  }

  @Post('v1/reports')
  @UseGuards(UserModifyGuard)
  async saveReport(@Req() request: Request, @Body() newReport: NewReport): Promise<SaveReportResponseDTO> {
    let user = await this.reporterService.getUser(request);

    newReport.user_id = user.user_id;

    const isFree = !(await License.hasAnyValid());
    if (isFree) {
      const reports = await this.reporterService.getReportsOnly(user.user_id, user.groups.map(group => group.group_id));
      if (reports.length >= 1) {
        throw new XormonException("You can  only have 1 report in free version", HttpStatus.PAYMENT_REQUIRED);
      }
    }

    if ('report_id' in newReport) {
      throw new MethodNotAllowedException('Report POST api called with Entity containing report_id. For update use PUT instead.');
    }
    if (Array.isArray(newReport.report_items)) {
      newReport.report_items.forEach(reportItem => {
        if ('report_id' in reportItem) {
          throw new BadRequestException('existing report_id in ReportItem in new Report');
        };
        if ('report_item_id' in reportItem) {
          throw new BadRequestException('existing report_item_id in ReportItem in new Report');
        };
      });
    }
    // Then process them
    const savedReport = await this.reporterService.saveReport(newReport);
    const reportForResponse = await this.reporterService.getReportWithRelations(savedReport.report_id, request.session['userId'])

    //audit
    Audit.log(request, auditEventId.REPORT_ADD, savedReport.label, user.user_id);

    // transform item groups
    reportForResponse.report_items = this.reporterService.transformReportItem(reportForResponse.report_items);

    delete reportForResponse.user_id;
    return {
      message: `A new report saved with id: ${savedReport.report_id}`,
      data: reportForResponse as SavedReport
    };
  }


  @Post('v1/clone/:report_id')
  @UseGuards(UserModifyGuard)
  async cloneReport(@Req() request: Request, @Param('report_id') report_id: string): Promise<SaveReportResponseDTO> {
    let user = await this.reporterService.getUser(request);

    const isFree = !(await License.hasAnyValid());
    if (isFree) {
      const reports = await this.reporterService.getReportsOnly(user.user_id, user.groups.map(group => group.group_id));
      if (reports.length >= 1) {
        throw new XormonException("You can only have 1 report in free version", HttpStatus.PAYMENT_REQUIRED);
      }
    }

    let newReport = await this.reporterService.getReportWithRelations(report_id, request.session['userId'], false);

    delete newReport.report_id;
    let formattedDate = new Intl.DateTimeFormat('sv-SE', {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric'
    }).format(new Date());

    newReport.label = `${newReport.label} clone ${formattedDate}`;
    if (Array.isArray(newReport.report_items)) {
      newReport.report_items.forEach((reportItem, index) => {
        if (reportItem._item_group) {
          for (const item of reportItem._item_group.items) {
            if (item?.exclude) {
              if ('exclude' in newReport.report_items[index]) {
                newReport.report_items[index].exclude['item_ids'] = newReport.report_items[index].exclude['item_ids'] ? [...newReport.report_items[index].exclude['item_ids'], item.item_id] : [item.item_id];
              } else {
                newReport.report_items[index]['exclude'] = { item_ids: [item.item_id] };
              }
            } else {
              newReport.report_items[index]['item_ids'] = newReport.report_items[index]['item_ids'] ? [...newReport.report_items[index]['item_ids'], item.item_id] : [item.item_id];
            }
          }

          if (reportItem._item_group.parents) {
            newReport.report_items[index]['parents'] = {
              item_ids: reportItem._item_group.parents.map(item => item.item_id)
            };
          }

          newReport.report_items[index]['regex'] = reportItem._item_group.regex;
          newReport.report_items[index]['regex_parents'] = reportItem._item_group.regex_parents;
          newReport.report_items[index]['tags'] = reportItem._item_group.tags.map(tag => tag.tag_value_id);
          newReport.report_items[index]['parent_tags'] = reportItem._item_group.parent_tags;
          newReport.report_items[index]['exclude_regex'] = reportItem._item_group.exclude_regex;
        }
        delete newReport.report_items[index].report_item_id;
        delete newReport.report_items[index].report_id;
        newReport.report_items[index]['custom_group_id'] = reportItem.custom_group_id;

        delete reportItem._item_group;
      });
    }

    // Then process them
    const savedReport = await this.reporterService.saveReport(newReport);
    const reportForResponse = await this.reporterService.getReportWithRelations(savedReport.report_id, request.session['userId'])

    // transform item groups
    reportForResponse.report_items = this.reporterService.transformReportItem(reportForResponse.report_items);

    delete reportForResponse.user_id;
    return {
      message: `A new report saved with id: ${savedReport.report_id}`,
      data: reportForResponse as SavedReport
    };
  }

  @Delete('v1/reports/:report_id')
  @UseGuards(UserModifyGuard)
  async deleteReport(@Req() request: Request, @Param('report_id') report_id: string): Promise<BasicResponseDTO> {
    const oldReport = await this.reporterService.getReportWithRelations(report_id, request.session['userId']);
    if (!oldReport) {
      throw new NotFoundException(`Requested report with ID ${report_id} not found.`);
    }

    let userId = await this.reporterService.getUserId(request);
    if (oldReport.user_id !== userId) {
      //throw new ForbiddenException\('You are not the owner of this report\.'\);
    }

    await this.reporterService.removeReport(oldReport);

    //audit
    Audit.log(request, auditEventId.REPORT_DELETE, oldReport.label, userId);
    return {
      message: `Deleted report with id: ${report_id}`
    };
  }

  @Get('v1/files/:report_file_id')
  async getReportFile(@Req() request: Request, @Param('report_file_id') report_file_id?: string): Promise<GetReportFileResponseDTO> {
    const reportFile = await this.reporterService.getReportFile(report_file_id);
    if (!reportFile) {
      throw new NotFoundException(`Requested report file with ID ${report_file_id} not found.`);
    }

    let userId = await this.reporterService.getUserId(request);
    if (reportFile.report.user_id !== userId) {
      throw new ForbiddenException('You are not the owner of related report.');
    }
    delete reportFile.report;

    return {
      data: reportFile
    };
  }

  @Get('v1/files/:report_file_id/download')
  async downloadReportFilePDF(@Req() request: Request, @Res({ passthrough: true }) res: Response, @Param('report_file_id') report_file_id: string): Promise<StreamableFile> {
    const reportFile = await this.reporterService.getReportFile(report_file_id);
    if (!reportFile) {
      throw new NotFoundException(`Requested report file with ID ${report_file_id} not found.`);
    }

    //let userId = await this.reporterService.getUserId(request);
    //if (reportFile.report.user_id !== userId) {
    //  throw new ForbiddenException('You are not the owner of related report.');
    //}

    const path = Reporter.getReportFilePath(reportFile);
    const file = createReadStream(path);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${reportFile.file_name}"`,
    });

    return new StreamableFile(file);
  }

  @Delete('v1/files/:report_file_id')
  @UseGuards(UserModifyGuard)
  async deleteReportFile(@Req() request: Request, @Param('report_file_id') report_file_id?: string): Promise<BasicResponseDTO> {
    const reportFile = await this.reporterService.getReportFile(report_file_id);
    if (!reportFile) {
      throw new NotFoundException(`Requested report file with ID ${report_file_id} not found.`);
    }

    let userId = await this.reporterService.getUserId(request);
    if (reportFile.report.user_id !== userId) {
      throw new ForbiddenException('You are not the owner of related report.');
    }

    await this.reporterService.removeReportFile(reportFile);
    return {
      message: `Deleted report file with id: ${report_file_id}`
    };
  }

  @Get('v1/templates')
  async getReportTemplates(): Promise<GetReportTemplatesResponseDTO> {

    return {
      data: await this.reportTemplateService.getReportTemplates(),
    };
  }

  @Post('v1/templates/generate')
  async generateReportFromTemplate(@Req() request: Request, @Body() templateData: generateReportFromTemplateRequestDTO): Promise<generateReportFromTemplateResponseDTO> {
    if (typeof templateData !== 'object' || !templateData) {
      throw new BadRequestException("Request body is required and should be an object");
    }
    if (!templateData.report_template_id) {
      throw new BadRequestException("Missing required parameter 'report_template_id'");
    }
    const reportTemplate = await this.reportTemplateService.getReportTemplateById(templateData.report_template_id);
    if (!reportTemplate) {
      throw new BadRequestException(`Report template with id "${templateData.report_template_id}" not found.`);
    }
    const errorInData = this.reportTemplateService.checkData(templateData.data, reportTemplate);
    if (errorInData) {
      throw new BadRequestException(errorInData);
    }

    return {
      data: {
        default_label: await this.reportTemplateService.makeDefaultReportLabel(reportTemplate, templateData.data),
        report_items: await this.reportTemplateService.makeReportItems(reportTemplate, templateData.data),
      }
    }
  }

  @Post('v1/live')
  async getLiveReport(@Req() request: Request, @Body() data: LiveReport): Promise<PageResponseDTO> {
    return {
      data: await this.reporterService.generateLiveReportPage(data),
    };
  }
}
