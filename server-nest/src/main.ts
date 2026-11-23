import { ConfigService } from '@nestjs/config';
import { corsOrigin } from './middleware/origin.middleware';
import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import compression from 'compression';
import { existsSync } from 'fs';
import { extname, join } from 'path';
import { json, Request, Response, NextFunction } from 'express';
import session from 'express-session';
import pg from 'pg';
import { AppModule } from './app.module';
import { createDataSource, databaseConfiguration } from './config/dataSource';
import { AllExceptionsFilter } from './exception/global.exception';
import { App } from './service/configuration/App';
import { serverTiming } from './middleware/serverTiming.middleware';
import { Settings } from './service/configuration/Settings';
import { StorageDriver, initializeTransactionalContext } from 'typeorm-transactional';
import { PM } from './service/configuration/PM';
import { StickyIoAdapter, StickySession } from './service/configuration/StickySession';
import { WORKER_INDEX_HEADER } from './service/configuration/WorkerPin';
import { ValidationPipe } from "@nestjs/common";
import { DebugInterceptor } from "./interceptor/debug.interceptor";
import { WorkerIndexInterceptor } from "./interceptor/worker-index.interceptor";
import { Certificate } from "./service/configuration/Certificate";
import { ngHttpsPort, publishNgHttpsCertificate } from "./service/configuration/NgHttps";

// Polyfills
import { polyfillAt } from './polyfills/at';
polyfillAt();
import { NestApplicationOptions } from '@nestjs/common';

async function bootstrap() {

  // Global data source variable
  await createDataSource();
  initializeTransactionalContext({ storageDriver: StorageDriver.AUTO });

  const fs = require('fs');

  // only JSON bodies: a form-encoded request is a CORS "simple request" and would skip the preflight
  const appOptions: NestApplicationOptions = { bodyParser: false };
  let useDefaultCert = true;
  const settings = await Settings.get({
    prefix: 'CERT'
  });
  if (settings['CERT_KEY'] && settings['CERT_KEY'].length >= 1) {
    const keyFile = settings['CERT_KEY'];
    const crtFile = settings['CERT_CRT'];
    if (fs.existsSync(keyFile) && fs.existsSync(crtFile)) {
      if (Certificate.valid(keyFile, crtFile)) {
        appOptions.httpsOptions = {
          key: fs.readFileSync(keyFile),
          cert: fs.readFileSync(crtFile),
        };
        useDefaultCert = false;
      }
    }
  }

  if (useDefaultCert) {
    appOptions.httpsOptions = {
      key: fs.readFileSync('ssl/xormon.key'),
      cert: fs.readFileSync('ssl/xormon.crt'),
    };
  }
  // the XBot agent pins this certificate for its calls to NG on 127.0.0.1
  publishNgHttpsCertificate(appOptions.httpsOptions.cert);

  const app = await NestFactory.create<NestExpressApplication>(AppModule, appOptions);
  const configService = app.get(ConfigService);

  app.enableCors({
    // only the UI dev server outside production; same-origin requests need no CORS
    origin: corsOrigin, credentials: true,
    allowedHeaders: ['Accept', 'Accept-Language', 'Content-Language', 'Content-Type', 'Cookie', 'Content-Length', 'Connection', 'Accept-Encoding',
      'Sec-Fetch-Mode', 'Referer', 'Origin', 'Host', 'Authorization', 'Cache-Control', 'If-None-Match', WORKER_INDEX_HEADER],
    exposedHeaders: [WORKER_INDEX_HEADER],
    methods: ['GET', 'PUT', 'POST', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS']
  });
  // one shared socket.io server, gateways per namespace; must be registered before
  // app.listen() binds the gateways
  app.useWebSocketAdapter(new StickyIoAdapter(app));
  app.use(json({ limit: '50mb' }));
  // threshold matches the `threshold` in ui-react/config.prod.ts (asset pre-compression)
  app.use(serverTiming);
  app.use(compression({ threshold: 1024 }));

  // Serve pre-compressed sources
  const clientRoot = join(__dirname, '..', 'client');
  const PRECOMPRESSED_TYPES: Record<string, string> = {
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.json': 'application/json; charset=utf-8',
    '.map': 'application/json; charset=utf-8',
  };

  const ENCODINGS: { enc: string; ext: string; }[] = [
    { enc: 'br', ext: '.br' },
    { enc: 'gzip', ext: '.gz' },
  ];

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD' || !req.path.startsWith('/assets/'))
      return next();

    const type = PRECOMPRESSED_TYPES[extname(req.path)];
    if (!type)
      return next();

    // No header at all: RFC allows any encoding, but stay conservative and serve as-is.
    if (!req.headers['accept-encoding'])
      return next();

    // `acceptsEncodings` honours q-values, so `br;q=0` falls through to gzip instead of
    // sending an encoding the client refused. A plain /\bbr\b/ test would not.
    const match = ENCODINGS.find(e => req.acceptsEncodings(e.enc) && existsSync(join(clientRoot, req.path + e.ext)));
    if (!match)
      return next();

    res.setHeader('Content-Encoding', match.enc);
    res.setHeader('Content-Type', type);
    res.setHeader('Vary', 'Accept-Encoding');
    req.url = req.path + match.ext;
    next();
  });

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
      sameSite: App.cookieSameSite(),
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
        if (PM.isMasterBackend()) {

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

  if (PM.isMasterBackend()) {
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
  app.useGlobalInterceptors(new WorkerIndexInterceptor());

  // Node's default 5 s hangs up on sockets a slow client is still queueing <head>
  // assets on, which retries until ERR_TOO_MANY_RETRIES. Keep headers > keepAlive.
  const server = app.getHttpServer();
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 70_000;

  // Start app
  const port = ngHttpsPort(configService.get('APP_PORT'));
  await app.listen(port);

  // Sticky Socket.IO routing across the cluster — see StickySession.ts.
  // Must run after app.listen(), once every gateway's create() has already run.
  if (PM.isRunning()) {
    StickySession.setup(app);
  }
}
bootstrap();
