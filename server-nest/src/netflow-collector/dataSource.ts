import { DataSource } from "typeorm"
import { env } from 'process';
import { Crypto } from '@xormon/service/configuration/Crypto';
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
        entities: ['dist/entity/**/*.entity.js'],
        synchronize: false,
        extra: {
            idleTimeout: 10,
            idleTimeoutMillis: 10,
            max: 10
        },
        ssl: env['CA_CERT'] ? {
            rejectUnauthorized: false,
            ca: fs.readFileSync(env['CA_CERT']).toString(),
            key: fs.readFileSync(env['CLIENT_KEY']).toString(),
            cert: fs.readFileSync(env['CLIENT_CERT']).toString(),
        } : undefined,
    }
};

export const createDataSource = async () => {
    global.dataSource = await (new DataSource({
        ...await databaseConfiguration(),
        type: 'postgres',
    })).initialize();
}

export const getDataSource = () => { return global.dataSource };
