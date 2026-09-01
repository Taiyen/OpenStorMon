import { Injectable, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Report as ReportEntity } from '@xormon/entity/report.entity';
import { ReportFile } from '@xormon/entity/reportFile.entity';
import { MailService } from '@xormon/mail/mail.service';
import { App } from '@xormon/service/configuration/App';
import { LoggerFactory } from '@xormon/service/log/WinstonLogger';
import { Reporter } from '@xormon/service/reporter/Reporter';
import { RRule } from 'rrule';
import { IsNull, Not, Repository } from 'typeorm';
import * as winston from 'winston';

@Injectable()
export class ReporterTask implements OnModuleInit, OnApplicationShutdown {

  private winstonLogger: winston.Logger;

  constructor(
    @InjectRepository(ReportEntity) private reportRepository: Repository<ReportEntity>,
    @InjectRepository(ReportFile) private reportFileRepository: Repository<ReportFile>,
    private mailService: MailService
  ) {
    this.winstonLogger = LoggerFactory('reporter');
  }

  onApplicationShutdown(signal?: string) {
    this.winstonLogger.close();
  }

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
      this.winstonLogger.warn(`Reporter.task: Wrong type of recurrence.freq in ${report.report_id}`);
      return undefined;
    }
    const rule = new RRule({
//      tzid: report.recurrence.tzid ? report.recurrence.tzid : "Etc/Utc",
      freq: RRule[report.recurrence.freq.toUpperCase()],
      byhour: report.recurrence?.hour ? report.recurrence.hour : [0],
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
  async reporter() {

    if (!App.isProduction() && !(await App.isMaster())) {
      return;
    }
    const date = new Date();
    const d = new Date(Date.UTC(date.getFullYear(),date.getMonth(), date.getDate(), date.getHours(), 0, 0));
    const nd = new Date(Date.UTC(date.getFullYear(),date.getMonth(), date.getDate(), date.getHours()+(date.getTimezoneOffset()/60), 0, 0));
    const reports = await this.getReports();
    for (const report of reports) {
      try {
        let utcTime  = nd.toLocaleString("sv-SE", {timeZone: report.recurrence.tzid});
        this.winstonLogger.log("info", "Reporter.task: [RID " + report.report_id + "] " + report.label + " - CHECK");

        const rule = this.makeRule(report, d);
        //console.log("________________________________________________");
        const rall = rule ? rule.all() : undefined;
        //console.dir(rall)
        const run = rall ? (rall).find(reccurenceDate => {
          const stringDate = reccurenceDate.toISOString().replace(" ","T").slice(0, -11);
          //console.log("stringDate", stringDate);
          //console.log("stringDate", stringDate.slice(0, -6));
          //console.log("UTC", utcTime.replace(" ","T").slice(0, -6));
          return stringDate === utcTime.replace(" ","T").slice(0, -6) ? true : false
        }):false;
        //console.log(report.label);
        //console.dir(report.recurrence)
        //console.log(run);

        if (run) {
          this.winstonLogger.log("info", "Reporter.task: [EID " + report.report_id + "] " + report.label + " - START");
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
            this.winstonLogger.log("info", `Reporter.task: [EID ${report.report_id} ] ${report.label} sent to ${emails.length} emails - END`);
          } else {
            this.winstonLogger.log("info", `Reporter.task: [EID ${report.report_id} ] ${report.label} not sent to any email - END`);
          }
        }
      } catch (e) {
        this.winstonLogger.log("error", "Reporter.task: [EID " + report.report_id + "] " + report.label + " - ERROR: " + e);
      }
    }
  }
}


// another possible solution 
//// Function to calculate time zone offset
//function getTZOffset(strTimeZone: string) {
//  //get current datetime in UTC
//  var dateUTC = new Date();
//  dateUTC.setUTCMilliseconds(0);
//  dateUTC.setSeconds(0);
//
//  //convert UTC datetime to particular timezone
//  const optionsLocal: any = {
//      timeZone: strTimeZone,
//      year: 'numeric',
//      month: '2-digit',
//      day: '2-digit',
//      hour: 'numeric',
//      minute: 'numeric',
//      hour12: false
//  };
//  var arrTZDate = dateUTC.toLocaleDateString('en-CA', optionsLocal).split(",");
//  
//  var arrDate = arrTZDate[0].split("-").map(x => Number(x));
//  var arrTime = arrTZDate[1].split(":").map(x => Number(x));
//  var dateTZ = new Date(arrDate[0], arrDate[0+1] - 1, arrDate[2], arrTime[0], arrTime[1], 0, 0);
//
//  //calculate the time difference & return in hour offset
//  var tzDiff = dateTZ.getTime() - dateUTC.getTime();
//  return tzDiff / (60 * 60 * 1000);
//}
