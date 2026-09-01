import { ConfigService } from '@nestjs/config';
import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { WsAdapter } from '@nestjs/platform-ws';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import compression from 'compression';
import { json, urlencoded } from 'express';
import session from 'express-session';
import pg from 'pg';
import { AppModule } from './app.module';
import { createDataSource, databaseConfiguration } from './config/dataSource';
import { AllExceptionsFilter } from './exception/global.exception';
import { App } from './service/configuration/App';
import { Settings } from './service/configuration/Settings';
import { StorageDriver, initializeTransactionalContext } from 'typeorm-transactional';
import { PM2 } from './service/configuration/PM2';
import { ValidationPipe } from "@nestjs/common";
import { DebugInterceptor } from "./interceptor/debug.interceptor";

// Polyfills
import { polyfillAt } from './polyfills/at';
polyfillAt();

async function bootstrap() {

  // Global data source variable
  await createDataSource();
  initializeTransactionalContext({ storageDriver: StorageDriver.AUTO });

  const fs = require('fs');

  let httpsOptions: { key: string; cert: string; };
  let useDefaultCert = true;
  const settings = await Settings.get({
    prefix: 'CERT'
  });
  if (settings['CERT_KEY'] && settings['CERT_KEY'].length >= 1) {
    const keyFile = settings['CERT_KEY'];
    const crtFile = settings['CERT_CRT'];
    if (fs.existsSync(keyFile) && fs.existsSync(crtFile)) {
      httpsOptions = {
        key: fs.readFileSync(keyFile),
        cert: fs.readFileSync(crtFile),
      };
      useDefaultCert = false;
    }
  }

  if (useDefaultCert) {
    httpsOptions = {
      key: fs.readFileSync('ssl/xormon.key'),
      cert: fs.readFileSync('ssl/xormon.crt'),
    };
  }


  const app = await NestFactory.create<NestExpressApplication>(AppModule, httpsOptions ? {
    httpsOptions,
  } : undefined);
  const configService = app.get(ConfigService);

  app.enableCors({
    origin: ['http://localhost:3003', '*'], credentials: true,
    allowedHeaders: ['Accept', 'Accept-Language', 'Content-Language', 'Content-Type', 'Cookie', 'Content-Length', 'Connection', 'Accept-Encoding',
      'Sec-Fetch-Mode', 'Referer', 'Origin', 'Host', 'Authorization', 'Cache-Control', 'If-None-Match', '*'],
    methods: ['GET', 'PUT', 'POST', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS']
  });
  app.useWebSocketAdapter(new WsAdapter(app));
  app.use(json({ limit: '50mb' }));
  app.use(urlencoded({ extended: true, limit: '50mb' }));
  app.use(compression());

  const { httpAdapter } = app.get(HttpAdapterHost);
  app.useGlobalFilters(new AllExceptionsFilter(httpAdapter));

  const cookieParser = require('cookie-parser');
  app.use(cookieParser());

  const isProduction = configService.get('NODE_ENV') && configService.get('NODE_ENV') === 'production';

  app.useGlobalPipes(new ValidationPipe({
    transform: true,
    transformOptions: {
      // enableImplicitConversion: true,
      excludePrefixes: ['_']
    }
  }));

  // pg pool for session store
  const dbConfig = await databaseConfiguration();
  const pgPool = new pg.Pool({
    database: dbConfig.database,
    user: dbConfig.username,
    host: dbConfig.host,
    password: dbConfig.password,
    port: dbConfig.port,
    ssl: dbConfig?.ssl ? dbConfig.ssl : undefined,
  });

  const sessionSettings = await Settings.get({
    keys: ["GLOB_TOKEN_EXPIRATION"]
  });

  const pgSession = require('connect-pg-simple')(session);
  app.use(session({
    store: new pgSession({
      pool: pgPool,
      tableName: 'sessions',
      schemaName: 'public',
      ttl: null
    }),
    secret: App.getSecret(),
    resave: false,
    rolling: true,
    saveUninitialized: false,
    cookie: {
      secure: true,
      httpOnly: true,
      sameSite: 'none',
      maxAge: sessionSettings['GLOB_TOKEN_EXPIRATION'] !== undefined
        ? +sessionSettings['GLOB_TOKEN_EXPIRATION'] === 0
          ? 365 * 24 * 60 * 60 * 1000
          : +sessionSettings['GLOB_TOKEN_EXPIRATION'] * 60 * 1000
        : undefined
    }
  }));

  if (isProduction) {
    app.set('trust proxy', 1);
  }

  // API docs
  try {
    if (fs.existsSync('./client/')) {
      if (isProduction) {
        // production public api docs
        if (PM2.isMasterBackend()) {

          if (fs.existsSync('./client/openapi.html') && !fs.existsSync('./client/docs')) {
            if (!fs.existsSync('./client/docs')) {
              fs.mkdirSync('./client/docs');
              fs.copyFileSync('./client/openapi.html', './client/docs/index.html');
            }
          }

        }
      } else {
        // development swagger docs
        const config = new DocumentBuilder().setTitle('NextGen').setDescription('The NextGen API description').addBearerAuth().build();
        const document = SwaggerModule.createDocument(app, config);
        SwaggerModule.setup('docs', app, document);
        fs.writeFileSync('./client/swagger-spec.json', JSON.stringify(document));
      }
    }
  } catch (e) {
    console.error(`[API Docs] Error setting up API docs: ${e}`);
  }

  if (PM2.isMasterBackend()) {
    // Files dir
    if (!fs.existsSync('./files/')) {
      fs.mkdirSync('./files/');
    }
  }

  // Starts listening for shutdown hooks
  app.enableShutdownHooks();

  // Debug interceptor
  if (await App.isDebug()) {
    app.useGlobalInterceptors(new DebugInterceptor());
  }

  // Start app
  const port = +configService.get('APP_PORT') || 8443;
  await app.listen(port);
}
bootstrap();
