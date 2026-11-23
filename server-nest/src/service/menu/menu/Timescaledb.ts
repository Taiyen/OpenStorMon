import { BOX_TYPE, CHART_TYPE, GRAPH_INTERVAL, UNIT_PREFIX } from '@const/pageResponse.constants';
import { MenuItem, MenuLink } from '@dto/menuResponse.dto';
import { ChartType, FourGraphBox, GraphBaseInterval, HtmlTextBox, Metric, MultiGraphBox, Page, SubTab, Tab, TableBox } from '@dto/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemProperty } from '@entity/itemProperty.entity';
import { ItemRelation } from '@entity/itemRelation.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { Color } from '@const/color.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants';
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { In, Not } from 'typeorm';
import { HeaderDefinition, Table } from './Table';
import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";

// menu folders
export class TimescaledbFolder {
  hwType: string = 'timescaledb';
  children?: Array<MenuItem>;

  objectItemsRepository = getDataSource().getRepository(ObjectItem);
  itemRelationsRepository = getDataSource().getRepository(ItemRelation);
}

export class TimescaledbRootFolder extends TimescaledbFolder {
  async getChildren() {
    let menuItems = [];

    let hwTypes = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: 'hw_type',
    });
    for (let hwType of hwTypes) {
      let path = this.hwType + '/hw-type?item_id=' + hwType.item_id;
      menuItems.push(new MenuLink(hwType.label, path, 'hw-type', hwType.item_id));
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class TimescaledbPage {
  hwType: string = 'timescaledb';
  page: Page;

  objectItemsRepository = getDataSource().getRepository(ObjectItem);
  itemRelationsRepository = getDataSource().getRepository(ItemRelation);

  async getPath() {
    let root = new TimescaledbRootFolder();
    let menuItems = await root.getChildren();
    return menuItems;
  }
}

export abstract class TimescaledbSingleItemPage extends TimescaledbPage {
  subsystem: string;
  itemId: string;

  constructor(itemId: string) {
    super();
    this.itemId = itemId;
  }

  async getPath() {
    let menuItems = await super.getPath();
    return menuItems;
  }
}

export class TimescaledbHwtypePage extends TimescaledbSingleItemPage {
  subsystem: string = 'hw_type';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });

    let title = 'HW TYPE ' + (item !== null ? item.label : this.itemId);

    const childrenIds = (await this.itemRelationsRepository.find({ where: { parent: this.itemId } })).map((item) => item.child);
    const subsystemsIds = (await this.objectItemsRepository.find({ where: { item_id: In(childrenIds), subsystem: 'subsystem' } })).map(
      (item) => item.item_id
    );

    let tabs: Tab[] = [];
    tabs.push({
      title: 'Size',
      content: [
        {
          type: BOX_TYPE.MultiGraphBox,
          graphs: [
            {
              interval: GRAPH_INTERVAL.month,
              metrics: [new TimescaledbMetrics.Metric('hw_type', 'size').getGraph(CHART_TYPE.area, false, 0, Color.metric.primary)],
              uuids: [this.itemId],
              aggregated: true,
            },
            {
              interval: GRAPH_INTERVAL.year,
              metrics: [new TimescaledbMetrics.Metric('hw_type', 'size').getGraph(CHART_TYPE.area, false, 0, Color.metric.primary)],
              uuids: [this.itemId],
              aggregated: true,
            },
          ],
        } as MultiGraphBox<GraphBaseInterval>,
        {
          type: BOX_TYPE.SingleGraphBox,
          interval: GRAPH_INTERVAL.month,
          metrics: [new TimescaledbMetrics.Metric('hw_type', 'size').getGraph(CHART_TYPE.area, true, 0)],
          uuids: subsystemsIds,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }

  async getPath() {
    let menuItems = await super.getPath();
    return menuItems;
  }
}
export class TimescaledbSelfmonitoringPage extends TimescaledbSingleItemPage {
  subsystem: string = 'db';

  async getPage() {
    let title = 'DB';

    let uuid = this.itemId ? this.itemId : 'selfmonitdb';
    let sizeSubtabs: Tab[] = [];

    const hwTypes = await this.objectItemsRepository.find({
      where: {
        hw_type: 'timescaledb',
        subsystem: 'hw_type',
        label: Not('undefined'),
      }
    });
    const metric = {
      metric: 'size',
      unit: UNIT.bytes,
      shortcut: SHORTCUT.bytes,
      label: 'Size',
      type: 'area',
      defaultPrefix: UNIT_PREFIX.gibi,
      defaultPrecision: 2,
      stacked: false,
      order: 0
    } as Metric;

    sizeSubtabs.push({
      title: 'DB Size',
      tabId: 'db-size',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new TimescaledbMetrics.Metric('db', 'size').getGraph(CHART_TYPE.line, false, 0, Color.metric.primary)],
          uuids: [uuid],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    sizeSubtabs.push({
      title: 'HWType Size',
      tabId: 'db-hwtype-size',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [{
            ...metric,
            stacked: true,
          }],
          uuids: hwTypes.map(item => item.item_id),
          aggregated: true,
        } as FourGraphBox,
      ],
    });
    sizeSubtabs.push({
      title: 'Disk',
      tabId: 'db-disk',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new TimescaledbMetrics.Metric('db', 'diskused').getGraph(CHART_TYPE.area, true, 0, Color.metric.data.capacity.used),
            await new TimescaledbMetrics.Metric('db', 'diskfree').getGraph(CHART_TYPE.area, true, 1, Color.metric.data.capacity.free),
            await new TimescaledbMetrics.Metric('db', 'disktotal').getGraph(CHART_TYPE.line, false, 2, Color.metric.data.capacity.total),
          ],
          uuids: [uuid],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    let dbSubtabs: SubTab[] = [...sizeSubtabs];
    dbSubtabs.push({
      title: 'Sessions',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            // await new TimescaledbMetrics.Metric('db', 'numbackends').getGraph(CHART_TYPE.area, false, 6, Color.timescaleDb.metric.sessions.numbackends),
            await new TimescaledbMetrics.Metric('db', 'active').getGraph(CHART_TYPE.area, false, 5, Color.timescaleDb.metric.sessions.active),
            await new TimescaledbMetrics.Metric('db', 'idle').getGraph(CHART_TYPE.area, false, 4, Color.timescaleDb.metric.sessions.idle),
            await new TimescaledbMetrics.Metric('db', 'idleintransaction').getGraph(CHART_TYPE.area, false, 3, Color.timescaleDb.metric.sessions.idleintransaction),
            await new TimescaledbMetrics.Metric('db', 'idleintransactionaborted').getGraph(CHART_TYPE.area, false, 2, Color.timescaleDb.metric.sessions.idleintransactionaborted),
            await new TimescaledbMetrics.Metric('db', 'fastpathfunctioncall').getGraph(CHART_TYPE.area, false, 1, Color.timescaleDb.metric.sessions.fastpathfunctioncall),
            await new TimescaledbMetrics.Metric('db', 'disabled').getGraph(CHART_TYPE.area, false, 0, Color.timescaleDb.metric.sessions.disabled),
          ],
          uuids: [uuid],
          aggregated: false,
        } as FourGraphBox,
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new TimescaledbMetrics.Metric('db', 'sessions').getGraph(CHART_TYPE.line, false, 3),
            await new TimescaledbMetrics.Metric('db', 'sessionsabandoned').getGraph(CHART_TYPE.line, false, 2),
            await new TimescaledbMetrics.Metric('db', 'sessionsfatal').getGraph(CHART_TYPE.line, false, 1),
            await new TimescaledbMetrics.Metric('db', 'sessionskilled').getGraph(CHART_TYPE.line, false, 0),
          ],
          uuids: [uuid],
          aggregated: false,
        } as FourGraphBox,
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new TimescaledbMetrics.Metric('db', 'activetime').getGraph(CHART_TYPE.line, false, 1),
            await new TimescaledbMetrics.Metric('db', 'idleintransactiontime').getGraph(CHART_TYPE.line, false, 0),
          ],
          uuids: [uuid],
          aggregated: false,
        } as FourGraphBox,
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new TimescaledbMetrics.Metric('db', 'connectionratio').getGraph(CHART_TYPE.area, false, 0),
          ],
          uuids: [uuid],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    dbSubtabs.push({
      title: 'Txn',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new TimescaledbMetrics.Metric('db', 'xactrollback').getGraph(CHART_TYPE.line, true, 0, Color.timescaleDb.metric.txn.xactrollback),
            await new TimescaledbMetrics.Metric('db', 'xactcommit').getGraph(CHART_TYPE.line, true, 1, Color.timescaleDb.metric.txn.xactcommit),
          ],
          uuids: [uuid],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    dbSubtabs.push({
      title: 'Locks',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new TimescaledbMetrics.Metric('db', 'deadlocks_max').getGraph(CHART_TYPE.line, false, 0, Color.timescaleDb.metric.locks.deadlocks_max),
            await new TimescaledbMetrics.Metric('db', 'relation').getGraph(CHART_TYPE.line, false, 1, Color.timescaleDb.metric.locks.relation),
            await new TimescaledbMetrics.Metric('db', 'extend').getGraph(CHART_TYPE.line, false, 2, Color.timescaleDb.metric.locks.extend),
            await new TimescaledbMetrics.Metric('db', 'page').getGraph(CHART_TYPE.line, false, 3, Color.timescaleDb.metric.locks.page),
            await new TimescaledbMetrics.Metric('db', 'tuple').getGraph(CHART_TYPE.line, false, 4, Color.timescaleDb.metric.locks.tuple),
            await new TimescaledbMetrics.Metric('db', 'object').getGraph(CHART_TYPE.line, false, 5, Color.timescaleDb.metric.locks.object),
            await new TimescaledbMetrics.Metric('db', 'userlock').getGraph(CHART_TYPE.line, false, 6, Color.timescaleDb.metric.locks.userlock),
            await new TimescaledbMetrics.Metric('db', 'lockwaiters_max').getGraph(CHART_TYPE.line, false, 7),
          ],
          uuids: [uuid],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    dbSubtabs.push({
      title: 'Tuples',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new TimescaledbMetrics.Metric('db', 'tupreturned').getGraph(CHART_TYPE.line, false, 4),
            await new TimescaledbMetrics.Metric('db', 'tupfetched').getGraph(CHART_TYPE.line, false, 3),
            await new TimescaledbMetrics.Metric('db', 'tupinserted').getGraph(CHART_TYPE.line, false, 2),
            await new TimescaledbMetrics.Metric('db', 'tupupdated').getGraph(CHART_TYPE.line, false, 1),
            await new TimescaledbMetrics.Metric('db', 'tupdeleted').getGraph(CHART_TYPE.line, false, 0),
          ],
          uuids: [uuid],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    dbSubtabs.push({
      title: 'IO',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new TimescaledbMetrics.Metric('db', 'blksread').getGraph(CHART_TYPE.line, false, 1),
            await new TimescaledbMetrics.Metric('db', 'blkshit').getGraph(CHART_TYPE.line, false, 0),
          ],
          uuids: [uuid],
          aggregated: false,
        } as FourGraphBox,
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new TimescaledbMetrics.Metric('db', 'blkreadtime').getGraph(CHART_TYPE.line, false, 1),
            await new TimescaledbMetrics.Metric('db', 'blkwritetime').getGraph(CHART_TYPE.line, false, 0),
          ],
          uuids: [uuid],
          aggregated: false,
        } as FourGraphBox,
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new TimescaledbMetrics.Metric('db', 'checkpointwritetime').getGraph(CHART_TYPE.line, false, 1),
            await new TimescaledbMetrics.Metric('db', 'checkpointsynctime').getGraph(CHART_TYPE.line, false, 0),
          ],
          uuids: [uuid],
          aggregated: false,
        } as FourGraphBox,
        // block IO latency, disabled until track_io_timing=on is on, waiting for nex appliance to force these metrics
        // {
        //   type: BOX_TYPE.FourGraphBox,
        //   metrics: [
        //     await new TimescaledbMetrics.Metric('db', 'readlatency').getGraph(CHART_TYPE.line, false, 2, Color.metric.data.latency.read),
        //     await new TimescaledbMetrics.Metric('db', 'writelatency').getGraph(CHART_TYPE.line, false, 1, Color.metric.data.latency.write),
        //     await new TimescaledbMetrics.Metric('db', 'totallatency').getGraph(CHART_TYPE.line, false, 0),
        //   ],
        //   uuids: [uuid],
        //   aggregated: false,
        // } as FourGraphBox,
      ],
    });
    dbSubtabs.push({
      title: 'WAL',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new TimescaledbMetrics.Metric('db', 'walbytes').getGraph(CHART_TYPE.area, false, 1),
            await new TimescaledbMetrics.Metric('db', 'slotretainedbytes').getGraph(CHART_TYPE.line, false, 0),
          ],
          uuids: [uuid],
          aggregated: false,
        } as FourGraphBox,
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new TimescaledbMetrics.Metric('db', 'archiverfailedcount').getGraph(CHART_TYPE.line, false, 1),
            await new TimescaledbMetrics.Metric('db', 'inactiveslots').getGraph(CHART_TYPE.line, false, 0),
          ],
          uuids: [uuid],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    dbSubtabs.push({
      title: 'Activity age',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new TimescaledbMetrics.Metric('db', 'maxqueryage_max').getGraph(CHART_TYPE.line, false, 2),
            await new TimescaledbMetrics.Metric('db', 'maxtxnage_max').getGraph(CHART_TYPE.line, false, 1),
            await new TimescaledbMetrics.Metric('db', 'maxidletxnage_max').getGraph(CHART_TYPE.line, false, 0),
          ],
          uuids: [uuid],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    dbSubtabs.push({
      title: 'Vacuum',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new TimescaledbMetrics.Metric('db', 'deadtuples').getGraph(CHART_TYPE.line, false, 0),
          ],
          uuids: [uuid],
          aggregated: false,
        } as FourGraphBox,
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new TimescaledbMetrics.Metric('db', 'oldestxminage').getGraph(CHART_TYPE.line, false, 0),
          ],
          uuids: [uuid],
          aggregated: false,
        } as FourGraphBox,
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new TimescaledbMetrics.Metric('db', 'vacuumsrunning').getGraph(CHART_TYPE.line, false, 0),
          ],
          uuids: [uuid],
          aggregated: false,
        } as FourGraphBox,
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new TimescaledbMetrics.Metric('db', 'frozenxidage').getGraph(CHART_TYPE.line, false, 0),
          ],
          uuids: [uuid],
          aggregated: false,
        } as FourGraphBox,
        (await gen_table('deadtuples', 'selfmonitdb', {
          'Namespace': 'Namespace',
          'Name': 'Name',
          'Dead tuples': 'Dead tuples',
          'Live tuples': 'Live tuples',
          'Last vacuum': 'Last vacuum'
        })).generateBox(),
      ],
    });
    dbSubtabs.push({
      title: 'Health',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new TimescaledbMetrics.Metric('db', 'checksumfailures').getGraph(CHART_TYPE.line, false, 3),
            await new TimescaledbMetrics.Metric('db', 'invalidindexes').getGraph(CHART_TYPE.line, false, 2),
            await new TimescaledbMetrics.Metric('db', 'preparedxacts').getGraph(CHART_TYPE.line, false, 1),
            await new TimescaledbMetrics.Metric('db', 'resetdetected').getGraph(CHART_TYPE.line, false, 0),
          ],
          uuids: [uuid],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    dbSubtabs.push({
      title: 'Timescale jobs',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new TimescaledbMetrics.Metric('db', 'failedjobs').getGraph(CHART_TYPE.line, false, 1),
            await new TimescaledbMetrics.Metric('db', 'runningjobs').getGraph(CHART_TYPE.line, false, 0),
          ],
          uuids: [uuid],
          aggregated: false,
        } as FourGraphBox,
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new TimescaledbMetrics.Metric('db', 'totalfailures').getGraph(CHART_TYPE.line, false, 0),
          ],
          uuids: [uuid],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    let serverTable = await gen_table('relations', 'selfmonitdb', {
      'Namespace': 'Namespace',
      'Name': 'Name',
      'Type': 'Type',
      'Size': 'Size[MiB]',
      'Pages': 'Pages',
      'Rows': 'Rows',
      'Dead tuples': 'Dead tuples'
    });

    dbSubtabs.push({
      title: 'Relations',
      content: [serverTable.generateBox()],
    });

    let mainConf = await gen_table('main', 'selfmonitdb', {
      'max_connections': 'Max connections',
      'max_worker_processes': 'Max workers',
      'deadlock_timeout': 'Deadlock timeout',
      'shared_buffers': 'Shared buffers',
      'work_mem': 'Work memory ',
      'temp_buffers': 'Temp buffers',
      'maintenance_work_mem': 'Maintenance work mem',
      'autovacuum_work_mem': 'Autovacuum work mem',
      'wal_buffers': 'WAL buffers',
      'effective_cache_size': 'Effective cache size',
      'random_page_cost': 'Random page cost',
      'min_wal_size': 'Min WAL size',
      'max_wal_size': 'Max WAL size',
      'wal_sync_method': 'WAL sync method',
    });

    dbSubtabs.push({
      title: 'DB configuration',
      content: [mainConf.generatePivotBox()],
    });


    let result = await getXormonDBAdvisor();

    dbSubtabs.push({
      title: 'Advisor',
      content: [
        result.table,
        {
          type: BOX_TYPE.HtmlTextBox,
          html: `
          <div style="text-align:center;">
            Run these commands as user postgres(or another superuser):<br>
            After running these commands, you will need to restart your database to apply the changes!<br>
            <br>
            <p style="display:inline-block; text-align:left; margin:0 auto;">
              ${result.psql}
            </p>
          </div>
          `,
        } as HtmlTextBox,
      ],
    });

    const tabs: Tab[] = [{
      title: 'Database',
      content: [],
      subTabs: dbSubtabs,
    }];
    this.page = new Page(title, tabs);
    return this.page;
  }

  async getPath() {
    let menuItems = await super.getPath();
    return menuItems;
  }
}


