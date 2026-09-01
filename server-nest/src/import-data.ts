
import { exit } from 'process';
import { createDataSource, getDataSource } from './config/dataSource';
import { App } from './service/configuration/App';
import { resolve } from 'path';
import { TableGenerator } from './service/metrics/TableGenerator';
import { DataSource, In } from 'typeorm';
import { initializeTransactionalContext, StorageDriver } from 'typeorm-transactional';
import { DatabaseHelper } from './config/DatabaseHelper';

import { JsonToCsvToJsonConverter } from "./service/confporter/jsonToCsvToJsonConvertor";
import { entityTableMap } from "./service/confporter/confporter";

const IMPORT_TMP_PATH = resolve(App.TMP_FILES_PATH + '/import');

if (!process.argv[2]) {
  console.error("Usage: node import-data <archive.tar.gz> [history_days]");
  console.error("History_days: number of days to generate backwards (default: 30, max: 365)");
  console.error("Can also be set via IMPORT_HISTORY_DAYS env variable");
  exit(1);
}

const archivePath = process.argv[2];
const cliHistoryDays = process.argv[3] ? parseInt(process.argv[3]) : undefined;

function makeEntityColumnMap(columns) {
  const ret = {};
  for (const column of columns) {
    ret[column.propertyName] = column;
  }
  return ret;
}

function prioritizeTables(fileNames) {
  const priorities: Record<string, Number> = {};
  for (const i in entityTableMap) {
    const item = entityTableMap[i];
    const { tablename, priority } = item;
    priorities[tablename] = priority;
  }
  const { tables, others } = fileNames.reduce(
    (acc, fname) => {
      acc[fname.startsWith("db_") ? "tables" : "others"].push(fname);
      return acc;
    },
    { tables: [], others: [] }
  );
  tables.sort((a, b) => {
    const tableA = a.match(/db_(?<tablename>.+)\.(csv|json)/)?.groups?.tablename;
    const tableB = b.match(/db_(?<tablename>.+)\.(csv|json)/)?.groups?.tablename;
    const priorityA = priorities[tableA] ?? 0;
    const priorityB = priorities[tableB] ?? 0;
    return (priorityA > priorityB)
        ? -1
        : ((priorityA < priorityB)
            ? 1
            : 0);
  });
  return [...tables, ...others];
}

