import { App } from "./service/configuration/App";
import { LoggerFactory } from "./service/log/WinstonLogger";
import { isNewerVersion } from './common/publicUrl.js';

const logger = LoggerFactory('upgrade');

const log = (message: string) => {
  console.log(message);
  logger.log('info', message);
};

log('Starting pre-upgrade script');

if (process.env.NODE_ENV === 'production') {
  log('Production environment detected');

  const version = process.versions.node;
  if (!isNewerVersion('23.99', version)) {
    const err = `Node.js version ${version} is lower than required 24.x Please upgrade Node.js: https://xormon.com/upgrade-nodejs-v24.php`;
    log(err);
    throw new Error(err);
  }
}