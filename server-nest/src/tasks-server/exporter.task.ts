import { Injectable, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Item } from '@xormon/common/architecture.dto';
import { EXPORT_TYPE } from '@xormon/common/constants/exporter.constants';
import { ExportTimeseriesRequestDTO, ExportConfigurationRequestDTO, ExportMappingRequestDTO } from '@xormon/common/exporter.dto';
import { Export as ExporterEntity } from '@xormon/entity/export.entity';
import { MailGroup } from '@xormon/entity/mailGroup.entity';
import { MailService } from '@xormon/mail/mail.service';
import { App } from '@xormon/service/configuration/App';
import { CustomGroupWrapper } from '@xormon/service/custom_group/CustomGroupWrapper';
import { ItemGroupWrapper } from '@xormon/service/custom_group/ItemGroupWrapper';
import { Exporter } from '@xormon/service/exporter/Exporter';
import { ExporterFormatter } from '@xormon/service/exporter/ExporterFormatter';
import { LoggerFactory } from '@xormon/service/log/WinstonLogger';
import { resolve } from 'path';
import { RRule } from 'rrule';
import { In, IsNull, Not, Repository } from 'typeorm';
import * as winston from 'winston';
import { Setting } from "../entity/setting.entity";
import { Settings } from "../service/configuration/Settings";
import { getDataSource } from "../config/dataSource";
import { User } from "../entity/user.entity";
import { Request } from 'express';

@Injectable()
export class ExporterTask implements OnModuleInit, OnApplicationShutdown {

  private EXPORT_PATH = resolve('./files/exporter');

  private winstonLogger: winston.Logger;

  constructor(
    @InjectRepository(ExporterEntity) private exporterRepository: Repository<ExporterEntity>,
    @InjectRepository(MailGroup) private mailGroupRepository: Repository<MailGroup>,
    private mailService: MailService
  ) {
    this.winstonLogger = LoggerFactory('exporter');
  }

  onModuleInit() {
    const fs = require('fs');

    if (!fs.existsSync(this.EXPORT_PATH)) {
      fs.mkdirSync(this.EXPORT_PATH);
    }
  }

  onApplicationShutdown(signal?: string) {
    this.winstonLogger.close();
  }

