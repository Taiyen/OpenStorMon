import { RequestBuilder, RequestMethod } from '../../request/request.builder';
import { PROTO } from '../../common/hostcfgs/hostcfgData.types';
import { getDataSource } from '../../config/dataSource';
import { Dashboard } from '../../entity/dashboard.entity';
import { DashboardGraphContent, DashboardWrapper } from './DashboardWrapper';
import { GrafanaItem } from '../../entity/grafanaItem.entity';
import { Request } from 'express';
import { Unit } from '@dto/subsystemMetricsResponse.dto';
import { SHORTCUT, UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { IsNull, Not, In, DataSource } from 'typeorm';
import { DashboardItem } from '@entity/dashboardItem.entity';
import { DashboardGroup } from '@entity/dashboardGroup.entity';
import { Settings } from '../configuration/Settings';
import { DashboardFolder } from '@entity/dashboardFolder.entity';
import { CreateGrafanaGraphDTO, CreateGrafanaTableDTO, DashboardGraph, FindGrafanaItem, GrafanaTreeItem } from '@dto/dashboard.dto';
import { CapacityTableBox, FourGraphBox, Page, MetricAggregate, TableBox, CapacityTableHeader } from '@dto/pageResponse.dto';
import { User } from '@entity/user.entity';
import { Group } from '@entity/group.entity';
import { MenuHandler } from '../menu/MenuHandler';
import { NotFoundException } from '@nestjs/common';
import { BOX_TYPE, TABLE_STYLE_CLASS } from '@const/pageResponse.constants';
import { DashboardPageItem } from "../../entity/dashboardPageItem.entity";
import { ITableColumn, Table as MenuTable } from "../menu/menu/Table";
import { AlertingGroup } from "../../entity/alertingGroup.entity";
import { ALERT_LEVEL } from "../../common/constants/alerting.constants";
import { STATUS } from "../../common/constants/healthStatus.constants";

interface GrafanaDashboardRequest {
  dashboard: GrafanaDashboard;
  message: string;
  overwrite: boolean;
  folderUid?: string;
}

interface GrafanaDashboard {
  //id: number;
  title: string;
  uid: string;
  version: number;
  panels: GrafanaDashboardPanel[];
  schemaVersion: 40;
  time?: {
    from: 'now-24h';
    to: 'now';
  };
  timezone: 'browser';
}

interface GrafanaDashboardPanel {
  id: number;
  title: string;
  type: 'timeseries' | 'table';
  datasource: GrafanaDatasource;
  pluginVersion: string;
  timeFrom?: string;
  targets: GrafanaDashboardPanelTarget[];
  gridPos: {
    h: number;
    w: number;
    x: number;
    y: number;
  };
}

interface GrafanaDatasource {
  type: string;
  uid: string;
  url?: string;
}

interface GrafanaDashboardPanelTarget {
  columns: GrafanaDashboardPanelTargetColumn[];
  csv_options: {
    delimiter: string; // ";"
  };
  datasource: GrafanaDatasource;
  format: 'timeseries' | 'table';
  parser: 'simple';
  source: 'url';
  type: 'csv';
  uql: 'parse-json';
  url: string;
  url_options: GrafanaUrlOptions;
}

interface GrafanaUrlOptions {
  body_content_type: 'application/json';
  body_type: 'raw';
  data: {};
  method: 'POST';
}

interface GrafanaDashboardPanelTargetColumn {
  selector: string;
  text: string;
  type: string;
}

interface GraphMetric {
  metric: string;
  metricSelector: string;
  stacked?: boolean;
  type?: 'area' | 'line';
  color?: string;
  aggregate?: MetricAggregate;
}

interface TableMetric extends GraphMetric {
  id: string; // "id": "unit"
  value: string; // "value": "bytes"
}

interface Graph {
  source?: CreateGrafanaGraphDTO;
  itemIds: string[];
  metrics: GraphMetric[];
  label: string;
  id: string;
  grid: GraphGrid;
  unit: Unit;
  stacked: boolean;
  interval: string;
  aggregated: boolean;
}

interface Table {
  source?: CreateGrafanaTableDTO;
  metrics: TableMetric[];
  headers: string[];
  grid: GraphGrid;
  columns: GrafanaDashboardPanelTargetColumn[];
  type: 'capacity_table' | 'alerting_table';
}

interface GraphGrid {
  x?: number;
  y?: number;
  h: number;
  w: number;
}

interface GrafanaIntegration {
  protocol: string;
  host: string;
  port: string;
  token: string;
  sync: boolean;
  folder?: string;
  folder_id?: string;
  user_id?: number;
}

interface GrafanaResponse {
  message?: string;
  messageId?: string;
  statusCode?: string;
}

interface GrafanaDashboardPanelOverride {
  matcher: {
    id: string;
    options: string;
  };
  properties: {
    id: string;
    value: string | number;
  }[];
}

interface GrafanaDashboardPanelTransformation {
  id: string;
  options: {
    conversions: {
      targetField: string;
      destinationType: string;
      dateFormat?: string;
    }[];
    fields: {};
  };
}

export class Grafana {
  private static VERSION = 13;

  public static async check(sync: boolean = false, userId?: number): Promise<boolean> {
    const integration = await this.getIntegration();
    if (integration === null || integration === undefined) {
      return false;
    }
    if (userId && integration.user_id !== userId) {
      return false;
    }
    if (sync && !integration.sync) {
      return false;
    }
    return true;
  }

  public static async import(type: 'graph' | 'table', data: CreateGrafanaGraphDTO | CreateGrafanaTableDTO, request: Request) {
    const integration = await this.getIntegration();

    if (!integration) {
      throw new Error('Grafana integration not found');
    }

    let newPanel: GrafanaDashboardPanel;

    // get page metrics
    if (type === 'graph') {
      const graphData = data as CreateGrafanaGraphDTO;
      const dashboardGraph: Partial<DashboardPageItem> = {
        tab: graphData.tab,
        subtab: graphData.subtab ?? undefined,
        url: graphData.url,
        interval: graphData.interval,
        tabId: graphData.tabId ?? undefined
      };
      const fourGraphBox = (await DashboardWrapper.getGraph({}, request, undefined, undefined, dashboardGraph)) as DashboardGraph;
      if (!fourGraphBox || !fourGraphBox.metrics[0]?.metric) {
        throw new Error('Graph not found');
      }

      const graph = this.makeGraphObject(fourGraphBox, dashboardGraph, undefined, graphData);

      const panels = await this.getGraphs([graph]);
      if (!panels[0]) {
        throw new Error('Failed to generate grafana panel');
      } else {
        newPanel = panels[0];
      }
    } else if (type === 'table') {
      const tableData = data as CreateGrafanaTableDTO;

      let table: Table;
      if (!tableData.url) {
        // alerting table
        const alertingTableBox = await this.getAlertingTable();
        table = this.makeTableObject(alertingTableBox, undefined, tableData);
      } else {
        const capacityTableBox = await this.getCapacityTableFromUrl(request, tableData.url, tableData.tab, tableData.subtab, tableData.id, tableData.tabId);
        table = this.makeTableObject(capacityTableBox, undefined, tableData);
      }

      if (!table) {
        throw new Error('Failed to generate table from the request');
      }

      const panels = await this.getTables([table]);

      if (!panels[0]) {
        throw new Error('Failed to generate grafana panel');
      } else {
        newPanel = panels[0];
      }
    }

    const apiRequest = (
      await RequestBuilder.simpleRequest(
        {
          protocol: integration.protocol === 'https' ? PROTO.HTTPS : PROTO.HTTP,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${integration.token}`,
          },
          url: `${integration.protocol}://${integration.host}:${integration.port}/api/dashboards/uid/${data.grafana_dashboard_uid}`,
          timeout: 20000,
          method: RequestMethod.GET,
        },
        true
      )
    ).body;

    const response = this.parseAndCheckResponse(apiRequest);

    if (response.dashboard) {
      const dashboard: GrafanaDashboard = response.dashboard;

      if (!dashboard.panels) {
        dashboard.panels = [];
      }

      if (data.url || !dashboard.panels.find(p => p.title === newPanel.title)) {
        dashboard.panels.push(newPanel);
      }

      //console.log(JSON.stringify(response, null, 2));

      const graphRequest = (
        await RequestBuilder.simpleRequest(
          {
            protocol: integration.protocol === 'https' ? PROTO.HTTPS : PROTO.HTTP,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${integration.token}`,
            },
            url: `${integration.protocol}://${integration.host}:${integration.port}/api/dashboards/db`,
            body: JSON.stringify({
              ...response,
              message: 'automatically imported OpenStorMon Dashboard',
              folderUid: response.meta?.folderUid ?? undefined,
            }),
            timeout: 20000,
            method: RequestMethod.POST,
          },
          true
        )
      ).body;

      if (graphRequest) {
        const graphResponse = this.parseAndCheckResponse(graphRequest);

        if (graphResponse.status === 'success') {
          await getDataSource()
            .getRepository(GrafanaItem)
            .save({
              grafana_dashboard_uid: data.grafana_dashboard_uid,
              url: data.url,
              tab: data.tab,
              subtab: data.subtab ?? undefined,
              interval: type === 'graph' ? ((data as CreateGrafanaGraphDTO).interval ?? undefined) : undefined,
              type: type === 'table' ? data.url ? 'capacity_table' : 'alerting_table' : 'graph',
              id: type === 'table' ? ((data as CreateGrafanaTableDTO).id ?? undefined) : undefined,
              tabId: data.tabId ?? undefined
            });
          return;
        }
      }
    }

    throw new Error('Failed to import graph');
  }

  public static async findDashboards(grafanaItems: GrafanaItem[]): Promise<FindGrafanaItem[]> {
    const integration = await this.getIntegration();

    if (!integration) {
      throw new Error('Grafana integration not found');
    }

    let fGraphs: FindGrafanaItem[] = [];
    let found: string[] = [];

    const request = (
      await RequestBuilder.simpleRequest(
        {
          protocol: integration.protocol === 'https' ? PROTO.HTTPS : PROTO.HTTP,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${integration.token}`,
          },
          url: `${integration.protocol}://${integration.host}:${integration.port}/api/search/`,
          timeout: 20000,
          method: RequestMethod.GET,
        },
        true
      )
    ).body;

    const response = this.parseAndCheckResponse(request);
    const dashboards = response.filter((dash) => grafanaItems.map((g) => g.grafana_dashboard_uid).includes(dash.uid));

    for (const dashboard of dashboards) {
      const items = grafanaItems.filter((g) => g.grafana_dashboard_uid === dashboard.uid);
      const apiRequest = (
        await RequestBuilder.simpleRequest(
          {
            protocol: integration.protocol === 'https' ? PROTO.HTTPS : PROTO.HTTP,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${integration.token}`,
            },
            url: `${integration.protocol}://${integration.host}:${integration.port}/api/dashboards/uid/${dashboard.uid}`,
            timeout: 20000,
            method: RequestMethod.GET,
          },
          true
        )
      ).body;

      const tagetDashboard = this.parseAndCheckResponse(apiRequest);
      if (tagetDashboard?.dashboard?.panels) {
        for (const panel of tagetDashboard?.dashboard?.panels) {
          const body = panel.targets?.[0]?.url_options?.data;
          if (body) {
            const requestBody = JSON.parse(body);
            const item = items.find((g) => {
              if (g.subtab && g.subtab !== requestBody.subtab) {
                return false;
              }
              if (g.id && g.id !== requestBody.id) {
                return false;
              }
              return g.url === requestBody.url && g.tab === requestBody.tab
                || g.id?.length === 36 && g.grafana_dashboard_uid === requestBody.uid; // uuid = alerting table
            });
            if (item) {
              fGraphs.push({
                dashboard: {
                  grafana_dashboard_uid: dashboard.uid,
                  label: dashboard.title,
                },
                grafana_item_uid: item.grafana_item_uid,
                interval: item.interval,
                id: item.id,
              });
              found.push(item.grafana_item_uid);
            }
          }
        }
      }
    }

    const notFound = grafanaItems.filter((g) => !found.includes(g.grafana_item_uid));
    if (notFound.length >= 1) {
      await getDataSource()
        .getRepository(GrafanaItem)
        .delete(notFound.map((g) => g.grafana_item_uid));
    }

    return fGraphs;
  }

  public static async syncDashboardTree() {
    const integration = await this.getIntegration();

    if (!integration) {
      throw new Error('Grafana integration not found');
    }

    if (!integration.user_id) {
      throw new Error('Sync user not found');
    }

    const user = await getDataSource()
      .getRepository(User)
      .findOne({
        where: {
          user_id: integration.user_id,
        },
        relations: {
          groups: true,
        },
      });

    const request: Request = {
      session: {
        userId: integration.user_id,
      },
    } as unknown as Request; // Fake request object to identify user by id

    const createdUids = await this.getAllUids();

    const rootFolders = await getDataSource()
      .getTreeRepository(DashboardFolder)
      .findRoots({
        relations: ['dashboards', 'dashboards.parent', 'dashboards.dashboard_groups', 'dashboards.dashboard_groups.dashboard_items'],
      });
    for (const rootFolder of rootFolders) {
      if (
        (!rootFolder.group_id && rootFolder.user_id !== integration.user_id) ||
        (rootFolder.group_id && !user.groups.map((g) => g.group_id).includes(rootFolder.group_id))
      ) {
        continue;
      }

      if (createdUids.includes(rootFolder.dashboard_folder_id)) {
        await this.deleteFolder(rootFolder.dashboard_folder_id);
      }
      await this.syncFolder('create', rootFolder);

      const folder = await getDataSource()
        .getTreeRepository(DashboardFolder)
        .findDescendantsTree(rootFolder, {
          relations: ['dashboards', 'dashboards.parent', 'dashboards.dashboard_groups', 'dashboards.dashboard_groups.dashboard_items'],
        });

      folder.children.forEach(async (childFolder) => {
        await this.findChildrenAndSyncFolder(childFolder, folder.dashboard_folder_id, request);
      });
      rootFolder.dashboards.forEach(async (dashboard) => {
        await this.syncDashboard(dashboard, request, integration);
      });
    }

    const rootDashboards = await getDataSource()
      .getRepository(Dashboard)
      .find({
        where: [
          {
            parent: IsNull(),
            user_id: integration.user_id,
            group_id: IsNull(),
          },
          {
            parent: IsNull(),
            group_id: In(user.groups.map((g) => g.group_id)),
          },
        ],
        relations: {
          dashboard_groups: {
            dashboard_items: true,
          },
          parent: true,
        },
      });
    rootDashboards.forEach(async (rootDashboard) => {
      await this.syncDashboard(rootDashboard, request, integration, rootDashboard.group_id ?? undefined);
    });
  }

  private static async findChildrenAndSyncFolder(
    folder: DashboardFolder,
    parentId: string,
    request: Request,
    integration?: GrafanaIntegration
  ) {
    await this.syncFolder('create', folder, parentId);
    folder.dashboards.forEach(async (dashboard) => {
      await this.syncDashboard(dashboard, request, integration);
    });
    for (const childFolder of folder.children) {
      await this.findChildrenAndSyncFolder(childFolder, folder.dashboard_folder_id, request);
    }
    return;
  }

  public static async syncRootFolder() {
    const integration = await this.getIntegration();

    if (!integration) {
      throw new Error('Grafana integration not found');
    }

    // search
    const response = (
      await RequestBuilder.simpleRequest(
        {
          protocol: integration.protocol === 'https' ? PROTO.HTTPS : PROTO.HTTP,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${integration.token}`,
          },
          url: `${integration.protocol}://${integration.host}:${integration.port}/api/folders/`,
          timeout: 20000,
          method: RequestMethod.GET,
        },
        true
      )
    ).body;

    let folders: { uid: string; title: string; }[] = [];
    if (response) {
      folders = this.parseAndCheckResponse(response);
    }

    const defaultId = 'xormon-default-folder';
    if (!folders.find((folder) => folder.uid === defaultId)) {
      // create new folder
      await this.folderRequest('create', integration.folder, defaultId, undefined);
      await Settings.save({
        GRAFANA_FOLDER_ID: defaultId,
      });
    } else {
      await this.folderRequest('update', integration.folder, defaultId, undefined);
    }
  }

  public static async sync(dashboard_id?: string, dashboard_item_id?: string, dashboard_group_id?: string) {
    const request: Request = {
      session: {
        userId: 1,
      },
    } as unknown as Request; // Fake request object to identify user by id

    if (!dashboard_id && dashboard_item_id) {
      const dashboardItem = await getDataSource()
        .getRepository(DashboardItem)
        .findOne({
          where: {
            dashboard_item_id: dashboard_item_id,
          },
          relations: {
            dashboard_group: true,
          },
        });
      dashboard_id = dashboardItem?.dashboard_group?.dashboard_id;
    } else if (!dashboard_id && dashboard_group_id) {
      const dashboardGroup = await getDataSource().getRepository(DashboardGroup).findOneBy({
        dashboard_group_id: dashboard_group_id,
      });
      dashboard_id = dashboardGroup?.dashboard_id;
    }

    if (!dashboard_id) {
      throw new Error('Dashboard not found');
    }

    const dashboard = await getDataSource()
      .getRepository(Dashboard)
      .findOne({
        where: {
          dashboard_id: dashboard_id,
        },
        relations: {
          dashboard_groups: {
            dashboard_items: true,
          },
          parent: true,
        },
      });

    return await this.syncDashboard(dashboard, request);
  }

  public static async delete(id: string): Promise<void> {
    const integration = await this.getIntegration();

    if (!integration) {
      throw new Error('Grafana integration not found');
    }

    const request = (
      await RequestBuilder.simpleRequest(
        {
          protocol: integration.protocol === 'https' ? PROTO.HTTPS : PROTO.HTTP,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${integration.token}`,
          },
          url: `${integration.protocol}://${integration.host}:${integration.port}/api/dashboards/uid/${id}`,
          timeout: 20000,
          method: RequestMethod.DELETE,
        },
        true
      )
    ).body;

    const response = JSON.parse(request);

    // add err handling pls
  }

  private static makeTableObject(capacityTable: CapacityTableBox | TableBox, grid?: GraphGrid, source?: CreateGrafanaTableDTO): Table {
    let metrics: TableMetric[] = [];
    let headers: string[] = [];
    let columns: GrafanaDashboardPanelTargetColumn[] = [];
    let i = 0;
    for (const header of capacityTable.header) {
      const value = header.value;
      //if (!header.number && i < 2) {
      if (!header.number) {
        headers.push(value);
      } else {
        metrics.push({
          id: 'unit',
          metric: value,
          metricSelector: value,
          value: value.includes('Days')
            ? 'd'
            : value.includes('[%]') || (header as CapacityTableHeader).thermometer || value.includes("Rate")
              ? 'percent'
              : header.shortcut === SHORTCUT[UNIT.ratio]
                ? 'short'
                : 'bytes',
        });
      }

      columns.push({
        selector: value,
        text: value,
        type: header.number ? 'number' : 'string',
      });

      i++;
    }

    return {
      source: source ?? undefined,
      metrics: metrics,
      headers: headers,
      grid: grid ?? undefined,
      columns: [],
      type: source?.url ? 'capacity_table' : 'alerting_table',
    };
  }

  private static makeGraphObject(
    fourGraphBox: DashboardGraph,
    dashboardItem: Partial<DashboardPageItem>,
    grid?: GraphGrid,
    source?: CreateGrafanaGraphDTO
  ): Graph {
    return {
      id: !source ? dashboardItem.dashboard_item_id : undefined,
      label: fourGraphBox.graphLabel,
      itemIds: fourGraphBox.uuids,
      metrics: fourGraphBox.metrics.map((metric) => {
        return {
          metric: metric.metric,
          metricSelector: `${metric.metric}${metric.shortcut ? ` [${metric.shortcut}]` : ``}`,
          type: metric.type ?? 'line',
          stacked: metric.stacked ?? false,
          color: metric.color ?? undefined,
          aggregate: metric.aggregate ?? undefined,
        };
      }),
      grid: grid ?? undefined,
      unit: fourGraphBox.metrics[0].unit,
      stacked: fourGraphBox.metrics.find((m) => m.stacked === true) !== undefined,
      interval: dashboardItem.interval as string,
      source: source ?? undefined,
      aggregated:
        (fourGraphBox.aggregated && fourGraphBox.metrics.find((m) => ['sum', 'avg'].includes(m.aggregate)) === undefined) ?? false,
    };
  }

  public static async syncDashboard(dashboard: Dashboard, request: Request, integration?: GrafanaIntegration, groupId?: number) {
    try {
      let graphs: Graph[] = [];
      let x = 0,
        y = 0;
      for (const dashboardGroup of dashboard.dashboard_groups) {
        for (const dashboardItem of dashboardGroup.dashboard_items) {
          const fourGraphBox = (await DashboardWrapper.getGraph(dashboardItem, request)) as DashboardGraph;
          if (fourGraphBox && fourGraphBox.metrics[0]?.metric) {
            graphs.push(
              this.makeGraphObject(fourGraphBox, dashboardItem, {
                h: 6,
                w: 8,
                x: x,
                y: y,
              })
            );

            if (x >= 16) {
              x = 0;
              y += 6;
            } else {
              x += 8;
            }
          }
        }
      }
      return await this.makeRequest(dashboard, graphs, integration, groupId ?? undefined);
    } catch (e) {
      console.error(e);
      console.error(`[GrafanaDashboardSync] Error: ${e.message}`);
      return;
    }
  }

  public static async updateDashboardGraph(dashboardId: string, definition: { tab?: string, newTab?: string, subTab?: string, newSubTab?: string, tabId?: string, newTabId?: string; }, dataSource?: DataSource) {
    const integration = await this.getIntegration(dataSource);

    if (!integration) {
      throw new Error('Grafana integration not found');
    }

    const apiRequest = (
      await RequestBuilder.simpleRequest(
        {
          protocol: integration.protocol === 'https' ? PROTO.HTTPS : PROTO.HTTP,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${integration.token}`,
          },
          url: `${integration.protocol}://${integration.host}:${integration.port}/api/dashboards/uid/${dashboardId}`,
          timeout: 20000,
          method: RequestMethod.GET,
        },
        true
      )
    ).body;

    let whereParams = [{ key: 'tab', arg: 'tab', newArg: 'newTab' }, { key: 'subtab', arg: 'subTab', newArg: 'newSubTab' }, { key: 'tabId', arg: 'tabId', newArg: 'newTabId' }];

    const response = this.parseAndCheckResponse(apiRequest);

    if (response.dashboard) {
      const dashboard: GrafanaDashboard = response.dashboard;

      if (!dashboard.panels) {
        dashboard.panels = [];
      }

      if (dashboard.panels) {
        for (const panel of dashboard.panels) {
          for (const target of panel.targets) {
            const data = target.url_options?.data;
            if (data) {
              const parsedData = JSON.parse(data as string);
              let skip = false;
              //console.log(parsedData);
              for (const whereParam of whereParams) {
                if (definition[whereParam.arg] && definition[whereParam.arg] !== parsedData[whereParam.key]) {
                  //console.log(`Skip: ${definition[whereParam.arg]} = ${parsedData[whereParam.arg]}]}`);
                  skip = true;
                  break;
                }
              }
              if (!skip) {
                for (const whereParam of whereParams) {
                  if (definition[whereParam.newArg]) {
                    parsedData[whereParam.key] = definition[whereParam.newArg];
                  }
                }

                target.url_options.data = JSON.stringify(parsedData);

                // update request
                const updateResponse = await RequestBuilder.simpleRequest(
                  {
                    protocol: integration.protocol === 'https' ? PROTO.HTTPS : PROTO.HTTP,
                    headers: {
                      'Content-Type': 'application/json',
                      Authorization: `Bearer ${integration.token}`,
                    },
                    url: `${integration.protocol}://${integration.host}:${integration.port}/api/dashboards/db`,
                    body: JSON.stringify(response),
                    timeout: 20000,
                    method: RequestMethod.POST,
                  },
                  true
                );

                //console.log(updateResponse);
              }
            }
          }
        }
      }
    }
  }

  public static async getIntegration(dataSource?: DataSource): Promise<GrafanaIntegration> {
    const settings = await Settings.get({
      prefix: 'GRAFANA'
    }, dataSource);

    if (!settings.GRAFANA_HOST || !settings.GRAFANA_PORT || !settings.GRAFANA_TOKEN) {
      //throw new Error("Grafana settings not found");
      return null;
    }

    let user_id: number;
    if (settings.GRAFANA_USER_ID) {
      const user = await getDataSource().getRepository(User).findOneBy({
        user_id: +settings.GRAFANA_USER_ID,
      });
      if (user) {
        user_id = user.user_id;
      }
    }

    return {
      protocol: settings.GRAFANA_PROTOCOL ?? 'http',
      host: settings.GRAFANA_HOST,
      port: settings.GRAFANA_PORT,
      token: settings.GRAFANA_TOKEN,
      sync: settings.GRAFANA_SYNC && (settings.GRAFANA_SYNC === 'true' || settings.GRAFANA_SYNC === '1'),
      folder: settings.GRAFANA_FOLDER,
      folder_id:
        settings.GRAFANA_FOLDER &&
          settings.GRAFANA_FOLDER.length >= 1 &&
          settings.GRAFANA_FOLDER_ID &&
          settings.GRAFANA_FOLDER_ID.length > 0
          ? settings.GRAFANA_FOLDER_ID
          : undefined,
      user_id: user_id,
    };
  }

  private static async getDatasource(): Promise<GrafanaDatasource> {
    const integration = await this.getIntegration();

    if (!integration) {
      throw new Error('Grafana integration not found');
    }

    const response = (
      await RequestBuilder.simpleRequest(
        {
          protocol: integration.protocol === 'https' ? PROTO.HTTPS : PROTO.HTTP,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${integration.token}`,
          },
          url: `${integration.protocol}://${integration.host}:${integration.port}/api/datasources`,
          timeout: 20000,
          method: RequestMethod.GET,
        },
        true
      )
    ).body;

    if (response) {
      const datasources = this.parseAndCheckResponse(response);

      const datasource = datasources.find((datasource: any) => datasource.name === 'xormon');
      if (!datasource) {
        throw new Error('“xormon” datasource not found');
      }

      return {
        type: datasource.type,
        uid: datasource.uid,
        url: datasource.url,
      };
    }

    throw new Error('Grafana datasource not found');
  }

  private static async makeRequest(dashboard: Dashboard, graphs: Graph[], integration?: GrafanaIntegration, groupId?: number) {
    if (!integration) {
      integration = await this.getIntegration();
    }

    if (!integration) {
      throw new Error('Grafana integration not found');
    }

    const body: GrafanaDashboardRequest = {
      dashboard: {
        //id: 1,
        title: dashboard.label,
        uid: dashboard.dashboard_id,
        version: this.VERSION,
        panels: await this.getGraphs(graphs),
        schemaVersion: 40,
        time: {
          from: 'now-24h',
          to: 'now',
        },
        timezone: 'browser',
      },
      message: 'automatically imported OpenStorMon Dashboard',
      overwrite: true,
      folderUid: dashboard.parent
        ? dashboard.parent.dashboard_folder_id
        : groupId
          ? `group-folder-${groupId}`
          : integration.folder_id
            ? integration.folder_id
            : undefined,
    };

    //console.log(JSON.stringify(body));

    return (
      await RequestBuilder.simpleRequest(
        {
          protocol: integration.protocol === 'https' ? PROTO.HTTPS : PROTO.HTTP,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${integration.token}`,
          },
          url: `${integration.protocol}://${integration.host}:${integration.port}/api/dashboards/db`,
          body: JSON.stringify(body),
          timeout: 20000,
          method: RequestMethod.POST,
        },
        true
      )
    ).body;
  }

  private static async getTables(tables: Table[]): Promise<GrafanaDashboardPanel[]> {
    const datasource = await this.getDatasource();

    return tables.map((table, index) => {
      let overrides: GrafanaDashboardPanelOverride[] = [];
      let transformations: GrafanaDashboardPanelTransformation[] = [];
      for (const metric of table.metrics) {
        overrides.push({
          matcher: {
            id: 'byName',
            options: metric.metric.replace("\n", ""),
          },
          properties: [
            {
              id: metric.id,
              value: metric.value,
            },
          ],
        });
      }

      if (table.type === 'alerting_table') {
        overrides.push({
          "matcher": { "id": "byName", "options": "Status" },
          "properties": [
            { "id": "custom.cellOptions", "value": { "type": "color-text" } as any },
            {
              "id": "mappings", "value": [
                {
                  "type": "value", "options": {
                    "0": { "text": "●", "color": "green" },
                    "1": { "text": "●", "color": "red" }
                  }
                }
              ] as any // sorry
            }
          ]
        });
        overrides.push({
          "matcher": { "id": "byName", "options": "Last Trigger" },
          "properties": [
            { "id": "unit", "value": "dateTimeAsIso" }
          ]
        });
        transformations.push({
          "id": "convertFieldType",
          "options": {
            "conversions": [
              {
                "targetField": "Last Trigger",
                "destinationType": "time",
                "dateFormat": "X"
              }
            ],
            "fields": {}
          }
        });
      }

      return {
        datasource: {
          type: datasource.type,
          uid: datasource.uid,
        },
        id: index,
        title: table.type === 'capacity_table' ? 'Capacity' : 'Alerting',
        type: 'table',
        pluginVersion: '11.4.0',
        targets: this.getTableTargets(table, datasource),
        gridPos: table.grid
          ? {
            h: table.grid.h,
            w: table.grid.w,
            x: table.grid.x,
            y: table.grid.y,
          }
          : {
            // default w/h
            h: 6,
            w: 20,
            x: undefined,
            y: undefined,
          },
        fieldConfig: {
          overrides: overrides,
        },
        transformations: transformations.length ? transformations : undefined
      };
    });
  }

  private static async getGraphs(graphs: Graph[]): Promise<GrafanaDashboardPanel[]> {
    const datasource = await this.getDatasource();

    return graphs.map((graph, index) => {
      let timeFrom = '24h';
      if (graph.interval === 'week') {
        timeFrom = '7d';
      } else if (graph.interval === 'month') {
        timeFrom = '30d';
      } else if (graph.interval === 'year') {
        timeFrom = '365d';
      }

      const alone = graph.metrics.find((m) => ['sum', 'avg'].includes(m.aggregate)) !== undefined && graph.metrics.length === 1;

      return {
        datasource: {
          type: datasource.type,
          uid: datasource.uid,
        },
        id: index,
        title: graph.label,
        type: 'timeseries',
        pluginVersion: '11.4.0',
        timeFrom: timeFrom,
        targets: this.getGraphTargets(graph, datasource),
        gridPos: graph.grid
          ? {
            h: graph.grid.h,
            w: graph.grid.w,
            x: graph.grid.x,
            y: graph.grid.y,
          }
          : {
            // default w/h
            h: 6,
            w: 8,
            x: undefined,
            y: undefined,
          },
        fieldConfig: {
          defaults: {
            unit: graph.unit ? this.getUnit(graph.unit) : undefined,
            fillOpacity: graph.stacked ? 100 : undefined,
            custom: graph.stacked ? this.getStackedCustomFieldConfig() : undefined,
          },
          overrides: graph.aggregated ? [] : graph.metrics.map((metric) => this.genMetricOverride(metric, alone)),
        },
      };
    });
  }

  private static genMetricOverride(metric: GraphMetric, alone: boolean = false): GrafanaDashboardPanelOverride {
    const override = {
      matcher: {
        id: 'byRegexp',
        options: alone ? `.*` : `.*${metric.metric}`,
      },
      properties: [],
    };

    override.properties.push({
      id: 'custom.stacking',
      value: {
        group: 'A',
        mode: metric.stacked ? 'normal' : 'none',
      },
    });

    override.properties.push({
      id: 'custom.fillOpacity',
      value: metric.type === 'area' ? 80 : 0,
    });

    if (metric.color) {
      override.properties.push({
        id: 'color',
        value: {
          fixedColor: metric.color,
          mode: 'fixed',
        },
      });
    }

    return override;
  }

  private static getStackedCustomFieldConfig() {
    return {
      axisBorderShow: false,
      axisCenteredZero: false,
      axisColorMode: 'text',
      axisLabel: '',
      axisPlacement: 'auto',
      barAlignment: 0,
      barWidthFactor: 0.6,
      drawStyle: 'line',
      fillOpacity: 100,
      gradientMode: 'none',
      hideFrom: {
        legend: false,
        tooltip: false,
        viz: false,
      },
      insertNulls: false,
      lineInterpolation: 'linear',
      lineStyle: {
        fill: 'solid',
      },
      lineWidth: 1,
      pointSize: 5,
      scaleDistribution: {
        type: 'linear',
      },
      showPoints: 'auto',
      spanNulls: false,
      stacking: {
        group: 'A',
        mode: 'normal',
      },
      thresholdsStyle: {
        mode: 'off',
      },
    };
  }

  private static getUnit(unit: Unit): string {
    if (unit === 'bytes' || unit === 'bytes_per_second') {
      return 'decbytes';
    } else if (unit === 'hertz') {
      return 'rothz';
    } else if (unit === 'IOPS' || unit === 'io_per_second') {
      return 'iops';
    } else if (unit === 'millisecond') {
      return 'ms';
    } else if (unit === 'percent') {
      return 'percent';
    }
  }

  private static getTableTargets(table: Table, datasource: GrafanaDatasource): GrafanaDashboardPanelTarget[] {
    return [
      {
        columns: table.columns,
        csv_options: {
          delimiter: ';',
        },
        datasource: {
          type: datasource.type,
          uid: datasource.uid,
        },
        format: 'table',
        parser: 'simple',
        source: 'url',
        type: 'csv',
        uql: 'parse-json',
        url: table.type === 'capacity_table'
          ? `${datasource.url}/api/public/v1/exporter/capacity_table`
          : `${datasource.url}/api/public/v1/exporter/alerting_table`,
        url_options: {
          body_content_type: 'application/json',
          body_type: 'raw',
          data: JSON.stringify({
            url: table.source.url,
            tab: table.source.tab,
            subtab: table.source.subtab,
            tabId: table.source.tabId,
            id: table.source.id,
            guid: table.source.grafana_dashboard_uid,
          }),
          method: 'POST',
        },
      },
    ];
  }

  private static getGraphTargets(graph: Graph, datasource: GrafanaDatasource): GrafanaDashboardPanelTarget[] {
    const columns: GrafanaDashboardPanelTargetColumn[] = [
      {
        selector: 'time',
        text: '',
        type: 'timestamp',
      },
      {
        selector: 'item',
        text: 'Item',
        type: 'string',
      },
      {
        selector: 'parent',
        text: 'Parent',
        type: 'string',
      },
    ].concat(
      graph.metrics.map((metric) => {
        return {
          selector: metric.metricSelector,
          text: metric.metric,
          type: 'number',
        };
      })
    );

    return [
      {
        columns: columns,
        csv_options: {
          delimiter: ';',
        },
        datasource: {
          type: datasource.type,
          uid: datasource.uid,
        },
        format: 'timeseries',
        parser: 'simple',
        source: 'url',
        type: 'csv',
        uql: 'parse-json',
        url: `${datasource.url}/api/public/v1/exporter/dashboard_graph`,
        url_options: {
          body_content_type: 'application/json',
          body_type: 'raw',
          data: JSON.stringify(
            graph.source
              ? {
                url: graph.source.url,
                tab: graph.source.tab,
                subtab: graph.source.subtab,
                tabId: graph.source.tabId,
                interval: graph.source.interval,
              }
              : {
                dashboard_graph_id: graph.id,
                dashboard_item_id: graph.id,
              }
          ),
          method: 'POST',
        },
      },
    ];
  }

  public static async syncFolder(type: 'create' | 'update', dashboardFolder: Partial<DashboardFolder>, parentId?: string) {
    return await this.folderRequest(
      type,
      dashboardFolder.label,
      dashboardFolder.dashboard_folder_id,
      parentId,
      dashboardFolder.group_id ?? undefined
    );
  }

  private static async folderRequest(type: 'create' | 'update', title: string, uid: string, parentId: string, groupId?: number) {
    const integration = await this.getIntegration();

    if (groupId && !parentId) {
      const group = await getDataSource().getRepository(Group).findOneBy({
        group_id: groupId,
      });
      if (group) {
        const groupFolderId = `group-folder-${groupId}`;
        await this.folderRequest(type, group.name, groupFolderId, undefined);
        parentId = groupFolderId;
      }
    }

    let version: number;
    if (type === 'update') {
      const folder = (
        await RequestBuilder.simpleRequest(
          {
            protocol: integration.protocol === 'https' ? PROTO.HTTPS : PROTO.HTTP,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${integration.token}`,
            },
            url: `${integration.protocol}://${integration.host}:${integration.port}/api/folders/${uid}`,
            timeout: 20000,
            method: RequestMethod.GET,
          },
          true
        )
      ).body;

      const body = this.parseAndCheckResponse(folder);
      if (body && body.version) {
        version = body.version;
      }
    }

    return (
      await RequestBuilder.simpleRequest(
        {
          protocol: integration.protocol === 'https' ? PROTO.HTTPS : PROTO.HTTP,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${integration.token}`,
          },
          url: `${integration.protocol}://${integration.host}:${integration.port}/api/folders${type === 'update' ? `/${uid}` : ''}`,
          body: JSON.stringify({
            title: title,
            uid: uid,
            version: version ?? undefined,
            parentUid: parentId
              ? parentId
              : parentId === null
                ? undefined
                : integration.folder_id
                  ? integration.folder_id !== uid
                    ? integration.folder_id
                    : undefined
                  : undefined,
          }),
          timeout: 20000,
          method: type === 'create' ? RequestMethod.POST : RequestMethod.PUT,
        },
        true
      )
    ).body;
  }

  public static async deleteFolder(dashboardFolderId: string) {
    const integration = await this.getIntegration();

    return (
      await RequestBuilder.simpleRequest(
        {
          protocol: integration.protocol === 'https' ? PROTO.HTTPS : PROTO.HTTP,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${integration.token}`,
          },
          url: `${integration.protocol}://${integration.host}:${integration.port}/api/folders/${dashboardFolderId}`,
          timeout: 20000,
          method: RequestMethod.DELETE,
        },
        true
      )
    ).body;
  }

  public static parseAndCheckResponse(response: string) {
    try {
      const parsed = JSON.parse(response);
      if (parsed.messageId) {
        if (parsed.messageId === 'api-key.invalid') {
          throw new Error(parsed.message);
        }
      }
      return parsed;
    } catch (e) {
      console.error(`[Grafana] Error parsing response: ${response}`);
      console.error(e);
      throw e;
    }
  }

  public static async getAllUids(): Promise<string[]> {
    const integration = await this.getIntegration();

    if (!integration) {
      throw new Error('Grafana integration not found');
    }

    const response = (
      await RequestBuilder.simpleRequest(
        {
          protocol: integration.protocol === 'https' ? PROTO.HTTPS : PROTO.HTTP,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${integration.token}`,
          },
          url: `${integration.protocol}://${integration.host}:${integration.port}/api/search/`,
          timeout: 20000,
          method: RequestMethod.GET,
        },
        true
      )
    ).body;

    if (response) {
      const items = this.parseAndCheckResponse(response);

      return items.map((item) => item.uid);
    }
  }

  public static async getTree(): Promise<GrafanaTreeItem[]> {
    const integration = await this.getIntegration();

    if (!integration) {
      throw new Error('Grafana integration not found');
    }

    const response = (
      await RequestBuilder.simpleRequest(
        {
          protocol: integration.protocol === 'https' ? PROTO.HTTPS : PROTO.HTTP,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${integration.token}`,
          },
          url: `${integration.protocol}://${integration.host}:${integration.port}/api/search/?limit=5000`,
          timeout: 20000,
          method: RequestMethod.GET,
        },
        true
      )
    ).body;

    if (response) {
      const items = this.parseAndCheckResponse(response);

      const rootItems = items
        .filter((item) => !item.folderUid)
        .map((child) => {
          return {
            type: child.type === 'dash-folder' ? 'folder' : 'dashboard',
            uid: child.uid,
            label: child.title,
          };
        });

      return this.findTreeChildren(rootItems, items);
    }

    throw new Error('No items found');
  }

  private static findTreeChildren(level: GrafanaTreeItem[], items: any[]): GrafanaTreeItem[] {
    for (const levelItem of level) {
      if (levelItem.type === 'folder') {
        const children: GrafanaTreeItem[] = items
          .filter((child) => child.folderUid === levelItem.uid)
          .map((child) => {
            return {
              type: child.type === 'dash-folder' ? 'folder' : 'dashboard',
              uid: child.uid,
              label: child.title,
            };
          });
        if (children && children.length > 0) {
          levelItem.children = this.findTreeChildren(children, items);
        }
      }
    }

    return level;
  }

  static async getAlertingTable(data: boolean = false, guid?: string): Promise<TableBox> {
    let table = new MenuTable()
      .addHeader({ value: 'Label' })
      .addHeader({ value: 'Status', styleClass: TABLE_STYLE_CLASS.healthStatus })
      .addHeader({ value: 'Severity' })
      .addHeader({ value: 'Last Trigger', unit: UNIT.timestamp, number: data ? true : undefined });

    if (data && guid) {
      const grafanaItems = await getDataSource().getRepository(GrafanaItem).find({
        where: {
          grafana_dashboard_uid: guid,
          type: 'alerting_table',
        }
      });

      const alerts = await getDataSource().getRepository(AlertingGroup).find({
        relations: {
          _dashboard_alerts: true,
          alerts: true
        }, where: {
          alerting_group_id: In(grafanaItems.map((item) => item.id))
        }
      });

      const scoring = {
        [ALERT_LEVEL.undefined]: 1,
        [ALERT_LEVEL.info]: 2,
        [ALERT_LEVEL.warning]: 3,
        [ALERT_LEVEL.minor]: 4,
        [ALERT_LEVEL.major]: 5,
        [ALERT_LEVEL.critical]: 6
      };

      let rows: ITableColumn[][] = [];
      for (const alert of alerts) {
        // find triggered with the highest severity
        const triggeredAlerts = alert.alerts?.filter(a => a.triggered > (Date.now() / 1000) - a.repeat * 60).sort((a, b) => scoring[b.level] - scoring[a.level]);
        const triggeredAlert = triggeredAlerts?.length > 0 ? triggeredAlerts[0] : null;
        //const triggeredAlert = alert.alerts?.find(a => a.triggered > (Date.now() / 1000) - a.repeat * 60);
        rows.push([
          { value: alert.label, order: 0 },
          { value: triggeredAlert ? "1" : "0", order: 1, bgStatus: triggeredAlert ? STATUS.CRITICAL : STATUS.OK },
          { value: triggeredAlert ? triggeredAlert.level : "", order: 2 },
          { value: triggeredAlert ? triggeredAlert.triggered : "", order: 3 },
        ]);
      }
      // sort by bgStatus, STATUS.CRITICAL first, then by last triggered, then by label
      rows.sort((a, b) => {
        if (a[1].bgStatus === STATUS.CRITICAL && b[1].bgStatus !== STATUS.CRITICAL) {
          return -1;
        } else if (a[1].bgStatus !== STATUS.CRITICAL && b[1].bgStatus === STATUS.CRITICAL) {
          return 1;
        } else {
          return (b[3].value as number) - (a[3].value as number) || (a[0].value as string).localeCompare((b[0].value) as string);
        }
      });
      table.addRows(rows);
    }

    return table.generateBox();
  }

  static async getCapacityTableFromUrl(
    request: Request,
    url: string,
    tab: string,
    subtab?: string,
    id?: string,
    tabId?: string
  ): Promise<CapacityTableBox | null> {
    const { type, itemId, hwType } = DashboardWrapper.parsePageUrl(url);

    const menuHandler = new MenuHandler(hwType, request);

    let page: Page;
    try {
      page = await menuHandler.getPage(type, itemId);
    } catch (e) {
      console.error('[DashboardWrapper] Error getting page', e);
      return null;
    }

    let table: CapacityTableBox | undefined;

    if (tabId) {
      let fTab = page.tabs.find((t) => t.tabId === tabId);
      if (!fTab) {
        for (const tab of page.tabs) {
          if (tab.subTabs && tab.subTabs.length > 0) {
            fTab = tab.subTabs.find((t) => t.tabId === tabId);
            break;
          }
        }
      }

      if (fTab) {
        table = fTab.content.find((b) => b.type === BOX_TYPE.CapacityTableBox && (b as CapacityTableBox).id === id) as CapacityTableBox;
      }

    } else {
      const fTab = page.tabs.find((t) => t.title === tab);
      if (!fTab) {
        throw new NotFoundException();
      }

      if (subtab) {
        const fSubtab = fTab.subTabs.find((t) => t.title === subtab);
        if (!fSubtab) {
          throw new NotFoundException();
        }
        table = fSubtab.content.find((b) => b.type === BOX_TYPE.CapacityTableBox && (b as CapacityTableBox).id === id) as CapacityTableBox;
      } else {
        table = fTab.content.find((b) => b.type === BOX_TYPE.CapacityTableBox && (b as CapacityTableBox).id === id) as CapacityTableBox;
      }
    }

    if (!table) {
      throw new NotFoundException();
    }

    return table;
  };
}