async function getXormonDBAdvisor(): Promise<{ table: TableBox, psql: string; }> {
  const itemsPropertiesRepository = getDataSource().getRepository(ItemProperty);

  const rows = await itemsPropertiesRepository.findBy({
    item_id: 'selfmonitdb',
    property_name: In(['main', 'advisor']),
  });
  const mainRes = rows.find((row) => row.property_name === 'main');
  const advisorRes = rows.find((row) => row.property_name === 'advisor');

  let currentConfig: Record<string, string> = {};
  if (mainRes?.property_value) {
    try {
      const parsed = JSON.parse(mainRes.property_value);
      if (Array.isArray(parsed) && parsed.length > 0) {
        currentConfig = parsed[0];
      }
    } catch (_) { }
  }

  const table = new Table();
  table.addHeader({ value: 'Parameter' });
  table.addHeader({ value: 'Raw current value' });
  table.addHeader({ value: 'Recommended' });

  let json: { parameters: { parameter: string; old: string | null; recommended: string; new: string; changed: boolean, unit: string; }[]; } | undefined;

  try {
    if (advisorRes?.property_value) {
      try {
        json = JSON.parse(advisorRes.property_value);
      } catch (_) {
        table.addRow([
          { order: 0, value: 'Failed to parse xmtune.pl output' },
          { order: 1, value: '' },
          { order: 2, value: '' },
        ]);
        return { table: table.generateBox(), psql: "" };

      }
    }

  } catch (e) {

    table.addRow([
      { order: 0, value: 'Advice not yet generated: ' + (e as Error).message },
      { order: 1, value: '' },
      { order: 2, value: '' },
    ]);
    return { table: table.generateBox(), psql: "" };
  }

  if (!json?.parameters) {
    table.addRow([
      { order: 0, value: 'Advice not yet generated' },
      { order: 1, value: '' },
      { order: 2, value: '' },
    ]);
    return { table: table.generateBox(), psql: "" };
  }

  const changed: { key: string; value: string; }[] = [];

  for (const param of json.parameters) {
    const rawCurrent = currentConfig[param.parameter] ?? param.old ?? '-';
    const parsedCurrent = parsePGValue(rawCurrent) + param.unit;
    const presentableRecommended = makeValuePresentable(param.recommended);
    const presentabeCurrent = makeValuePresentable(parsedCurrent);
    const differs = presentabeCurrent !== presentableRecommended;
    const rawBg = differs ? Color.table.background.differs : undefined;
    table.addRow([
      { order: 0, value: param.parameter },
      { order: 1, value: presentabeCurrent, bgColor: rawBg },
      { order: 2, value: presentableRecommended },
    ]);
    if (differs) {
      changed.push({ key: param.parameter, value: param.recommended });
    }
  }

  let psql = ``;
  if (changed.length > 0) {
    for (const { key, value } of changed) {
      psql += `psql -c "ALTER SYSTEM SET ${key} = '${value}';"<br>`;
    }
    //const flags = changed.map(({ key, value }) => `-c "ALTER SYSTEM SET ${key} = '${value}';" `).join('');
    //psql += `\npsql ${flags}`;
  }

  let result = {
    table: table.generateBox(),
    psql: psql
  };

  return result;
}

