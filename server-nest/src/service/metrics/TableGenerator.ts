import { getDataSource } from "@xormon/config/dataSource";
import { EntityMetadata, In } from "typeorm";
import * as winston from 'winston';
import { logFormat } from "../log/Format";
import { retentionConfig } from '@xormon/config/retention.config';
import { getSchemaOptions, RegistrySchemaOptions } from "../../entity/metrics/CustomSchema";

export interface Interval {
    label: string;
    interval: string;
    start_offset: string;
    end_offset: string;
    schedule_interval: string;
    retention_policy: string;
    chunk_interval: string;
    compress_after?: string;
    materialized?: boolean;
    minValues?: number;
}

type SepareteInterval = Interval & { sourceLabel: string; };

export class TableGenerator {

    static allowedHwTypes = ['linux', 'docker', 'windows', 'timescaledb', 'as400', 'solaris', 'gpu', 'fortiswitch', 'netflow'];

    // No own hostcfg — create perf tables when the owner has one (fortiswitch → fortigate).
    static derivedHwTypes: { [hwType: string]: string } = {
        'fortiswitch': 'fortigate',
    };

    public static rawDataInterval: Partial<Interval> = {
        retention_policy: "INTERVAL '2 days'",
        chunk_interval: "INTERVAL '12 hours'",
        //compress_after: "INTERVAL '12 hours'", // disabled for raw data
    };

    private static aggrIntervals = ['1m', '5m', '1h', '6h', '1d'];

    public static separeteIntervals: SepareteInterval[] = [
        {
            sourceLabel: '5m',
            label: '20m',
            interval: '20 minutes',
            start_offset: '2 hours',
            end_offset: 'NULL',
            schedule_interval: '1 hour',
            retention_policy: `${retentionConfig['20m']} months`,
            chunk_interval: "INTERVAL '7 days'",
            compress_after: '14 days',
            materialized: true,
            minValues: 2
        }
    ];

    public static intervals: Interval[] = [
        {
            label: '1m',
            interval: '1 minute',
            start_offset: '1 hour',
            end_offset: 'NULL',
            schedule_interval: '5 minutes',
            retention_policy: `${retentionConfig['1m']} months`,
            chunk_interval: "INTERVAL '12 hours'",
            compress_after: '12 hours',
            materialized: true,
        },
        {
            label: '5m',
            interval: '5 minutes',
            start_offset: '1 hour',
            end_offset: 'NULL',
            schedule_interval: '5 minutes',
            retention_policy: `${retentionConfig['5m']} months`,
            chunk_interval: "INTERVAL '36 hours'",
            compress_after: '36 hours',
            materialized: true,
            minValues: 4
        },
        {
            label: '1h',
            interval: '1 hour',
            start_offset: '3 hours',
            end_offset: 'NULL',
            schedule_interval: '1 hour',
            retention_policy: `${retentionConfig['1h']} months`,
            chunk_interval: "INTERVAL '7 days'",
            compress_after: '14 days',
            materialized: true,
            minValues: 10
        },
        {
            label: '6h',
            interval: '6 hours',
            start_offset: '12 hours',
            end_offset: 'NULL',
            schedule_interval: '6 hours',
            retention_policy: `${retentionConfig['6h']} months`,
            chunk_interval: "INTERVAL '1 month'",
            compress_after: '2 months',
            materialized: true,
            minValues: 4
        },
        {
            label: '1d',
            interval: '1 day',
            start_offset: '2 days',
            end_offset: 'NULL',
            schedule_interval: '1 day',
            retention_policy: `${retentionConfig['1d']} months`,
            chunk_interval: "INTERVAL '6 months'",
            compress_after: '1 year',
            materialized: true,
            minValues: 3
        },
    ];

    private static winstonLogger = winston.createLogger({
        format: winston.format.combine(winston.format.timestamp(), logFormat),
        transports: [new winston.transports.File({ filename: 'logs/metrics-table.log' })],
    });