  //@Cron(CronExpression.EVERY_DAY_AT_2AM)
  //@Cron(CronExpression.EVERY_MINUTE)
  async exporter() {

    if (!App.isProduction() && !(await App.isMaster())) {
      return;
    }

    const date = new Date();
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), 0, 0));

    const now = new Date();
    const exports = await this.exporterRepository.find({ where: { recurrence: Not(IsNull()) }, relations: { _item_group: true } });
    for (const exp of exports) {
      try {

        //const options = RRule.parseString(exp.recurrence.rrule)
        //options.dtstart = d
        //const rule = new RRule(options)

        this.winstonLogger.log("info", "[EID " + exp.export_id + "] " + exp.label + " - CHECK");

        const rule = new RRule({
          freq: RRule[exp.recurrence.freq.toUpperCase()],
          byhour: exp.recurrence?.hour ? exp.recurrence.hour : [2],
          byweekday: exp.recurrence.weekday ? exp.recurrence.weekday.map(wday => RRule[wday]) : undefined,
          bymonth: exp.recurrence.month ? exp.recurrence.month : undefined,
          bysetpos: exp.recurrence.setpos ? [exp.recurrence.setpos] : undefined,
          bymonthday: exp.recurrence.month_day ? [exp.recurrence.month_day] : undefined,
          byyearday: exp.recurrence.year_day ? [exp.recurrence.year_day] : undefined,
          byweekno: exp.recurrence.week_number ? [exp.recurrence.week_number] : undefined,
          dtstart: d,
          count: 10
        });

        const nd = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours() + (date.getTimezoneOffset() / 60), 0, 0));
        let utcTime = nd.toLocaleString("sv-SE", { timeZone: exp.recurrence.tzid });

        const run = (rule.all()).find(
          date => {
            const stringDate = date.toISOString().replace(" ", "T").slice(0, -11);
            return stringDate === utcTime.replace(" ", "T").slice(0, -6) ? true : false;
          }
        );

        if (run) {
          this.winstonLogger.log("info", "[EID " + exp.export_id + "] " + exp.label + " - START");

          let items: Item[] = [];
          if (exp.item_group_id) {
            items = await ItemGroupWrapper.getItems(exp.item_group_id, 'export');
          } else if (exp.custom_group_id) {
            items = await CustomGroupWrapper.getItems(exp.item_group_id);
          }

          const filePath = this.EXPORT_PATH + '/export-' + exp.label + '-' + now.getTime();
          const fullFilePath = `${filePath}.${exp.format}`;

          const user = await getDataSource().getRepository(User).findOne({ where: { user_id: exp.user_id }, relations: { groups: true } });
          const request: Request = user ? {
            session: {
              userId: user.user_id,
              groups: (user.groups ?? []).map(group => group.group_id),
            },
          } as unknown as Request : undefined; // Fake request object to identify user by id

          if (exp.type == EXPORT_TYPE.timeseries) {

            const data: ExportTimeseriesRequestDTO = {
              ...exp.data,
              uuids: items.length >= 1 ? items.map(item => item.item_id) : undefined
            };

            const interval = Exporter.getTimeseriesInterval(data, exp.recurrence.freq);
            if (interval.start && interval.end) {
              data.start = interval.start;
              data.end = interval.end;
            }

            // get export data
            const exportData = await Exporter.timeseries(data, request);

            // format data & export to file
            const formatter = new ExporterFormatter(exportData);
            formatter.setStartEnd({ start: interval.start, end: interval.end });
            await formatter.exportTimeseriesToFile(exp.format, filePath, (exp.data as ExportTimeseriesRequestDTO).values);

          } else if (exp.type == EXPORT_TYPE.configuration) {

            const data: ExportConfigurationRequestDTO = {
              ...exp.data,
              uuids: items.length >= 1 ? items.map(item => item.item_id) : undefined
            };

            await Exporter.configuration(data, request, exp.format, undefined, fullFilePath);

          } else if (exp.type == EXPORT_TYPE.mapping) {

            const data: ExportMappingRequestDTO = {
              ...exp.data,
              uuids: items.length >= 1 ? items.map(item => item.item_id) : undefined
            };

            await Exporter.mapping(data, request, exp.format, undefined, fullFilePath);

          }

          // send mail
          if (exp.recurrence.mail) {
            let mails: string[] = Array.isArray(exp.recurrence.mail) ? exp.recurrence.mail : [exp.recurrence.mail];
            if (Array.isArray(exp.recurrence.mail)) {
              mails = await this.getMails(exp.recurrence.mail);
            }
            this.mailService.send(mails, 'Export: ' + exp.label, "<b>The output can be found in the attachments</b>", [filePath + "." + exp.format]).catch(e => {
              console.error("[Exporter] Email sending was not successful: " + e);
            }).finally(() => {
              if (!exp.recurrence.file) {
                ExporterFormatter.removeFile(fullFilePath);
              }
            });
          } else {
            if (!exp.recurrence.file) {
              ExporterFormatter.removeFile(fullFilePath);
            }
          }

          this.exporterRepository.save({
            export_id: exp.export_id,
            last_run: new Date().toISOString(),
          });
        }

        this.winstonLogger.log("info", "[EID " + exp.export_id + "] " + exp.label + " - END");

      } catch (e) {
        this.winstonLogger.log("error", "[EID " + exp.export_id + "] " + exp.label + " - ERROR: " + e);
      }
    }
  }
  async getMails(mailGroupIds: string[]) {
    const mailGroups = await this.mailGroupRepository.find({ where: { mail_group_id: In(mailGroupIds) } });
    let mails: string[] = [];
    mailGroups.forEach(mg => {
      mails.push(...mg.mails);
    });

    return mails;
  }
}
