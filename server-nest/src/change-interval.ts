import { env, exit } from 'process';
import { createDataSource, getDataSource } from './config/dataSource';
import { initializeTransactionalContext, StorageDriver } from 'typeorm-transactional';
import { TableGenerator } from './service/metrics/TableGenerator';
require('dotenv').config();

if (!env['DB_HOST']) {
  console.error("Database access is not set");
  exit(1);
}

if (!process.argv[2]) {
  console.error("hw_type is not specified");
  exit(1);
} 
const hwType = process.argv[2];

if (!process.argv[3]) {
  console.error("interval is not specified");
  exit(1);
} 
const intervalInMin = process.argv[3];
if (![5, 10, 15, 30, 60].includes(+intervalInMin)) {
  console.error("only the following intervals are supported: 5, 10, 15, 30, 60");
  exit(1);
} 

async function changeInterval() {

  if (getDataSource() === undefined) {
    await createDataSource();
    initializeTransactionalContext({ storageDriver: StorageDriver.AUTO });
  }

  const intervalMapping = {
    5: 10,
    10: 5,
    15: 3,
    30: 1,
    60: 1
  }
  
  const dataSource = getDataSource();
  const entities = dataSource.entityMetadatas.filter(entity => entity.tableName.includes(hwType));
  const tableGenIntervals = TableGenerator.intervals;
  const intervals = ['1h', '6h', '1d'];
  
  let processedTables: string[] = [];
  let actualTable: string;

  try {
    for (const entity of entities) {
      const tableNameSplit = entity.tableName.split("_");
      const entityHwType = tableNameSplit[1];
      if (entityHwType !== hwType) {
        continue;
      }

      console.log(entity.tableName)

      for (const interval of intervals) {

        let tableGenInterval = tableGenIntervals.find(t => t.label === interval);

        if (tableGenInterval.label === '1h') {
          tableGenInterval.minValues = intervalMapping[+intervalInMin];
        }

        await TableGenerator.createContinuousAggregationTable(dataSource, entity, tableGenInterval, undefined, false, 'tmp');
        actualTable = entity.tableName + "_" + interval + "_tmp";

        await dataSource.query(`INSERT INTO metrics.${entity.tableName}_${interval}_tmp SELECT * FROM metrics.${entity.tableName}_${interval}`);

        const sourceTable = await dataSource.query(`SELECT count(*) as sum FROM metrics.${entity.tableName}_${interval}`);
        const targetTable = await dataSource.query(`SELECT count(*) as sum FROM metrics.${entity.tableName}_${interval}_tmp`);

        //console.log("Source: " + sourceTable[0].sum);
        //console.log("Target: " + targetTable[0].sum);

        if (sourceTable[0].sum === targetTable[0].sum) {
          
          await dataSource.query(`ALTER MATERIALIZED VIEW metrics.${entity.tableName}_${interval} RENAME TO ${entity.tableName}_${interval}_delete`);
          processedTables.push(entity.tableName + "_" + interval);

          await dataSource.query(`ALTER MATERIALIZED VIEW metrics.${entity.tableName}_${interval}_tmp RENAME TO ${entity.tableName}_${interval}`);
          actualTable = undefined;

          console.log(`Table ${entity.tableName}_${interval} has been successfully changed interval`);
        } else {
          throw new Error(`${entity.tableName}_${interval} and ${entity.tableName}_${interval}_tmp have different number of rows (S: ${sourceTable[0].sum}, T: ${targetTable[0].sum})`);
        }
      }

      processedTables.sort((a, b) => intervals.indexOf(b.split("_")[b.split("_").length - 1]) - intervals.indexOf(a.split("_")[a.split("_").length -1]));
      for (const table of processedTables) {
        await dataSource.query(`DROP MATERIALIZED VIEW IF EXISTS metrics.${table}_delete CASCADE`);
        processedTables = processedTables.filter(t => t !== table);
      }
    }
  } catch (e) {
    console.error(e);
    
    if (actualTable) {
      await dataSource.query(`DROP MATERIALIZED VIEW metrics.${actualTable} CASCADE`);
    };

    if (processedTables) {
      processedTables.sort((a, b) => intervals.indexOf(b.split("_")[b.split("_").length - 1]) - intervals.indexOf(a.split("_")[a.split("_").length -1]));
      for (const table of processedTables) {
        await dataSource.query(`DROP MATERIALIZED VIEW IF EXISTS metrics.${table} CASCADE`);
        await dataSource.query(`ALTER MATERIALIZED VIEW metrics.${table}_delete RENAME TO ${table}`);
      }
    }
  }
}

changeInterval();



