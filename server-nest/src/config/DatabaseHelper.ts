import { TableGenerator } from "@xormon/service/metrics/TableGenerator";
import { getDataSource } from "./dataSource";
import { App } from "@xormon/service/configuration/App";
import { isNewerVersion } from "@xormon/common/publicUrl";
import { EntityMetadata } from "typeorm";
import { Grafana } from "@xormon/service/dashboard/Grafana";
import { DashboardItem } from "@xormon/entity/dashboardItem.entity";
import { getSchemaOptions } from "../entity/metrics/CustomSchema";

export interface IChangeDashboardTab {
  tab?: string,
  newTab?: string,
  subTab?: string,
  newSubTab?: string,
  tabId?: string,
  newTabId?: string;
}

export class DatabaseHelper {
  public static async getColumns(schema: string, table: string, dataSource?: any): Promise<string[]> {
    try {
      if (getDataSource() === undefined) {
        if (!dataSource) {
          console.warn("Undefined dataSource");
          return;
        }
      } else {
        dataSource = getDataSource();
      }

      return (await dataSource.query(`SELECT * FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${table}';`))
        .map(column => column.column_name);
    } catch (e) {
      console.error(`[DatabaseHelper] [getColumns] schema: ${schema}, table: ${table}, error: ${e}`);
      return [];
    }
  }

  public static async renamePerfColumn(table: string, oldColumn: string, newColumn: string, dataSource?: any): Promise<void> {
    // max metric check
    const metadata = getSchemaOptions(table);
    let incMax = metadata ? Object.values(metadata.columns).findIndex((c: any) => c.metricType === 'max') !== -1 : false;

    const columns = await this.getColumns("metrics", table, dataSource);
    if (columns.includes(oldColumn) && !columns.includes(newColumn)) {
      // rename raw data table
      await dataSource.renameColumn('metrics.' + table, oldColumn, newColumn);

      // rename views
      const intervals = ["1m", "5m", "20m", "1h", "6h", "1d"];
      for (const interval of intervals) {
        if (await dataSource.hasTable('metrics.' + table + "_" + interval)) {
          if (incMax) {
            try {
              await dataSource.renameColumn('metrics.' + table + "_" + interval, oldColumn + "_max", newColumn + "_max");
            } catch (e) {
              console.error(`[DatabaseHelper] [renamePerfColumn] table: ${table} column: ${oldColumn}=>${newColumn}, error: ${e}`);
            }
          }
          await dataSource.renameColumn('metrics.' + table + "_" + interval, oldColumn, newColumn);
        }
      }
    }
  }

  public static async renamePerfTable(table: string, newTableName: string, dataSource?: any): Promise<void> {
    const isTableExists = typeof dataSource.hasTable === 'function'
      ? await dataSource.hasTable('metrics.' + table)
      : await this.tableExists(table, dataSource, 'metrics');

    if (isTableExists) {
      const intervals = ["1d", "6h", "1h", "20m", "5m", "1m"];

      for (const interval of intervals) {
        const isViewExists = typeof dataSource.hasTable === 'function'
          ? await dataSource.hasTable(`metrics.${table}_${interval}`)
          : await this.tableExists(`${table}_${interval}`, dataSource, 'metrics');
        if (isViewExists) {
          if (typeof dataSource.hasTable === 'function') {
            await dataSource.query(`ALTER TABLE metrics.${table}_${interval} RENAME TO ${newTableName}_${interval};`);
          } else {
            await dataSource.manager.connection.query(`ALTER TABLE metrics.${table}_${interval} RENAME TO ${newTableName}_${interval};`);
          }
        }
      }

      if (typeof dataSource.hasTable === 'function') {
        await dataSource.query(`ALTER TABLE metrics.${table} RENAME TO ${newTableName};`);
      } else {
        await dataSource.manager.connection.query(`ALTER TABLE metrics.${table} RENAME TO ${newTableName};`);
      }
    }
  }

  public static async deletePerfTable(table: string, dataSource: any): Promise<void> {

    const isTableExists = typeof dataSource.hasTable === 'function'
      ? await dataSource.hasTable('metrics.' + table)
      : await this.tableExists(table, dataSource, 'metrics');

    if (isTableExists) {
      const intervals = ["1d", "6h", "1h", "20m", "5m", "1m"];

      let err = 0;
      for (const interval of intervals) {
        const view = "metrics." + table + "_" + interval;
        try {
          if (typeof dataSource.hasTable === 'function') {
            await dataSource.query("DROP MATERIALIZED VIEW IF EXISTS " + view + " CASCADE");
          } else {
            await dataSource.manager.connection.query("DROP MATERIALIZED VIEW IF EXISTS " + view + " CASCADE");
          }
        } catch (e) {
          err++;
        }
      }

      if (err > 2) {
        throw Error("Failed to delete materialized views");
      }

      if (typeof dataSource.hasTable === 'function') {
        await dataSource.query("DROP TABLE metrics." + table + " CASCADE");
      } else {
        await dataSource.manager.connection.query("DROP TABLE metrics." + table + " CASCADE");
      }

      console.log("Table " + table + " removed");
    }

    return;
  }