    public static async createPerformanceTableFromEntity(entity: EntityMetadata) {
        if (entity.schema === "metrics") {
            const metadata = getSchemaOptions(entity.tableName);
            try {
                const entityManager = getDataSource();
                const exists = await entityManager.query("SELECT to_regclass('metrics." + entity.tableName + "')");
                if (exists[0]['to_regclass'] === null) {
                    await entityManager.transaction(async (transactionalEntityManager) => {
                        // table
                        let sql =
                            'CREATE TABLE IF NOT EXISTS metrics.' +
                            entity.tableName +
                            ' ( time TIMESTAMP WITH TIME ZONE NOT NULL, item_id varchar NOT NULL';
                        for (const column in entity.columns) {
                            if (entity.columns[column].propertyName !== 'time' && entity.columns[column].propertyName !== 'item_id') {
                                sql += ', "' + entity.columns[column].propertyName + '" ' + entity.columns[column].type + ' NULL';
                            }
                        }
                        sql += ', PRIMARY KEY (time, item_id));';
                        await transactionalEntityManager.query(sql);
                        this.winstonLogger.log('info', '[' + entity.tableName + '] Created table');

                        await transactionalEntityManager.query(
                            "SELECT create_hypertable('metrics." +
                            entity.tableName +
                            "','time', create_default_indexes => FALSE, chunk_time_interval => " + this.rawDataInterval.chunk_interval + ");"
                        );
                        this.winstonLogger.log('info', '[' + entity.tableName + '] Created hypertable');

                        await transactionalEntityManager.query(
                            "SELECT add_retention_policy('metrics." + entity.tableName + "', " + this.rawDataInterval.retention_policy + ");"
                        );
                        this.winstonLogger.log('info', '[' + entity.tableName + '] Created retention policy');

                        await transactionalEntityManager.query(
                            'ALTER TABLE metrics.' + entity.tableName + " SET ( timescaledb.compress, timescaledb.compress_segmentby = 'item_id' );"
                        );

                        if (this.rawDataInterval.compress_after) {
                            await transactionalEntityManager.query(
                                "SELECT add_compression_policy('metrics." + entity.tableName + "', " + this.rawDataInterval.compress_after + ");"
                            );
                            this.winstonLogger.log('info', '[' + entity.tableName + '] Created compression');
                        }

                        // continuous aggregate
                        for (let [index, interval] of this.intervals.entries()) {

                            if (metadata?.override?.interval?.[interval.label]) {
                                interval = {
                                    ...interval,
                                    ...metadata?.override?.interval?.[interval.label]
                                };
                            }

                            if (index === 0 && metadata?.override?.minInterval > 1) {
                                continue;
                            }

                            await this.createContinuousAggregationTable(transactionalEntityManager, entity, interval, metadata, index === 0 || (index === 1 && metadata?.override?.minInterval > 1));

                            if (this.separeteIntervals.find(i => i.sourceLabel === interval.label)) {
                                const separeteInterval = this.separeteIntervals.find(i => i.sourceLabel === interval.label);
                                await this.createContinuousAggregationTable(transactionalEntityManager, entity, separeteInterval, metadata, index === 0 || (index === 1 && metadata?.override?.minInterval > 1), undefined, undefined, index);
                            }
                        }
                    });
                }
            } catch (e) {
                this.winstonLogger.log('error', '[' + entity.tableName + '] Error: ' + e);
                console.error("Metrics table error [" + entity.tableName + "]: " + e);
            }

        }
    }