function makeValuePresentable(value: string) {
  if (value == null) {
    return value;
  }
  if (String(value).endsWith('kB')) {
    return Math.trunc(parseInt(value, 10) / 1024) + 'MB';
  }
  return value;
}

// [suffix, multiplier, caseInsensitive]
const PG_UNITS: [string, number, boolean][] = [
  ['min', 60, false],
  ['TB', 1024 ** 3, true],
  ['GB', 1024 ** 2, true],
  ['MB', 1024, true],
  ['kB', 1, true],
  ['ms', 1, false],
  ['us', 1 / 1000, false],
  ['B', 1 / 1024, true],
  ['d', 86400000, false],
  ['h', 3600000, false],
  ['s', 1000, false],
  ['m', 60, false],
];

function parsePGValue(value: string): number | string {
  if (value == null) {
    return value;
  }
  const trimmed = String(value).trim();
  for (const [suffix, multiplier, ci] of PG_UNITS) {
    const tail = trimmed.slice(-suffix.length);
    if (ci ? tail.toUpperCase() === suffix.toUpperCase() : tail === suffix) {
      const num = parseFloat(trimmed.slice(0, trimmed.length - suffix.length));
      if (!isNaN(num)) {
        const result = Math.trunc(num * multiplier);
        return result;
      }
    }
  }
  return trimmed;
}

