import { createLogger, format, Logger, transports } from 'winston';
import { App } from '../configuration/App';
import { stringify } from 'safe-stable-stringify';

export const logFormat = format.printf(info => {
  const { level, message, timestamp, ...rest }=info;
  const splat: any[] = (rest as any)[Symbol.for('splat')];
  let extra = '';
  if(info instanceof Error){
    extra+='\n'+info.stack;
  }
  if (splat?.length) {
    for (const item of splat) {
      extra += '\n' + stringify(item);
      if (item instanceof Error) {
        extra += '\n' + item.stack;
      }
    }
  }
  return `[${timestamp}] ${level}: ${message} ${extra}`;
});

export const LoggerFactory = (file: string): Logger => {
  return createLogger({
    format: format.combine(
      format.timestamp(),
      format.json(),
      format.simple(),
      //format.errors({ stack: true }), // doesn't work with splat, in simple we extract error ourselves
      logFormat),
    transports: [
      new transports.File({ filename: `${App.LOGS_PATH}/${file}-error.log`, level: 'error' }),
      new transports.File({
        filename: `${App.LOGS_PATH}/${file}.log`,
        level: process.env['LOG_' + file.toUpperCase()] || process.env['LOG_ALL'] || 'info'
      }),
    ],
  });
};

export const AuditLogger = (file: string): Logger => {
  return createLogger({
    format: format.combine(
      format.timestamp(),
      format.printf(({ timestamp, ...rest }) => {
        return JSON.stringify({ timestamp, ...rest });
      })
  ),
    transports: [
      new transports.File({ filename: `${App.LOGS_PATH}/${file}-error.log`, level: 'error' }),
      new transports.File({
        filename: `${App.LOGS_PATH}/${file}.log`,
        level: process.env['LOG_' + file.toUpperCase()] || process.env['LOG_ALL'] || 'info'
      }),
    ],
  });
};