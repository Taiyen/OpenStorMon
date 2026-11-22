import { IDefaultSubsystem, ITechnology } from '../Classes';
import { MetricGranularity } from "@const/metricGranularity.constants";
import { postgres } from './database/postgres';
import { db2 } from './database/db2';
import { oracledb } from './database/oracledb';
import { sqlserver } from './database/sqlserver';
import { timescaledb } from './database/timescaledb';
import { mongodb } from './database/mongodb';

export class Database {

  static label: string = "Database";

  static order: number = 5;

  static defaultGranularity = MetricGranularity.FIVE_MINUTES;

  static technology: ITechnology<IDefaultSubsystem> = {
    postgres,
    db2,
    oracledb,
    sqlserver,
    timescaledb,
    mongodb,
  };
}