    public static async createContinuousAggregationTable(entityManager: any, entity: EntityMetadata, interval: Interval, metadata?: RegistrySchemaOptions, first: boolean = false, postfix?: string, sourcePostfix?: boolean, sourceIntervalIndex?: number, useTableColums?: boolean) {
        if (!metadata) {
            metadata = getSchemaOptions(entity.tableName);
        }

        let sql = `
            CREATE MATERIALIZED VIEW metrics.${entity.tableName}_${interval.label}${postfix ? '_' + postfix : ''}
            WITH (timescaledb.continuous) AS
            SELECT time_bucket(INTERVAL '${interval.interval}', "${first ? 'time' : 'bucket'}") AS bucket, item_id
        `;

        let columns = entity.columns.map(c => c.propertyName);
        let allSourceColumns: string[] = [];
        if (useTableColums) {
            const sourceTable = first
                ? entity.tableName
                : `${entity.tableName}_${this.intervals[sourceIntervalIndex].label}${sourcePostfix && postfix ? `_${postfix}` : ''}`;
            const tableColumns = await entityManager.query(`SELECT column_name FROM information_schema.columns WHERE table_schema = 'metrics' AND table_name = '${sourceTable}'`);
            allSourceColumns = tableColumns.map((c: any) => c.column_name);
            const entityColumns = entity.columns.map(c => c.propertyName);
            columns = tableColumns
                .map((c: any) => c.column_name)
                .filter((c: string) => (c.endsWith("_max") && entityColumns.includes(c)) || !c.endsWith("_max"));
        }

        for (const column of columns) {
            if ((column !== 'time' && column !== 'bucket') && column !== 'item_id') {

                const func = metadata?.columns?.[column] !== undefined
                    ? metadata?.columns?.[column].metricType === 'max'
                        ? 'MAX'
                        : metadata?.columns?.[column].metricType === 'sum'
                            ? 'SUM'
                            : 'AVG'
                    : 'AVG';

                sql += ', ' + func + '("' + column + '") as "' + column + '"';

                // if max is defined
                if (metadata?.columns?.[column]?.automaticMax) {
                    // max starts from 5m int.
                    const maxFunc = first
                        ? 'AVG'
                        : 'MAX';

                    const sourceColumn = first
                        ? column
                        : column + "_max";

                    if (!useTableColums || (useTableColums && allSourceColumns.includes(sourceColumn))) {
                        sql += ', ' + maxFunc + '("' + sourceColumn + '") as "' + column + '_max"';
                    }
                }
            }
        }

        // disable min values rule for some tables
        let minValuesCondition = interval.minValues;
        if (metadata?.override?.withoutMinValues) {
            minValuesCondition = undefined;
        }

        const intervalIndex = this.aggrIntervals.findIndex(i => i === interval.label);
        sourceIntervalIndex = sourceIntervalIndex ? sourceIntervalIndex : this.aggrIntervals.findIndex(i => i === interval.label) - 1;
        if (!first && sourceIntervalIndex < 0) {
            throw new Error('Source interval not found');
        }

        if (first) {
            sql += ' FROM metrics.' + entity.tableName + ' GROUP BY 1, item_id WITH NO DATA; ';
        } else if (minValuesCondition !== undefined) {
            sql += ` FROM metrics.${entity.tableName}_${this.intervals[sourceIntervalIndex].label}${sourcePostfix && postfix ? `_${postfix}` : ''} GROUP BY 1, item_id HAVING count(item_id) >= ${minValuesCondition} WITH NO DATA;`;
        } else {
            sql += ` FROM metrics.${entity.tableName}_${this.intervals[sourceIntervalIndex].label}${sourcePostfix && postfix ? `_${postfix}` : ''} GROUP BY 1, item_id WITH NO DATA;`;
        }
        await entityManager.query(sql);
        this.winstonLogger.log('info', '[' + entity.tableName + '] sql: ' + sql);
        this.winstonLogger.log('info', '[' + entity.tableName + '] Created continuous aggregate');

        // chunk interval
        sql = `select materialization_hypertable_schema, materialization_hypertable_name from timescaledb_information.continuous_aggregates where view_schema = 'metrics' AND view_name = '${entity.tableName}_${interval.label}${postfix ? '_' + postfix : ''}'`;
        const chunks = await entityManager.query(sql);
        if (chunks[0]['materialization_hypertable_schema'] && chunks[0]['materialization_hypertable_name']) {
            sql = `SELECT set_chunk_time_interval('${chunks[0]['materialization_hypertable_schema']}.${chunks[0]['materialization_hypertable_name']}', ${interval.chunk_interval});`;
            await entityManager.query(sql);
            this.winstonLogger.log('info', '[' + entity.tableName + '] Edited chunk interval');
        }

        // policy to refresh the view
        sql = `
            SELECT add_continuous_aggregate_policy('metrics.${entity.tableName}_${interval.label}${postfix ? '_' + postfix : ''}',
            start_offset => INTERVAL '${interval.start_offset}',
            end_offset => ${interval.end_offset},
            schedule_interval => INTERVAL '${interval.schedule_interval}',
            initial_start => '${this.getInitialTime(intervalIndex)}');
        `;
        await entityManager.query(sql);

        // data retention
        sql = `SELECT add_retention_policy('metrics.${entity.tableName}_${interval.label}${postfix ? '_' + postfix : ''}', INTERVAL '${interval.retention_policy}');`;
        await entityManager.query(sql);
        this.winstonLogger.log('info', '[' + entity.tableName + '] Created continuous aggregate retention policy');

        // compression
        if (interval.compress_after) {
            sql = `ALTER MATERIALIZED VIEW metrics.${entity.tableName}_${interval.label}${postfix ? '_' + postfix : ''} set (timescaledb.compress = true);`;
            await entityManager.query(sql);

            sql = `SELECT add_compression_policy('metrics.${entity.tableName}_${interval.label}${postfix ? '_' + postfix : ''}', compress_after=>'${interval.compress_after}'::interval);`;
            await entityManager.query(sql);
            this.winstonLogger.log('info', '[' + entity.tableName + '] Created compression');
        }

        // materialized only
        if (interval.materialized) {
            sql = `ALTER MATERIALIZED VIEW metrics.${entity.tableName}_${interval.label}${postfix ? '_' + postfix : ''} set (timescaledb.materialized_only = true);`;
            await entityManager.query(sql);
            this.winstonLogger.log('info', '[' + entity.tableName + '] Created materialized option');
        }

        return;
    }

    private static getInitialTime(index: number): string {
        const now = Date.now();
        const getOffset = (): number => {
            return (10 + Math.floor(Math.random() * 1000) / 100) * 60 * 1000;
        };
        switch (index) {
            case 0: // 1m
                return new Date(now + (5 * 60 * 1000)).toISOString();
            case 1: // 5m
                return new Date(now + (5 * 60 * 1000)).toISOString();
            case 2: // 1h
                return new Date(now - (now % (60 * 60 * 1000)) + (60 * 60 * 1000) + getOffset()).toISOString();
            case 3: // 6h
                return new Date(now - (now % (6 * 60 * 60 * 1000)) + (6 * 60 * 60 * 1000) + getOffset()).toISOString();
            case 4: // 1d
                return new Date(now - (now % (24 * 60 * 60 * 1000)) + (24 * 60 * 60 * 1000) + getOffset()).toISOString();
            default:
                return new Date(now).toISOString();
        }
    }
}
