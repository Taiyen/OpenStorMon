import { DataSource, DataSourceOptions } from "typeorm"
import { env } from 'process';
import { Crypto } from '@xormon/service/configuration/Crypto';
import { addTransactionalDataSource, getDataSourceByName } from "typeorm-transactional";
import { PostgresConnectionCredentialsOptions } from "typeorm/driver/postgres/PostgresConnectionCredentialsOptions";
import { Client } from "pg"
import * as fs from 'fs';

export const databaseConfiguration = async () => {
  require('dotenv').config({ override: true })

  let dbPassword = await Crypto.decrypt(env['DB_PASSWORD']);
  if (!dbPassword) {
    dbPassword = env['DB_PASSWORD'];
  }

  return {
    type: 'postgres',
    host: env['DB_HOST'],
    port: +env['DB_PORT'],
    username: env['DB_USERNAME'],
    password: dbPassword,
    database: env['DB_DATABASE'],
    entities: [`${__dirname}/../**/**.entity{.ts,.js}`],
    //entities: ['dist/entity/*.entity.js'],
    subscribers: [`${__dirname}/../**/*.subscriber{.ts,.js}`],
    migrations: [`${__dirname}/../**/*.migration{.ts,.js}`],
    synchronize: false,
    poolSize: 10,
    extra: {
      idleTimeout: 10,
      idleTimeoutMillis: 10,
      max: 10
    },
    ssl: env['CA_CERT'] && env['CLIENT_KEY'] && env['CLIENT_CERT'] ? {
      rejectUnauthorized: false,
      ca: fs.readFileSync(env['CA_CERT']).toString(),
      key: fs.readFileSync(env['CLIENT_KEY']).toString(),
      cert: fs.readFileSync(env['CLIENT_CERT']).toString(),
    } : undefined,
    connetionTimeout: env['CONNECTION_TIMEOUT'] ? +env['CONNECTION_TIMEOUT'] : 10,
  }
};

export const createDataSourceNoInit = async (options?: DataSourceOptions) => getDataSourceByName('default')
  || addTransactionalDataSource(new DataSource({
    ...options as PostgresConnectionCredentialsOptions,
    ...await databaseConfiguration(),
    type: 'postgres',
  }));

export const createDataSource = async () => {
  global.dataSource = getDataSourceByName('default') || await (await createDataSourceNoInit()).initialize();
  global.workerConnection
}

export const createWorkerConnection = async () => {
  const dbConf = await databaseConfiguration();
  const connection = new Client({
    host: dbConf.host,
    port: dbConf.port,
    user: dbConf.username,
    password: dbConf.password,
    database: dbConf.database,
    ssl: dbConf?.ssl ? dbConf.ssl : undefined,
  });
  await connection.connect();

  global.workerConnection = connection;
  return connection;
}

export const getDataSource = () => { return global.dataSource };
export const getWorkerConnection = () => { return global.workerConnection };