  static async refreshContinuousAggregationTables(dataSource: any, entity: EntityMetadata, intervals: string[] = ['20m', '1h', '6h', '1d']) {
    let processedTables: string[] = [];
    let actualTable: string;

    try {
      const tableNameSplit = entity.tableName.split("_");
      const tableGenIntervals = TableGenerator.intervals;

      for (const interval of intervals) {

        let tableGenInterval = tableGenIntervals.find(t => t.label === interval);

        await TableGenerator.createContinuousAggregationTable(dataSource, entity, tableGenInterval, undefined, false, 'tmp');
        actualTable = entity.tableName + "_" + interval + "_tmp";

        await dataSource.query(`INSERT INTO metrics.${entity.tableName}_${interval}_tmp SELECT * FROM metrics.${entity.tableName}_${interval}`);

        const sourceTable = await dataSource.query(`SELECT count(*) as sum FROM metrics.${entity.tableName}_${interval}`);
        const targetTable = await dataSource.query(`SELECT count(*) as sum FROM metrics.${entity.tableName}_${interval}_tmp`);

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

      processedTables.sort((a, b) => intervals.indexOf(b.split("_")[3]) - intervals.indexOf(a.split("_")[3]));
      for (const table of processedTables) {
        await dataSource.query(`DROP MATERIALIZED VIEW IF EXISTS metrics.${table}_delete`);
      }

    } catch (e) {
      console.error(e);

      if (actualTable) {
        await dataSource.query(`DROP MATERIALIZED VIEW metrics.${actualTable} CASCADE`);
      };

      if (processedTables) {
        processedTables.sort((a, b) => intervals.indexOf(b.split("_")[3]) - intervals.indexOf(a.split("_")[3]));
        for (const table of processedTables) {
          await dataSource.query(`DROP MATERIALIZED VIEW IF EXISTS metrics.${table}`);
          await dataSource.query(`ALTER MATERIALIZED VIEW metrics.${table}_delete RENAME TO ${table}`);
        }
      }
    }
  }

  static async tableExists(tableName: string, dataSource: any, schema?: string): Promise<boolean> {
    return (await dataSource.query(
      `SELECT exists (
              SELECT FROM information_schema.tables
                WHERE table_name  = '${tableName}' AND table_schema = '${schema ? schema : 'public'}'
        )`))[0].exists;
  }

  static async enumExists(enumName: string, dataSource: any): Promise<boolean> {
    return (await dataSource.query(
      `SELECT 1 FROM pg_type WHERE typname = '${enumName}'`
    ))[0] !== undefined;
  }

  static async changeIds(hwType: string, subsystem: string, ids: { [oldId: string]: string; }, dataSource: any, intervals = ["1d", "6h", "1h", "20m", "5m", "1m"]): Promise<void> {
    try {

      let queryString = `( values ('1', '1')`;
      let idsString = `('foobar'`;
      for (const oldId in ids) {
        queryString += `, ('${oldId}', '${ids[oldId]}')`;
        idsString += `, '${ids[oldId]}'`;
      }
      queryString += ")";
      idsString += ")";

      // object items
      const query = `update public.object_items as t set item_id = c.item_id
        from ${queryString} as c(old_item_id, item_id)
        where c.old_item_id = t.item_id
        and c.item_id not in (
          SELECT item_id FROM public.object_items oi WHERE item_id IN ${idsString}
        );`;

      if (typeof dataSource.hasTable === 'function') {
        await dataSource.query(query);
      } else {
        await dataSource.manager.connection.query(query);
      }

      // tmp table
      const tmpTable = `temp_${hwType}_${subsystem}_id_change`;
      if (typeof dataSource.hasTable === 'function') {
        await dataSource.query(`CREATE TABLE ${tmpTable} (old_item_id varchar, item_id varchar);`);
        await dataSource.query(`INSERT INTO ${tmpTable} ${queryString};`);
      } else {
        await dataSource.manager.connection.query(`CREATE TABLE ${tmpTable} (old_item_id varchar, item_id varchar);`);
        await dataSource.manager.connection.query(`INSERT INTO ${tmpTable} ${queryString};`);
      }

      let tableColumns: string[] = [];
      if (typeof dataSource.hasTable === 'function') {
        tableColumns = (await dataSource.query(`SELECT column_name FROM information_schema.columns WHERE table_schema = 'metrics' AND table_name = 'metrics_${hwType}_${subsystem}_5m';`)).map((c: any) => c.column_name);
      } else {
        tableColumns = (await dataSource.manager.connection.query(`SELECT column_name FROM information_schema.columns WHERE table_schema = 'metrics' AND table_name = 'metrics_${hwType}_${subsystem}_5m';`)).map((c: any) => c.column_name);
      }

      if (tableColumns.length === 0) {
        console.log("No performance table found, skipping...");
        return;
      }

      tableColumns = tableColumns.filter(c => c !== 'item_id' && c !== 'bucket');

      const generateSql = async (from: Date, to: Date, table: string) => {
        return `INSERT INTO metrics.${table}
          SELECT t.bucket, m.item_id as item_id, ${tableColumns.map(c => `t.${c}`).join(", ")}
          FROM metrics.${table} t
          INNER JOIN ${tmpTable} m ON t.item_id = m.old_item_id
          WHERE t.bucket >= '${from.toISOString()}' AND t.bucket < '${to.toISOString()}';
        `;
      };

      const intervals = [
        { interval: "5m", step: 3 },
        { interval: "20m", step: 7 },
        { interval: "1h", step: 7 },
        { interval: "6h", step: 30 },
        { interval: "1d", step: 180 },
      ];

      let queue: string[] = [];
      for (const interval of intervals) {
        const today = new Date();
        const oneYearAgo = new Date();
        oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);

        let end = new Date(oneYearAgo);
        end.setDate(end.getDate() + interval.step);

        for (let start = new Date(oneYearAgo); start <= today; start.setDate(start.getDate() + interval.step)) {
          queue.push(await generateSql(start, end, `metrics_${hwType}_${subsystem}_${interval.interval}`));
          end.setDate(end.getDate() + interval.step);
        }
      }

      const chunk = (arr: string[], size: number) => {
        const result = [];
        for (let i = 0; i < arr.length; i += size) {
          result.push(arr.slice(i, i + size));
        }
        return result;
      };

      const chunks = chunk(queue, 10);

      // add to queue
      for (const part of chunks) {
        const json = JSON.stringify({ sqlCommands: part }).replaceAll("'", "''");

        if (typeof dataSource.hasTable === 'function') {
          await dataSource.query(`
            INSERT INTO queue.task_queue (type, payload, status, number_of_items, priority)
            VALUES ('sql_commands', '${json}', 'pending', 1, 16)
          `);
        } else {
          await dataSource.manager.connection.query(`
            INSERT INTO queue.task_queue (type, payload, status, number_of_items, priority)
            VALUES ('sql_commands', '${json}', 'pending', 1, 16)
          `);
        }
      }

    } catch (e) {
      console.error(`[DatabaseHelper] [ChangeIds] hwType: ${hwType}, subsystem: ${subsystem}, ids: ${Object.keys(ids)}, error: ${e}`);
      throw e;
    }
  }

