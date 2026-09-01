import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { SettingKey } from '@xormon/common/settings.dto';
import { Alerting } from '@xormon/entity/alerting.entity';
import { PM2, PM2Message } from '@xormon/service/configuration/PM2';
import { Settings } from '@xormon/service/configuration/Settings';
import { logFormat } from '@xormon/service/log/Format';
import handlebars from 'handlebars';
import { join } from 'path';
import * as winston from 'winston';

@Injectable()
export class MailService implements OnModuleInit {
  private backendLogger = new Logger(MailService.name);
  private winstonLogger = winston.createLogger({
    format: winston.format.combine(winston.format.timestamp(), logFormat),
    transports: [
      new winston.transports.File({ filename: 'logs/mailer-error.log', level: 'error' }),
      new winston.transports.File({ filename: 'logs/mailer.log' }),
    ],
  });

  private fs = require('fs');
  private path = require('path');
  private nodemailer = require('nodemailer');
  private transporter;

  constructor() {
  }

  async handleTransportStatus (){
    const settings = await Settings.get({
      prefix: 'SMTP'
    });
    if (this.isTransportSetUp()){

      if (settings['SMTP_HOST'] === undefined || settings['SMTP_HOST'].length <= 1) {
        this.destroyTransport();
      }
      else if (this.transporter.host !== settings['SMTP_HOST']){
        this.refreshTransport();
      }

    }else{
      if (settings['SMTP_HOST'] !== undefined || settings['SMTP_HOST'].length > 1) {
        this.refreshTransport();
      }
    }
  }

  public isTransportSetUp(){
    if (this.transporter !== undefined){
      return true;
    }
    return false;
  }

  async onModuleInit() {
    if (this.transporter === undefined) {
      await this.refreshTransport();
    }

    // listen
    process.on('message', (data: PM2Message) => {
      const parsed = PM2.parseMessage(data);
      if (parsed.action === 'refresh-transport') {
        this.refreshTransport(true);
      }
    });
  }

  async destroyTransport(): Promise<void> {
    this.transporter = undefined;
  }

  async verifyTransport(): Promise<void> {
    const settings = await Settings.get({
      prefix: 'SMTP'
    });

    if (this.transporter === undefined) {
      if(global.transporter){
        this.transporter = global.transporter;
      }
      else if (settings['SMTP_HOST'] && settings['SMTP_HOST'].length >= 1) {
        this.transporter = this.nodemailer.createTransport({
          host: settings['SMTP_HOST'],
          port: +settings['SMTP_PORT'] || 465,
          secure: settings['SMTP_ENCRYPTION'] && settings['SMTP_ENCRYPTION'].length >= 1
            ? settings['SMTP_ENCRYPTION'] === 'tls' // @see https://github.com/nodemailer/nodemailer/issues/1461
              ? false
              : settings['SMTP_ENCRYPTION']
            : false,
          auth: settings['SMTP_USER'] && settings['SMTP_PASS'] && settings['SMTP_PASS'].length >= 1 ? {
            user: settings['SMTP_USER'],
            pass: settings['SMTP_PASS'],
          } : undefined,
          tls: {
            rejectUnauthorized: false,
          }
        });
        global.transporter = this.transporter;
      } else {
        throw new Error('SMTP is not configured! \nConfigure in Settings -> Application -> SMTP');
      }
    }
    return new Promise((resolve, reject) => {
      this.transporter.verify((error, success) => {
        if (error) {
          if (error.toString().includes("ECONNREFUSED")) {
            reject({
              message: `Connection refused: ${settings['SMTP_HOST']}:${settings['SMTP_PORT']}`,
              error: "Connection refused"
            });
          } else {
            reject(error);
          }
        } else {
          resolve()
        }
      });
    });
  }

  async refreshTransport(change: boolean = false, settings?): Promise<void> {
    if (settings === undefined) {
      settings = await Settings.get({
        prefix: 'SMTP'
      });
    }
    if(!change && global.transporter){
        this.transporter = global.transporter;
        return;
    }
    try {
      if (settings['SMTP_HOST'] && settings['SMTP_HOST'].length >= 1) {
        this.transporter = this.nodemailer.createTransport({
          host: settings['SMTP_HOST'],
          port: +settings['SMTP_PORT'] || 465,
          secure: settings['SMTP_ENCRYPTION'] && settings['SMTP_ENCRYPTION'].length >= 1
            ? settings['SMTP_ENCRYPTION'] === 'tls' // @see https://github.com/nodemailer/nodemailer/issues/1461
              ? false
              : settings['SMTP_ENCRYPTION']
            : false,
          auth: settings['SMTP_USER'] && settings['SMTP_PASS'] && settings['SMTP_PASS'].length >= 1 ? {
            user: settings['SMTP_USER'],
            pass: settings['SMTP_PASS'],
          } : undefined,
          tls: {
            rejectUnauthorized: false
          }
        })
        global.transporter = this.transporter;

        this.transporter.verify((error, success) => {
          if (error) {
            this.backendLogger.error("[MailVerify] error: " + error);
            this.transporter = undefined;
          } else {
            this.backendLogger.log('[MailInit] connected to SMTP');
          }
        });
      } else {
        //this.transporter = this.nodemailer.createTransport({
        //  sendmail: true,
        //  newline: 'unix',
        //  path: '/usr/sbin/sendmail'
        //});
        this.transporter = undefined;
        //this.backendLogger.error('[MailInit] smtp is not configured!');
      }
    } catch (e) {
      this.backendLogger.error("[MailInit] error: " + e);
    }
  }

  async send(mails: string[], subject: string, data: any, files: any[] = undefined, repeated: boolean = false, plainText?: string, settings?) {

    if (mails.length < 1){
      throw new Error('SMTP no recipients defined');
    }

    if (this.transporter !== undefined) {
      let attachments = [];
      if (files) {
        for (const file of files) {
          attachments.push({
            path: file,
            contentDisposition: "attachment"
          })
        }
      }
      try {
        const mailFromKey = SettingKey.SMTP.get('MAIL_FROM');
        if (settings === undefined) {
          settings = await Settings.get( { keys: [mailFromKey] });
        }
        const mailFrom = settings[mailFromKey] ? settings[mailFromKey] : undefined;

        await this.transporter.sendMail({
          from: mailFrom,
          to: mails,
          subject: subject.length > 700 ? subject.slice(0, 700) + "..." : subject,
          html: data,
          text: plainText ? plainText : undefined,
          attachments: attachments.length >= 1 ? attachments : undefined
        });
        this.winstonLogger.log('info', "[" + subject + "] to " + mails.toString());
      } catch (e) {
        console.log(e);
        this.winstonLogger.log('error', e);
        throw new Error('SMTP is not configured!');
      }
    } else {
      if (!repeated) {
        await this.refreshTransport();
        return this.send(mails, subject, data, files, true);
      }
      //this.winstonLogger.log('error', 'SMTP is not configured!');
      throw new Error('SMTP is not configured!');
    }
  }

}
