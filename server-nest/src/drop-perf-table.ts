import { env, exit } from 'process';
import { createDataSource, getDataSource } from "./config/dataSource";
import { initializeTransactionalContext, StorageDriver } from "typeorm-transactional";
require('dotenv').config();

if (!env['DB_HOST']) {
  exit(1);
}

let manualTables:string[] = []
process.argv.forEach(function (val, index, array) {
  if (index >= 2) {
    manualTables.push(val);
  }
});

const views = ['1d', '6h', '1h', '20m', '5m', '1m'];

async function startDestroy() {
  if (getDataSource() === undefined) {
    await createDataSource();
    initializeTransactionalContext({ storageDriver: StorageDriver.AUTO });
  }

  const getTables = async () => {
    const result = await getDataSource().query("SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname = 'metrics' ORDER BY tablename ASC;");
    console.log(result);
    if (result.rows) {
      let tables = result.rows.map((obj) => {
        return obj.tablename;
      });
      return tables;
    } else {
      return [];
    }
  }

  const now = () => {
    return new Date().toISOString();
  }

  const destroyTable = async (table: string) => {
    console.log("[" + now() + "] [DropTable] " + table + " start");
    try {
      await getDataSource().query("DROP TABLE " + table + " CASCADE");
    } catch(e) {
      console.error("[" + now() + "] [DropTableError: " + e);
    }
    console.log("[" + now() + "] [DropTable] " + table + " end");
  }

  const destroyView = async (view: string) => {
    console.log("[" + now() + "] [DropView] " + view + " start");
    try {
      await getDataSource().query("DROP MATERIALIZED VIEW " + view + " CASCADE");
    } catch(e) {
      console.error("[" + now() + "] [DropViewError: " + e);
    }
    console.log("[" + now() + "] [DropView] " + view + " end");
  }

  const tables = manualTables.length >= 1 ? manualTables : await getTables();
  for (const tableIndex in tables) {
    const table = tables[tableIndex];
    for (const view of views) {
      await destroyView('metrics.' + table + "_" + view);
    }
    await destroyTable('metrics.' + table);
  }
}

startDestroy();



