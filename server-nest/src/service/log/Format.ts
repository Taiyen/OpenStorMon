import * as winston from 'winston';

export const logFormat = winston.format.printf(({ level, message, label, timestamp }) => {
  return `[${timestamp}] ${level}: ${message}`;
});