  public static async changeDashboardTab(handler: string, pageType: string, pageWithId: boolean, definition: IChangeDashboardTab, old: boolean = false, dataSource?: any): Promise<string[]> {
    try {
      if (!dataSource) {
        console.warn("Undefined dataSource");
        return;
      }

      const table = old ? 'dashboard_graphs' : 'dashboard_items';
      const identification = old ? 'dashboard_graph_id' : 'dashboard_item_id';

      try {
        // grafana graphs check
        const grafanaGraphs = await dataSource.query(`SELECT * FROM public.grafana_items WHERE url ILIKE $1`, [`%${handler}/${pageType}%`]);
        for (const grafanaGraph of grafanaGraphs) {
          await Grafana.updateDashboardGraph(grafanaGraph.grafana_dashboard_uid, definition, dataSource);
        }
      } catch (e) {
        console.error(`[DatabaseHelper] [changeDashboardTab] [Grafana] handler: ${handler}, pageType: ${pageType}, definition: ${definition} error: ${e}`);
      }

      let query = `SELECT * FROM public.${table} WHERE url ILIKE $1`;
      let params = pageWithId ? [`%${handler}/${pageType}?%`] : [`%${handler}/${pageType}`];
      let whereParams = [{ key: 'tab', arg: 'tab', newArg: 'newTab' }, { key: 'subtab', arg: 'subTab', newArg: 'newSubTab' }, { key: 'tabId', arg: 'tabId', newArg: 'newTabId' }];
      let n = 2;

      for (const whereParam of whereParams) {
        if (definition[whereParam.arg]) {
          query += ` AND ${whereParam.key} = $${n}`;
          params.push(definition[whereParam.arg]);
          n++;
        }
      }

      const dashboardItems: any[] = await dataSource.query(query, params);
      const dashboardItemIds = dashboardItems.map(item => item[identification]);

      if (dashboardItemIds.length > 0) {
        let updateQuery = `UPDATE public.${table} SET `;
        let updateParams = [];
        let setClauses = [];
        let n = 1;

        for (const whereParam of whereParams) {
          if (definition[whereParam.newArg]) {
            setClauses.push(`"${whereParam.key}" = $${n}`);
            updateParams.push(definition[whereParam.newArg]);
            n++;
          }
        }

        if (setClauses.length > 0) {
          updateQuery += setClauses.join(", ") + ` WHERE ${identification} IN (` + dashboardItemIds.map((_, i) => `$${i + n}`).join(", ") + ")";
          updateParams = [...updateParams, ...dashboardItemIds];
          await dataSource.query(updateQuery, updateParams);
        }

        return dashboardItemIds;
      }
    } catch (e) {
      console.error(`[DatabaseHelper] [changeDashboardTab] handler: ${handler}, pageType: ${pageType}, definition: ${definition} error: ${e}`);
      return [];
    }
  }
}