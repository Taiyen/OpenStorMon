import { NestFactory } from '@nestjs/core';
import { json, urlencoded } from 'express';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';
import { createDataSource } from './dataSource';
import { Settings } from '@xormon/service/configuration/Settings';
import { App } from '@xormon/service/configuration/App';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Certificate } from "../service/configuration/Certificate";

async function bootstrap() {

  await createDataSource();

  const fs = require('fs');

  let httpsOptions:{key: string; cert: string};
  let useDefaultCert = true;
  const settings = await Settings.get({
    prefix: 'CERT'
  });
  if (settings['CERT_KEY'] && settings['CERT_KEY'].length >= 1) {
    const keyFile = settings['CERT_KEY'];
    const crtFile = settings['CERT_CRT'];
    if (fs.existsSync(keyFile) && fs.existsSync(crtFile)) {
      if (Certificate.valid(keyFile, crtFile)) {
        httpsOptions = {
          key: fs.readFileSync(keyFile),
          cert: fs.readFileSync(crtFile),
        };
        useDefaultCert = false;
      }
    }
  }

  if (useDefaultCert) {
    httpsOptions = {
      key: fs.readFileSync(App.ROOT_PATH + "/server-nest/" + 'ssl/xormon.key'),
      cert: fs.readFileSync(App.ROOT_PATH + "/server-nest/" + 'ssl/xormon.crt'),
    };
  }

  const app = await NestFactory.create<NestExpressApplication>(AppModule, httpsOptions ? {
      httpsOptions,
  } : undefined);

  app.use(json({ limit: '100mb' }));
  app.use(urlencoded({ extended: true, limit: '100mb' }));

  const configService = app.get(ConfigService);
  const port = +configService.get('METRICS_SERVER_PORT') || 3030;

  await app.listen(port);
}
bootstrap();
