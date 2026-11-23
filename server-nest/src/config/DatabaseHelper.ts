import { TableGenerator } from "@xormon/service/metrics/TableGenerator";
import { getDataSource } from "./dataSource";
import { App } from "@xormon/service/configuration/App";
import { isNewerVersion } from "@common/publicUrl";
import { EntityMetadata, QueryRunner } from "typeorm";
import { Grafana } from "@xormon/service/dashboard/Grafana";
import { DashboardItem } from "@entity/dashboardItem.entity";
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
    const isQueryRunner = typeof dataSource.hasTable === 'function';
    const exists = (name: string): Promise<boolean> => isQueryRunner
      ? dataSource.hasTable('metrics.' + name)
      : this.tableExists(name, dataSource, 'metrics');
    const query = (sql: string, params?: any[]) => isQueryRunner
      ? dataSource.query(sql, params)
      : dataSource.manager.connection.query(sql, params);

    if (await exists(table)) {
      const intervals = ["1d", "6h", "1h", "20m", "5m", "1m"];

      for (const interval of intervals) {
        if (await exists(`${table}_${interval}`)) {
          // a continuous aggregate must be renamed via ALTER MATERIALIZED VIEW: before timescaledb 2.15.3 ALTER TABLE renames
          // only the postgres view and leaves the old name in the timescale catalog (the aggregate is then not found by name)
          const isAggregate = (await query(
            `SELECT 1 FROM timescaledb_information.continuous_aggregates WHERE view_schema = 'metrics' AND view_name = $1`,
            [`${table}_${interval}`],
          )).length > 0;
          await query(`ALTER ${isAggregate ? 'MATERIALIZED VIEW' : 'TABLE'} metrics.${table}_${interval} RENAME TO ${newTableName}_${interval};`);
        }
      }

      await query(`ALTER TABLE metrics.${table} RENAME TO ${newTableName};`);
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

  /**
   * Renames a subsystem of a hw type in the DB: the perf table metrics_<hwType>_<subsystem> with its aggregates,
   * the subsystems row (+ acl), object_items, tool definitions scoped by hw_type + subsystem and stored page URLs.
   * item_ids stay as they are. Safe to re-run; for down() call it with the names swapped.
   * The class definition, perf entity and collector have to be renamed in the same change.
   */
  public static async renameSubsystem(hwType: string, oldSubsystem: string, newSubsystem: string, dataSource: any): Promise<void> {
    const params = [hwType, oldSubsystem, newSubsystem];

    // perf table + aggregates; an empty target table (created by the app before the migration ran) is dropped first
    const table = `metrics_${hwType}_${oldSubsystem}`;
    const newTable = `metrics_${hwType}_${newSubsystem}`;
    if (await this.tableExists(table, dataSource, 'metrics') && await this.tableExists(newTable, dataSource, 'metrics')) {
      const [{ has_data }] = await dataSource.query(`SELECT EXISTS (SELECT 1 FROM metrics.${newTable} LIMIT 1) AS has_data`);
      if (has_data) {
        console.warn(`[DatabaseHelper] [renameSubsystem] both metrics.${table} and metrics.${newTable} contain data, perf table not renamed`);
      } else {
        await this.deletePerfTable(newTable, dataSource);
      }
    }
    if (!await this.tableExists(newTable, dataSource, 'metrics')) {
      await this.renamePerfTable(table, newTable, dataSource);
    }

    // subsystems + acl (FK without ON UPDATE CASCADE): new row -> acl -> delete the old row
    await dataSource.query(`
      INSERT INTO public.subsystems (hw_type, subsystem, label, properties)
      SELECT hw_type, $3, label, properties FROM public.subsystems WHERE hw_type = $1 AND subsystem = $2
      ON CONFLICT (hw_type, subsystem) DO NOTHING
    `, params);
    await dataSource.query(`UPDATE public.acl SET subsystem = $3 WHERE hw_type = $1 AND subsystem = $2`, params);
    await dataSource.query(`DELETE FROM public.subsystems WHERE hw_type = $1 AND subsystem = $2`, params.slice(0, 2));

    await dataSource.query(`UPDATE public.object_items SET subsystem = $3 WHERE hw_type = $1 AND subsystem = $2`, params);

    // the subsystem inside the JSON data of exports / report items (before their subsystem column changes)
    for (const table of ['exports', 'report_items']) {
      await dataSource.query(`
        UPDATE public.${table}
        SET data = replace(data::text, '"subsystem": ' || to_jsonb($2::text)::text, '"subsystem": ' || to_jsonb($3::text)::text)::jsonb
        WHERE hw_type = $1 AND subsystem = $2 AND data IS NOT NULL
      `, params);
    }
    await dataSource.query(`
      UPDATE public.exports
      SET data = jsonb_set(data #- ARRAY['properties', $2::text], ARRAY['properties', $3::text], data -> 'properties' -> $2::text)
      WHERE hw_type = $1 AND subsystem = $2 AND jsonb_typeof(data -> 'properties') = 'object' AND data -> 'properties' ? $2::text
    `, params);

    // tool definitions with hw_type + subsystem columns
    const subsystemTables = [
      'alerting_groups', 'custom_groups', 'report_items', 'exports', 'dashboard_custom_graphs', 'tag_value_rules',
      'item_property_change_filter_rules', 'otel_export_selections', 'device_group_hw_alerting',
    ];
    for (const table of subsystemTables) {
      await dataSource.query(`UPDATE public.${table} SET subsystem = $3 WHERE hw_type = $1 AND subsystem = $2`, params);
    }

    // stored API page URLs: /api/menu/v1/page/<hw>/<subsystem>[-<page>][?...|#...]
    const apiUrl = `(/${this.regexEscape(hwType)}/)${this.regexEscape(oldSubsystem)}([-?#]|$)`;
    for (const table of ['dashboard_page_items', 'grafana_items']) {
      await dataSource.query(`UPDATE public.${table} SET url = regexp_replace(url, $1, '\\1' || $2 || '\\2') WHERE url ~ $1`, [apiUrl, newSubsystem]);
    }
    await dataSource.query(`
      UPDATE public.dashboard_items
      SET options = jsonb_set(options, '{url}', to_jsonb(regexp_replace(options ->> 'url', $1, '\\1' || $2 || '\\2')))
      WHERE jsonb_typeof(options) = 'object' AND options ->> 'url' ~ $1
    `, [apiUrl, newSubsystem]);

    // menu favorites hold the browser URL (/<class>/device/<label>/<subsystem>[-<page>]?item_id=...), often without
    // the hw type -> only rows of items of the hw type, the subsystem must be the last path segment;
    // url is part of the PK, so a row whose new URL already exists is skipped
    const favoriteUrl = `/${this.regexEscape(oldSubsystem)}((-[A-Za-z0-9_]+)?([?#]|$))`;
    await dataSource.query(`
      UPDATE public.menu_favorites f
      SET url = regexp_replace(f.url, $2, '/' || $3 || '\\1')
      FROM public.object_items o
      WHERE o.item_id = f.item_id AND o.hw_type = $1 AND f.url ~ $2
        AND NOT EXISTS (
          SELECT 1 FROM public.menu_favorites d
          WHERE d.user_id = f.user_id AND d.label = f.label AND d.url = regexp_replace(f.url, $2, '/' || $3 || '\\1')
        )
    `, [hwType, favoriteUrl, newSubsystem]);
  }

  private static regexEscape(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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

  static async changeIds(hwType: string, subsystem: string, ids: { [oldId: string]: string; }, queryRunner: QueryRunner, intervals = ["1d", "6h", "1h", "20m", "5m", "1m"]): Promise<void> {
    try {
      const batchSize = 1000;
      type Batch = { oldIds: string[], newIds: string[]; };
      const batches: Batch[] = [];
      let currentBatch: Batch = { oldIds: [], newIds: [] };

      for (const oldId in ids) {
        currentBatch.oldIds.push(oldId);
        currentBatch.newIds.push(ids[oldId]);

        if (currentBatch.oldIds.length === batchSize) {
          batches.push(currentBatch);
          currentBatch = { oldIds: [], newIds: [] };
        }
      }

      if (currentBatch.oldIds.length > 0) {
        batches.push(currentBatch);
      }

      for (const batch of batches) {
        await queryRunner.query(`UPDATE public.object_items AS t SET item_id = c.item_id
          FROM unnest($1::varchar[], $2::varchar[]) AS c(old_item_id, item_id)
          WHERE c.old_item_id = t.item_id
          AND NOT EXISTS (SELECT 1 FROM public.object_items oi WHERE oi.item_id = c.item_id);`,
          [batch.oldIds, batch.newIds]
        );
      }

      const tmpTable = `temp_${hwType}_${subsystem}_id_change`;
      await queryRunner.query(`CREATE TABLE ${tmpTable} (old_item_id varchar, item_id varchar);`);
      for (const batch of batches) {
        await queryRunner.query(`INSERT INTO ${tmpTable} SELECT * FROM unnest($1::varchar[], $2::varchar[]);`, [batch.oldIds, batch.newIds]);
      }

      let tableColumns: string[] = (await queryRunner.query(`SELECT column_name FROM information_schema.columns WHERE table_schema = 'metrics' AND table_name = 'metrics_${hwType}_${subsystem}_5m';`)).map((c: any) => c.column_name);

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

        await queryRunner.query(`
          INSERT INTO queue.task_queue (type, payload, status, number_of_items, priority)
          VALUES ('sql_commands', '${json}', 'pending', 1, 16)
        `);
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