async function importData() {
  const fs = require('fs');
  const fse = require('fs-extra');
  const tar = require('tar');

  let dataSource: DataSource;

  if (getDataSource() === undefined) {
    await createDataSource();
    initializeTransactionalContext({ storageDriver: StorageDriver.AUTO });
  }
  dataSource = getDataSource();


  try {
    if (!await fs.existsSync(archivePath)) {
      console.error("The archive does not exists");
      exit(1);
    }

    if (!archivePath.includes(".tar.gz")) {
      console.error("The archive does not have a tar.gz extension");
      exit(1);
    }

    if (!await fs.existsSync(App.TMP_FILES_PATH)) {
      await fs.mkdirSync(App.TMP_FILES_PATH);
    }

    if (await fs.existsSync(IMPORT_TMP_PATH)) {
      await fs.rmSync(IMPORT_TMP_PATH, { recursive: true, force: true });
    }
    await fs.mkdirSync(IMPORT_TMP_PATH);

    await fse.copySync(archivePath, App.TMP_FILES_PATH + "/import.tar.gz", { overwrite: true });

    const tarFile = App.TMP_FILES_PATH + "/import.tar.gz";
    await tar.extract({
      file: tarFile,
      cwd: IMPORT_TMP_PATH,
      sync: true
    });

    let importFiles: string[] = await fs.readdirSync(IMPORT_TMP_PATH);
    // check if import files is under folder
    for (const importFolder of importFiles) {
      const stats = await fs.lstatSync(IMPORT_TMP_PATH + "/" + importFolder);

      // Is it a directory?
      if (stats.isDirectory()) {
        const subFiles: string[] = fs.readdirSync(IMPORT_TMP_PATH + "/" + importFolder);
        for (const importFile of subFiles) {
          const subStats = await fs.lstatSync(IMPORT_TMP_PATH + "/" + importFolder + "/" + importFile);
          if (!subStats.isDirectory()) {
            await fs.copyFileSync(IMPORT_TMP_PATH + "/" + importFolder + "/" + importFile, IMPORT_TMP_PATH + "/" + importFile)
          }
        }
        await fs.rmSync(IMPORT_TMP_PATH + "/" + importFolder, { recursive: true, force: true });
      } else {
        continue;
      }
    }

    // import data
    importFiles = fs.readdirSync(IMPORT_TMP_PATH);

    // delete object items based on hwtype, dont delete if linux if demo data -> metrics_ prefix
    const hwTypesToDelete = [...new Set(importFiles
      .filter(file => file.startsWith('metrics_'))
      .map(file => file.replace('metrics_', '').replace('.json', '').split('_')[0]))
      ].filter(type => type !== 'linux');

    if (hwTypesToDelete.length > 0) {
      await dataSource.transaction(async (transactionalEntityManager) => {
        await transactionalEntityManager.getRepository('object_items').delete({
          hw_type: In(hwTypesToDelete)
        });
      });
    }


    // import object items first
    const objectItemsFile = importFiles.find(
      file => file === 'object_items.json' || file === 'db_object_items.json' || file === 'object_items.csv' || file === 'db_object_items.csv'
    );
    if (objectItemsFile) {
      const index = importFiles.indexOf(objectItemsFile);
      if (index > -1) {
        importFiles.splice(index, 1);
      }
      importFiles.unshift(objectItemsFile);
    }

    let itemIds: Set<string> = new Set();
    for (const importFile of prioritizeTables(importFiles)) {
      try {
        // skip non json and csv files
        const extension = importFile.match(/.+\.(?<extension>.+)/)?.groups?.extension;
        if (!["json", "csv"].includes(extension)) {
          fs.unlinkSync(IMPORT_TMP_PATH + "/" + importFile);
          continue;
        }

        if (importFile.startsWith("metrics_")) {
          // demo data import
          let table = importFile.replace(`.${extension}`, "");
          const entity = dataSource.manager.connection.entityMetadatas.find(ent => ent.tableName === table);
          if (!entity) {
            console.error(`[${table}] Entity not found`);
            continue;
          }
          // delete current perf table before creating a new one
          const hwType = table.replace('metrics_', '').split('_')[0];
          if (hwType !== 'linux') {
            await DatabaseHelper.deletePerfTable(table, dataSource.manager.connection)
          }
          await TableGenerator.createPerformanceTableFromEntity(entity);

          const content = await fs.readFileSync(IMPORT_TMP_PATH + '/' + importFile, { encoding:'utf8', flag:'r' });
          const data = (extension === "json")
               ? JSON.parse(content)
               : JsonToCsvToJsonConverter.convertCsvToJson(content, ";", makeEntityColumnMap(entity.columns));

          // change date
          const now = new Date();
          const date = now.getUTCDate();
          const month = now.getUTCMonth();
          const year = now.getUTCFullYear();

          for (const timePoint of data) {
            const time = new Date(timePoint.time);
            time.setUTCDate(date);
            time.setUTCMonth(month);
            time.setUTCFullYear(year);
            timePoint.time = time.toISOString();
          }

          // generate historical data copies (go back N days)
          const HISTORY_DAYS = Math.min(Math.max(cliHistoryDays ?? parseInt(process.env.IMPORT_HISTORY_DAYS || '30'), 0), 365);
          const allData = [...data];

          for (let dayOffset = 1; dayOffset <= HISTORY_DAYS; dayOffset++) {
            const pastDate = new Date(now.getTime() - dayOffset * 24 * 60 * 60 * 1000);
            for (const timePoint of data) {
              const copy = { ...timePoint };
              const time = new Date(copy.time);
              time.setUTCDate(pastDate.getUTCDate());
              time.setUTCMonth(pastDate.getUTCMonth());
              time.setUTCFullYear(pastDate.getUTCFullYear());
              copy.time = time.toISOString();
              allData.push(copy);
            }
          }

          console.log(`[${table}] Generated ${allData.length} rows (today + ${HISTORY_DAYS} days of history)`);

          // temporarily remove retention policy on raw hypertable to allow old data insertion
          try {
            await dataSource.query(`SELECT remove_retention_policy('metrics.${table}', if_exists => true);`);
          } catch (e) {
            console.error(`[${table}] Failed to remove retention policy: ${e instanceof Error ? e.message : e}`);
           }

          try {
            // insert all data (today + historical)
            await dataSource.transaction(async (transactionalEntityManager) => {
              const chunk = 500;
              for (let index = 0; index < allData.length; index += chunk) {
                const toSaveChunk = allData.slice(index, index + chunk);
                await transactionalEntityManager.getRepository("metrics." + table).createQueryBuilder().insert().values(toSaveChunk).orIgnore().execute();
              }
            });

            console.log(`[${table}] Raw data inserted`);

            // refresh continuous aggregates in order (each level reads from the previous)
            const oldestTime = new Date(now.getTime() - HISTORY_DAYS * 24 * 60 * 60 * 1000).toISOString();
            const endTime = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
            const aggregateIntervals = ['1m', '5m', '20m', '1h', '6h', '1d'];

            for (const interval of aggregateIntervals) {
              try {
                await dataSource.query(
                  `CALL refresh_continuous_aggregate('metrics.${table}_${interval}', '${oldestTime}', '${endTime}');`
                );
                console.log(`[${table}] [${interval}] aggregated`);
              } catch (e) {
                // some intervals (e.g. 1m, 20m) may not exist for certain hw types
                console.log(`[${table}] [${interval}] aggregate skipped: ${e instanceof Error ? e.message : e}`);
              }
            }

            // drop old raw data chunks (aggregates are already materialized)
            try {
              await dataSource.query(`SELECT drop_chunks('metrics.${table}', older_than => INTERVAL '2 days');`);
              console.log(`[${table}] Old raw chunks dropped`);
            } catch (e) {
              console.error(`[${table}] Failed to drop old chunks: ${e instanceof Error ? e.message : e}`);
            }
          } finally {
            // always re-add retention policy, even if something above failed
            try {
              await dataSource.query(`SELECT add_retention_policy('metrics.${table}', INTERVAL '2 days', if_not_exists => true);`);
            } catch (e) {
              console.error(`[${table}] Failed to re-add retention policy: ${e instanceof Error ? e.message : e}`);
            }
          }

          // remove import file
          fs.unlinkSync(IMPORT_TMP_PATH + "/" + importFile);

          console.log(`[${table}] imported`);

        } else if (importFile.startsWith("db_")) {
          // architecture data import
          const table = importFile.replace("db_", "").replace(`.${extension}`, ""); // data from client logs

          const entity = dataSource.manager.connection.entityMetadatas.find(ent => ent.tableName === table);
          if (!entity) {
            console.error(`[${table}] Entity not found`);
            await fs.unlinkSync(IMPORT_TMP_PATH + "/" + importFile);
            continue;
          }

          const content = await fs.readFileSync(IMPORT_TMP_PATH + '/' + importFile, { encoding:'utf8', flag:'r' });
          let data = (extension === "json")
               ? JSON.parse(content)
               : JsonToCsvToJsonConverter.convertCsvToJson(content, ";", makeEntityColumnMap(entity.columns));

          if (table === 'object_items') {
            itemIds = new Set(data.map(item => item.item_id));
          } else {
            if (data && data[0] && (data[0].item_id || data[0].child || data[0].parent)) {
              if (data[0].item_id) {
                data = data.filter(item => itemIds.has(item.item_id));
              } else if (data[0].child) {
                data = data.filter(item => itemIds.has(item.child) && itemIds.has(item.parent));
              }
            }
          }

          // if (table === 'object_items') {
          //   const linuxItems = data.filter(item => item.hw_type === 'linux');
          //   if (linuxItems) {
          //     const linuxIds = linuxItems.map(item => `'${item.item_id}'`); // add quotes for query
          //     // delete old perf from raw, 1m, 5m, 6h, 1d
          //     await getDataSource().query(`DELETE FROM metrics.metrics_linux_server WHERE item_id IN (${linuxIds.toString()})`);
          //   }
          // }


          // delete mapped agents data only, not all tables
          if (table === 'object_items') {
            const linuxItems = data.filter(item => item.hw_type === 'linux');
            if (linuxItems.length > 0) {
              const linuxIds = linuxItems.map(item => item.item_id);
              await getDataSource().query(`
                DELETE FROM metrics.metrics_linux_server WHERE ${linuxIds.map(id => `item_id LIKE '${id}%'`).join(' OR ')};
                DELETE FROM metrics.metrics_linux_lan WHERE ${linuxIds.map(id => `item_id LIKE '${id}%'`).join(' OR ')};
                DELETE FROM metrics.metrics_linux_san WHERE ${linuxIds.map(id => `item_id LIKE '${id}%'`).join(' OR ')};
                DELETE FROM metrics.metrics_linux_job WHERE ${linuxIds.map(id => `item_id LIKE '${id}%'`).join(' OR ')};
                DELETE FROM metrics.metrics_linux_sea WHERE ${linuxIds.map(id => `item_id LIKE '${id}%'`).join(' OR ')};
                DELETE FROM metrics.metrics_linux_wlm WHERE ${linuxIds.map(id => `item_id LIKE '${id}%'`).join(' OR ')};
              `);
            }
          }

          await dataSource.transaction(async (transactionalEntityManager) => {
            const chunk = 1000;
            for (let index = 0; index < data.length; index += chunk) {
              const toSaveChunk = data.slice(index, index + chunk);

              await transactionalEntityManager.getRepository(table).createQueryBuilder().insert().values(toSaveChunk).orIgnore().execute();
            }
          });

          // remove import file
          await fs.unlinkSync(IMPORT_TMP_PATH + "/" + importFile);

          console.log(`[${table}] imported`);
        }
      } catch(e) {
        console.error("Import file " + importFile + " failed: " + e);
      }
    }

  } catch(e) {
    console.error("Error during import: " + e);
    exit(1);
  }

  exit(0);
}

importData();