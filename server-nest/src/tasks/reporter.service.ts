import { Injectable, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Report as ReportEntity } from '@xormon/entity/report.entity';
import { ReportFile } from '@xormon/entity/reportFile.entity';
import { MailService } from '@xormon/mail/mail.service';
import { App } from '@xormon/service/configuration/App';
import { logFormat } from '@xormon/service/log/Format';
import { Reporter } from '@xormon/service/reporter/Reporter';
import { RRule } from 'rrule';
import { IsNull, Not, Repository } from 'typeorm';
import * as winston from 'winston';

@Injectable()
export class ReporterTask implements OnModuleInit {

  private winstonLogger = winston.createLogger({
    format: winston.format.combine(winston.format.timestamp(), logFormat),
    transports: [
      new winston.transports.File({ filename: App.LOGS_PATH + '/reporter-error.log', level: 'error' }),
      new winston.transports.File({ filename: App.LOGS_PATH + '/reporter.log' }),
    ],
  });

  constructor(
    @InjectRepository(ReportEntity) private reportRepository: Repository<ReportEntity>,
    @InjectRepository(ReportFile) private reportFileRepository: Repository<ReportFile>,
    private mailService: MailService
  ) { }

  async onModuleInit(): Promise<any> {
    return Reporter.ensureExportPath();
  }

  private extractEmails(report: ReportEntity) {
    if (!Array.isArray(report.mail_groups)) {

      return null;
    }
    const emails = [];
    report.mail_groups.forEach(mailGroup => {
      if (Array.isArray(mailGroup.mails)) {
        emails.push(...mailGroup.mails);
      }
    });
    if (emails.length === 0) {

      return null;
    }
    return [... new Set(emails)];
  }

  /**
   * functionality copypasted from ReporterService.updateReportLastRunAt instead of importing ReporterService module (simpler)
   * @see ReporterService.updateReportLastRunAt
   * @see https://stackoverflow.com/questions/63007454/typeorm-when-updating-a-specific-column-save-without-affecting-updatedatecolumn
   */
  private async updateReportLastRunAt(report: ReportEntity, lastRunAt: Date) {
    return this.reportRepository.update(report.report_id, {
      last_run_at: lastRunAt,
      updated_at: () => '"updated_at"',
    });
  }

  private getReports() {
    return this.reportRepository.find({
      where: {
        recurrence: Not(IsNull()),
        disabled: false,
      },
      relations: {
        report_items: true,
        mail_groups: true,
      },
      order: {
        report_items: {
          item_index: "ASC"
        }
      },
    });
  }

  private makeRule(report: ReportEntity, date: Date) {
    if (typeof report.recurrence !== "object") {
      return undefined;
    }
    if (typeof report.recurrence.freq !== "string") {
      this.winstonLogger.warn(`Wrong type of recurrence.freq in ${report.report_id}`);
      return undefined;
    }
    const rule = new RRule({
      freq: RRule[report.recurrence.freq.toUpperCase()],
      byweekday: report.recurrence.weekday ? report.recurrence.weekday.map(wday => RRule[wday]) : undefined,
      bymonth: report.recurrence.month ? report.recurrence.month : undefined,
      bysetpos: report.recurrence.setpos ? [report.recurrence.setpos] : undefined,
      bymonthday: report.recurrence.month_day ? [report.recurrence.month_day] : undefined,
      byyearday: report.recurrence.year_day ? [report.recurrence.year_day] : undefined,
      byweekno: report.recurrence.week_number ? [report.recurrence.week_number] : undefined,
      dtstart: date,
      count: 10
    });
    return rule;
  }


  //@Cron(CronExpression.EVERY_DAY_AT_2AM)
  //@Cron(CronExpression.EVERY_MINUTE)
  async exporter() {
    return;

    if (!(await App.isMaster())) {
      return;
    }

    const d = new Date();
    d.setDate(d.getDate() - 1);
    d.setHours(22);

    const now = new Date();
    const reports = await this.getReports();
    for (const report of reports) {
      try {

        this.winstonLogger.log("info", "[RID " + report.report_id + "] " + report.label + " - CHECK");

        const rule = this.makeRule(report, d);

        const run = rule ? (rule.all()).find(date => date.toDateString() === now.toDateString()) : false;

        if (run) {
          this.winstonLogger.log("info", "[EID " + report.report_id + "] " + report.label + " - START");

          const reportFile = await Reporter.generateReport(report);
          if (report.on_generate_create_report_file) {
            await this.reportFileRepository.save(reportFile);
          }
          await this.updateReportLastRunAt(report, reportFile.created_at);
          const emails = this.extractEmails(report);
          if (emails) {
            const path = Reporter.getReportFilePath(reportFile);
            const text = "<b>The output can be found in the attachments</b>";
            const subject = `Report: ${report.label}`
            await this.mailService.send(emails, subject, text, [path]);
            this.winstonLogger.log("info", `[EID ${report.report_id} ] ${report.label} sent to ${emails.length} emails - END`);
          } else {
            this.winstonLogger.log("info", `[EID ${report.report_id} ] ${report.label} not sent to any email - END`);
          }
        }
      } catch (e) {
        this.winstonLogger.log("error", "[EID " + report.report_id + "] " + report.label + " - ERROR: " + e);
      }
    }
  }
}