async function gen_table(tableType: string, id: string, dict, sortIndex: number = 0, sortRev: boolean = true) {
  const itemsPropertiesRepository = getDataSource().getRepository(ItemProperty);

  // Server
  let serverTable = new Table();
  for (const item in dict) {
    let properties = {};
    let value = dict[item];
    if (value.includes("[MiB]")) {
      value = value.replace('[MiB]','');
      properties = {
        prefix: "Mi",
        unit: "bytes",
        shortcut: "MiB",
        number: true,
      }
    }
    serverTable.addHeader({ property: value, value: value, ...properties});
  }

  let rawProperties = Object.keys(dict);
  let tableRes = await itemsPropertiesRepository.findOneBy({ item_id: id, property_name: tableType });

  if (tableRes) {
    let wholeStuff = JSON.parse(tableRes.property_value);
    for (const dbRow of wholeStuff) {
      let row = [];
      for (const rawHeader of rawProperties) {
        let value = dbRow[rawHeader] ? dbRow[rawHeader] : "";
        row.push({
          value: value,
        });
      }
      serverTable.addRow(row);
    }
    serverTable.sortByIndex(sortIndex, sortRev);
    return serverTable;
  } else {
    let row = [];
    row.push({
      order: 1,
      value: "value",
    });
    return serverTable.addRow(row);
  }
}

export class TimescaledbMetrics {
  static Metric = class extends Metric {
    constructor(subsystem: string, metric: string) {
      super();
      this.metric = metric;
      const definition = MetricsWrapper.getMetric(ClassKey.DATABASE, HwTypeKey.TIMESCALEDB, subsystem, metric);
      if (definition) {
        this.unit = definition.unit;
        this.shortcut = definition.shortcut;
        this.label = definition.label;
        this.defaultPrecision = definition.defaultPrecision ? definition.defaultPrecision : undefined;
        this.defaultPrefix = definition.defaultPrefix ? definition.defaultPrefix : undefined;
      }
    }
    getGraph(type: ChartType, stacked?: boolean, order?: number, color?: string) {
      this.type = type;
      this.stacked = stacked ? stacked : false;
      this.order = order ? order : 0;
      this.color = color;
      return this;
    }
  };
}
