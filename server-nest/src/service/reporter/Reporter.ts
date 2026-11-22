import { REPORT_ITEM_FORMAT, REPORT_ITEM_TYPE } from "@xormon/common/constants/reportItem.constants";
import type { MetricValueTypeField, TopOrderByField } from "@xormon/common/constants/reportItem.constants";
import type { Status } from "@xormon/common/healthStatus.dto";
import { CustomTableDataElement, MultiMetricGraphDataElement, TextStyle } from "@xormon/common/elements/reportItem.elements";
import { PlainReport, TimeRange } from "@xormon/common/report.dto";
import { PlainReportItem } from "@xormon/common/reportItem.dto";
import { TimeseriesItem } from "@xormon/common/timeseriesResponse.dto";
import { getDataSource } from "@xormon/config/dataSource";
import { HwType } from "@entity/hwType.entity";
import { ItemProperty } from "@entity/itemProperty.entity";
import { ObjectItem } from "@entity/objectItem.entity";
import { Report as ReportEntity } from "@entity/report.entity";
import { ReportFile } from "@entity/reportFile.entity";
import { logFormat } from '@xormon/service/log/Format';
import { IConfiguration, IMetric } from '@xormon/service/metrics/Classes';
import { mkdir } from "fs/promises";
import { resolve } from "path";
import { Alignment, CustomTableLayout, Node, Style, TDocumentDefinitions } from "pdfmake/interfaces";
import { pipeline } from "stream/promises";
import { In } from "typeorm";
import { v4 as uuidv4 } from 'uuid';
import * as winston from 'winston';
import { Color } from "@const/color.constants";
import { MetricsWrapper } from "../metrics/MetricsWrapper";
import { collectGraphSeries, deriveGraphModel, getRootParentLabel, GraphModel, GraphRequest, GraphSeries, makeGraphRequest, renderGraphImage, withImageProperties } from "./GraphData";
import { MetricTools } from "./MetricTools";
import reporterConfiguration from './reporter.configuration';

import fs = require("fs");
import pdfMakeForServer = require("pdfmake");
import pdfMakeForBrowser = require("pdfmake/build/pdfmake");
import pdfFonts = require("pdfmake/build/vfs_fonts");
import { CustomGroupWrapper } from "../custom_group/CustomGroupWrapper";
import { ItemGroupWrapper } from "../custom_group/ItemGroupWrapper";
import { Box, CapacityTableBox, OverviewRequest, Page, TableBox, TableGroupBox, HistoricalReportBox, HtmlTextBox } from "@dto/pageResponse.dto";
import { ACLCheck } from "../acl/ACLCheck";
import { raw, Request } from 'express';
import { ClassKey } from "@const/class.constants";;
import { Overview } from "../menu/menu/Overview";
import { User } from "../users/User";
import { User as UserEntity } from "@entity/user.entity";
import { getParentPerItem, isRootSubsystem, RootParents } from "../metrics/Definitions";
import { DeviceStatusBody, HealthStatus } from "../menu/menu/HealthStatus";
import { COLORS } from "@const/healthStatus.constants";
import { LastValueInterval, PerformanceBuilder } from "../metrics/PerformanceBuilder";
import { ExporterValuesEnum } from "@const/exporter.constants";
import { getTableInfoFromJSON } from "../menu/menu/Table";
import { BOX_TYPE } from "@const/pageResponse.constants";
import { License } from "@xormon/config/License";
import { Class } from "@entity/class.entity";
import { Item } from "../configuration/Item";
import { SHORTCUT } from "../../common/constants/subsystemMetricsResponse.constants";



export interface IMultiSpecification {
  [metric: string]: Partial<IMetric>;
}


export interface SpecSort {
  sortBy?: string;
  sortOrder: 'ASC' | 'DESC';
}

interface ItemSpecBase {
  itemIndex: number;
  class: string | null;
  hwType: string | null;
  subsystem: string | null;
  itemGroupId: string | null;
  customGroupId: string | null;
  itemIds?: string[];
  start: number;
  end: number;
  hasTimeScope: boolean;
  source: PlainReportItem;
}

export interface TextSpec extends ItemSpecBase {
  report_type: 'text';
  text: string;
  style?: TextStyle;
}

export interface ConfigTableSpec extends ItemSpecBase {
  report_type: 'configTable';
  propertyKeys?: string[];
  tablePerItem: boolean;
  sort: SpecSort;
}

export interface MetricsTableSpec extends ItemSpecBase {
  report_type: 'metricsTable';
  metrics?: string[];
  orderBy?: MetricValueTypeField;
  sort: SpecSort;
  ownStart: number;
  ownEnd: number;
}

export interface TopTableSpec extends ItemSpecBase {
  report_type: 'topTable';
  metric?: string;
  orderBy?: TopOrderByField;
  maxItems?: number;
  ownStart: number;
  ownEnd: number;
}

export interface CustomTableSpec extends ItemSpecBase {
  report_type: 'customTable';
  tablename?: string;
  sort: SpecSort;
}

export interface MappingTableSpec extends ItemSpecBase {
  report_type: 'mappingTable';
}

export interface HealthStatusTableSpec extends ItemSpecBase {
  report_type: 'healthStatusTable';
  statuses?: Status[];
  ignoreReason?: string;
}

export interface GlobalHealthStatusSpec extends ItemSpecBase {
  report_type: 'globalHealthStatus';
  statuses?: Status[];
  ignoreReason?: string;
}

export interface BoxTableSpec extends ItemSpecBase {
  report_type: 'boxTable';
  box: Box;
}

export interface GraphSpec extends ItemSpecBase {
  report_type: 'graph';
  metric: string;
  maxItems?: number;
  overrideLabel?: string;
}

export interface MultiGraphSpec extends ItemSpecBase {
  report_type: 'multiGraph';
  metrics: string[];
  maxItems?: number;
  overrideLabel?: string;
}

export interface OverviewSpec extends ItemSpecBase {
  report_type: 'overview';
  maxItems?: number;
}

export interface UnsupportedSpec extends ItemSpecBase {
  report_type: 'unsupported';
  specification: string;
}

export type ItemSpec =
  | TextSpec
  | ConfigTableSpec
  | MetricsTableSpec
  | TopTableSpec
  | CustomTableSpec
  | MappingTableSpec
  | HealthStatusTableSpec
  | GlobalHealthStatusSpec
  | BoxTableSpec
  | GraphSpec
  | MultiGraphSpec
  | OverviewSpec
  | UnsupportedSpec;

export type CustomTableData = Awaited<ReturnType<typeof getTableInfoFromJSON>>;

export interface CustomTablesData {
  tableLabel: string;
  // one table per observed item, in observed-items order
  tables: { itemId: string; body: CustomTableData; }[];
}

export interface ConfigTableData {
  configuration: IConfiguration;
  properties: { [itemId: string]: { [propertyName: string]: string; }; };
}


export interface ReportData {
  observedItemsPerSpec: ObjectItem[][];
  itemsById: Map<string, ObjectItem>;
  rootParents: RootParents;
  metricSpecifications: IMultiSpecification[];
  hwTypeLabels: (string | undefined)[];
  configTables: (ConfigTableData | undefined)[];
  metricsTableValues: (any | undefined)[];
  customTables: (CustomTablesData | undefined)[];
  mappingHosts: (ObjectItem[] | undefined)[];
  healthStatuses: (DeviceStatusBody[] | undefined)[];
  topTableValues: (any | undefined)[];
  graphSources: ({ request: GraphRequest; series: GraphSeries; } | undefined)[];
}

export interface TableCellModel {
  text: string;
  style: string;
  alignment?: Alignment;
  fillColor?: string;
  color?: string;
  colSpan?: number;
  rowSpan?: number;
  margin?: number[];
}

export interface TextRenderModel {
  report_type: 'text';
  text: string;
  style: TextStyle | string;
}

export interface TableRenderModel {
  report_type: 'table';
  caption: string;
  additionalText: string;
  head: string[];
  additionalHead?: TableCellModel[];
  rows: (TableCellModel | string)[][];
  includeTextFields: boolean;
}

export interface GraphLegendRow {
  parent?: string;
  label: string;
  metric?: string;
  avg: string | number;
  max: string | number;
  color: string;
}

export interface GraphRenderModel {
  report_type: 'graph';
  caption: string;
  graph: GraphModel;
  image: { format: 'svg' | 'png'; data: string; width?: number; height?: number; };
  legend: { body: GraphLegendRow[]; }[];
  includeMetric: boolean;
  unitString: string;
  includeParent: boolean;
  moreItemsNote?: string;
}

export interface ErrorRenderModel {
  report_type: 'error';
  message: string;
}

export type RenderModel = TextRenderModel | TableRenderModel | GraphRenderModel | ErrorRenderModel;

export class ReporterContext {
  aclGroups: number[];
  user: UserEntity;

  async setUser(request: Request, userId: number) {
    if (userId) {
      this.user = await User.getUserById(userId, true);
    } else {
      this.user = await User.getUserByRequest(request, true);
    }
  }

  setAclGroups(groups?: number[]) {
    if (groups) {
      this.aclGroups = groups;
    } else {
      this.aclGroups = this.user.groups.map((group) => group.group_id);
    }
  }

  getUserTimezone(): string {
    return this.user && 'timezone' in this.user ? this.user.timezone : "Etc/Utc";
  }
}

export interface ReportPlan {
  specs: ItemSpec[];
  warnings: string[];
}

export function planReport(report: PlainReport, now: Date): ReportPlan {
  const warnings: string[] = [];
  let items: PlainReportItem[] = [];
  if (Array.isArray(report.report_items)) {
    items = [...report.report_items];
  } else {
    warnings.push("[GenerateReportWarning]: Report without array of report items.");
  }
  items.sort((a, b) => (a.item_index ?? 0) - (b.item_index ?? 0));

  const specs = items.flatMap((item) => planItem(item, report, now, warnings));

  return { specs, warnings };
}

function makeSpecBase(item: PlainReportItem, report: PlainReport, now: Date): ItemSpecBase {
  const data = (item.data ?? {}) as Record<string, any>;
  const { start, end } = (item.type !== REPORT_ITEM_TYPE.overview && report.time_range)
    ? Reporter.getStartAndEnd(report.time_range, undefined, now)
    : Reporter.getStartAndEnd(data.time_range, data.interval, now);

  return {
    itemIndex: item.item_index ?? 0,
    class: item.class ?? null,
    hwType: item.hw_type ?? null,
    subsystem: item.subsystem ?? null,
    itemGroupId: item.item_group_id ?? null,
    customGroupId: item.custom_group_id ?? null,
    itemIds: data.item_ids,
    start,
    end,
    hasTimeScope: !!(data.interval || data.time_range),
    source: item,
  };
}

function readSort(data: Record<string, any>): SpecSort {
  return {
    sortBy: data.sort_by?.metric ? data.sort_by.metric : undefined,
    sortOrder: data.sort_by?.sort_order ? data.sort_by.sort_order : 'DESC',
  };
}

function normalizeTopMetrics(data: Record<string, any>, warnings: string[]): (string | undefined)[] {
  if (Array.isArray(data.metrics) && data.metrics.length > 0) {
    return data.metrics;
  }
  if (Array.isArray(data.metric) && data.metric.length > 0) {
    warnings.push('Deprecated attribute metric with array used (use metrics instead)');
    return data.metric;
  }
  if (typeof data.metric === "string") {
    warnings.push('Deprecated attribute metric with string used (use metrics with array instead');
    return [data.metric];
  }
  return [undefined];
}

function planItem(item: PlainReportItem, report: PlainReport, now: Date, warnings: string[]): ItemSpec[] {
  const data = (item.data ?? {}) as Record<string, any>;
  const base = makeSpecBase(item, report, now);
  const specification = `${item.format} ${item.type}`;

  if (item.type === REPORT_ITEM_TYPE.overview) {
    return [{ ...base, report_type: 'overview', maxItems: data.maxItems }];
  }

  if (item.type === REPORT_ITEM_TYPE.box) {
    if (data.type === "TableGroupBox") {
      const groupBox = data as TableGroupBox;
      return groupBox.tables.map((table: TableGroupBox['tables'][number]) => ({
        ...base,
        report_type: 'boxTable' as const,
        box: { ...table, type: groupBox.type } as Box,
      }));
    }
    if (data.type === "CapacityTableBox" || data.type === "TableBox" || data.type === "TablePivotBox") {
      return [{ ...base, report_type: 'boxTable', box: data as Box }];
    }
    warnings.push(`Report item with unsupported box type '${data.type}' was dropped`);
    return [];
  }

  const isTopTable = item.format === REPORT_ITEM_FORMAT.table && item.type === REPORT_ITEM_TYPE.top;
  const isCustomGroupGraph = item.format === REPORT_ITEM_FORMAT.graph && item.type === REPORT_ITEM_TYPE.custom_group;
  if (isTopTable || isCustomGroupGraph) {
    if (isCustomGroupGraph) {
      warnings.push(`Report item ${specification} is not supported`);
      return [{ ...base, report_type: 'unsupported', specification }];
    }
    const own = Reporter.getStartAndEnd(data.time_range, data.interval, now);
    return normalizeTopMetrics(data, warnings).map((metric) => ({
      ...base,
      report_type: 'topTable' as const,
      metric,
      orderBy: data.order_by,
      maxItems: data.maxItems,
      ownStart: own.start,
      ownEnd: own.end,
    }));
  }

  if (item.format === REPORT_ITEM_FORMAT.graph) {
    const common = {
      maxItems: data.maxItems,
      overrideLabel: data.overrideLabel,
    };
    if (!Array.isArray(data.metrics)) {
      warnings.push(`Report item ${specification} has no metrics array`);
      return [{ ...base, report_type: 'unsupported', specification }];
    }
    if (item.type === REPORT_ITEM_TYPE.metric) {
      return (data.metrics as string[]).map((metric) => ({
        ...base,
        report_type: 'graph' as const,
        metric,
        ...common,
      }));
    }
    if (item.type === REPORT_ITEM_TYPE.multi_metric) {
      return [{ ...base, report_type: 'multiGraph', metrics: data.metrics, ...common }];
    }
    warnings.push(`Report item ${specification} was dropped (unknown graph type)`);
    return [];
  }

  if (item.format === REPORT_ITEM_FORMAT.text) {
    return [{ ...base, report_type: 'text', text: String(data.text).trim(), style: data.style || undefined }];
  }

  if (item.format === REPORT_ITEM_FORMAT.table) {
    switch (item.type) {
      case REPORT_ITEM_TYPE.custom_table:
        return [{ ...base, report_type: 'customTable', tablename: data.tablename, sort: readSort(data) }];
      case REPORT_ITEM_TYPE.configuration:
        return [{
          ...base,
          report_type: 'configTable',
          propertyKeys: data.property_keys ?? data.properties_key,
          tablePerItem: !!data.tablePerItem,
          sort: readSort(data),
        }];
      case REPORT_ITEM_TYPE.metric: {
        const own = Reporter.getStartAndEnd(data.time_range, data.interval, now);
        return [{
          ...base,
          report_type: 'metricsTable',
          metrics: data.metrics,
          orderBy: data.order_by,
          sort: {
            sortBy: data.sort_by?.metric ? data.sort_by.metric : data.metrics?.[0],
            sortOrder: data.sort_by?.sort_order ? data.sort_by.sort_order : 'DESC',
          },
          ownStart: own.start,
          ownEnd: own.end,
        }];
      }
      case REPORT_ITEM_TYPE.mapping:
        return [{ ...base, report_type: 'mappingTable' }];
      case REPORT_ITEM_TYPE.health_status:
        return [{ ...base, report_type: 'healthStatusTable', statuses: data.statuses, ignoreReason: data.ignore_reason }];
      default:
        return [{ ...base, report_type: 'unsupported', specification }];
    }
  }

  if (item.format === REPORT_ITEM_FORMAT.predefined && item.type === REPORT_ITEM_TYPE.health_status) {
    return [{ ...base, report_type: 'globalHealthStatus', statuses: data.statuses, ignoreReason: data.ignore_reason }];
  }

  warnings.push(`Report item ${specification} is not supported`);
  return [{ ...base, report_type: 'unsupported', specification }];
}

class HwTypeLabel {

  private static data: Array<HwType> = undefined;
  private static hwTypeLabels: Map<string, string> = new Map();
  private static subsystemLabels: Map<string, Map<string, string>> = new Map();

  private static async initialize(hwType, subsystem) {

    HwTypeLabel.data = await getDataSource().getRepository(HwType).find({
      relations: {
        subsystems: true
      }
    });
    for (const hwt of HwTypeLabel.data) {
      HwTypeLabel.hwTypeLabels.set(hwt.hw_type, hwt.label);
      const hwtSubsystemLabels = new Map();
      if (hwt.subsystems) {
        for (const subs of hwt.subsystems) {
          hwtSubsystemLabels.set(subs.subsystem, subs.label);
        }
      }
      HwTypeLabel.subsystemLabels.set(hwt.hw_type, hwtSubsystemLabels);
    }
    return;
  }
  //will leave this code here, just to be sure we dont need it back right away
  static async getLabel(hwType: string, subsystem: string = undefined): Promise<string> {
    if (!HwTypeLabel.data) {
      await HwTypeLabel.initialize(hwType, subsystem);
    }
    return (subsystem && HwTypeLabel.subsystemLabels.get(hwType)?.get(subsystem)) ?? '';
  }
}

const REPORT_TYPES_WITHOUT_ITEMS: ReadonlySet<ItemSpec['report_type']> = new Set(['text', 'globalHealthStatus', 'unsupported', 'overview']);

const REPORT_TYPES_WITH_METRIC_SPECS: ReadonlySet<ItemSpec['report_type']> = new Set(['metricsTable', 'topTable', 'graph', 'multiGraph']);

export async function expandOverviewSpecs(plan: ReportPlan, report: PlainReport, now: Date, request?: Request, reportContext?: ReporterContext): Promise<ReportPlan> {
  if (!plan.specs.some((spec) => spec.report_type === 'overview')) {
    return plan;
  }

  const specs: ItemSpec[] = [];
  const warnings = [...plan.warnings];

  for (const spec of plan.specs) {
    if (spec.report_type !== 'overview') {
      specs.push(spec);
      continue;
    }

    const items = await Reporter.getIds(spec.itemGroupId, spec.customGroupId, undefined, reportContext);

    for (const objectItem of items) {
      const overviewRequest: OverviewRequest = {
        item_id: objectItem.item_id,
        start: spec.start / 1000,
        end: spec.end / 1000,
      };

      let tabs: Awaited<ReturnType<typeof Overview.storage>>;
      if (spec.class == 'storage') {
        tabs = await Overview.storage(objectItem, overviewRequest, request, reportContext?.user);
      } else if (spec.hwType == 'power') {
        tabs = await Overview.power(objectItem, overviewRequest, undefined, reportContext?.aclGroups);
      } else if (spec.hwType == 'proxmox') {
        tabs = await Overview.proxmox(objectItem, overviewRequest, undefined, reportContext?.aclGroups);
      } else if (spec.hwType == 'nutanix') {
        tabs = await Overview.nutanix(objectItem, overviewRequest, undefined, reportContext?.aclGroups);
      } else if (spec.hwType == 'vmware') {
        tabs = await Overview.vmware(objectItem, overviewRequest, undefined, reportContext?.aclGroups);
      }
      if (!tabs) {
        warnings.push(`Overview item for class '${spec.class}' / hw_type '${spec.hwType}' has no overview renderer and was dropped`);
        continue;
      }

      const expandedItems = await Overview.tabContentToReportItems(
        tabs,
        overviewRequest,
        { maxItems: spec.maxItems } as PlainReportItem,
      );
      for (const expanded of expandedItems) {
        specs.push(...planItem(expanded, report, now, warnings));
      }
    }
  }

  return { specs, warnings };
}

function idSourceKey(spec: ItemSpec): string {
  return `${spec.customGroupId ?? ''}|${spec.itemGroupId ?? ''}|${(spec.itemIds ?? []).join(',')}`;
}

function needsParentEnhancement(spec: ItemSpec, items: ObjectItem[]): boolean {
  if (REPORT_TYPES_WITHOUT_ITEMS.has(spec.report_type) || items.length === 0) {
    return false;
  }
  if (spec.report_type === 'boxTable' && spec.class === 'pdf_export') {
    return false;
  }
  const hwType = spec.hwType ? spec.hwType : spec.class;
  return !isRootSubsystem(hwType, spec.subsystem);
}

function resolveItemInfo(spec: ItemSpec, items: ObjectItem[]): [string, string] {
  let hwType: string;
  let subsystem: string;

  if (!spec.hwType && spec.class) {
    hwType = items[0]?.hw_type;
    subsystem = items[0]?.subsystem;
  } else {
    hwType = spec.hwType;
    subsystem = spec.subsystem;
  }

  if (!hwType || !subsystem) {
    hwType = items[0]?.hw_type;
    subsystem = items[0]?.subsystem;
  }

  return [hwType, subsystem];
}

export async function gatherReportData(specs: ItemSpec[], reportContext?: ReporterContext): Promise<ReportData> {
  const idsCache = new Map<string, Promise<ObjectItem[]>>();
  const observedItemsPerSpec = await Promise.all(specs.map((spec) => {
    if (REPORT_TYPES_WITHOUT_ITEMS.has(spec.report_type)) {
      return Promise.resolve([] as ObjectItem[]);
    }
    const key = idSourceKey(spec);
    if (!idsCache.has(key)) {
      idsCache.set(key, Reporter.getIds(spec.itemGroupId, spec.customGroupId, spec.itemIds, reportContext));
    }
    return idsCache.get(key);
  }));

  const enhance = specs.map((spec, i) => needsParentEnhancement(spec, observedItemsPerSpec[i]));
  const reloadIds = new Set<string>();
  for (let i = 0; i < specs.length; i++) {
    if (enhance[i] && (!observedItemsPerSpec[i][0]?.parents || observedItemsPerSpec[i][0].parents.length < 1)) {
      observedItemsPerSpec[i].forEach((item) => reloadIds.add(item.item_id));
    }
  }
  if (reloadIds.size > 0) {
    const reloaded = await Reporter.getObjectItemsWithParents([...reloadIds]);
    const reloadedById = new Map(reloaded.map((item) => [item.item_id, item]));
    for (let i = 0; i < specs.length; i++) {
      if (enhance[i] && (!observedItemsPerSpec[i][0]?.parents || observedItemsPerSpec[i][0].parents.length < 1)) {
        observedItemsPerSpec[i] = observedItemsPerSpec[i].map((item) => reloadedById.get(item.item_id) ?? item);
      }
    }
  }

  const rootParentItems: ObjectItem[] = [];
  const rootParentSeen = new Set<string>();
  for (let i = 0; i < specs.length; i++) {
    if (!enhance[i]) {
      continue;
    }
    for (const item of observedItemsPerSpec[i]) {
      if (!rootParentSeen.has(item.item_id)) {
        rootParentSeen.add(item.item_id);
        rootParentItems.push(item);
      }
    }
  }
  const rootParents = getParentPerItem(rootParentItems);

  const resolveClassKey = makeClassKeyResolver();

  const metricSpecificationsPromise = gatherMetricSpecifications(specs, observedItemsPerSpec);
  const hwTypeLabelsPromise = gatherHwTypeLabels(specs, observedItemsPerSpec);
  const configTablesPromise = gatherConfigTables(specs, observedItemsPerSpec, resolveClassKey);
  const metricsTableValuesPromise = gatherMetricsTableValues(specs, observedItemsPerSpec);
  const topTableValuesPromise = gatherTopTableValues(specs, observedItemsPerSpec);
  const mappingHostsPromise = gatherMappingHosts(specs, observedItemsPerSpec);
  const healthStatusesPromise = gatherHealthStatuses(specs, observedItemsPerSpec, reportContext);
  const customTablesPromise = gatherCustomTables(specs, observedItemsPerSpec, resolveClassKey);
  const graphSourcesPromise = gatherGraphSources(specs, observedItemsPerSpec, reportContext, metricSpecificationsPromise);

  const stages = [
    metricSpecificationsPromise,
    hwTypeLabelsPromise,
    configTablesPromise,
    metricsTableValuesPromise,
    topTableValuesPromise,
    mappingHostsPromise,
    healthStatusesPromise,
    customTablesPromise,
    graphSourcesPromise,
  ] as const;

  stages.forEach((stage) => void stage.catch(() => undefined));
  const [metricSpecifications, hwTypeLabels, configTables, metricsTableValues, topTableValues, mappingHosts, healthStatuses, customTables, graphSources] = await Promise.all(stages);

  const itemsById = new Map<string, ObjectItem>();
  for (const items of observedItemsPerSpec) {
    for (const item of items) {
      itemsById.set(item.item_id, item);
    }
  }

  return { observedItemsPerSpec, itemsById, rootParents, metricSpecifications, hwTypeLabels, configTables, metricsTableValues, customTables, mappingHosts, healthStatuses, topTableValues, graphSources };
}

type ClassKeyResolver = (spec: ItemSpec, hwType: string) => Promise<ClassKey>;

function makeClassKeyResolver(): ClassKeyResolver {
  const classKeyCache = new Map<string, Promise<ClassKey>>();
  return (spec, hwType) => {
    if (spec.class) {
      return Promise.resolve(spec.class as ClassKey);
    }
    if (!classKeyCache.has(hwType)) {
      classKeyCache.set(hwType, MetricsWrapper.findClassKey(hwType));
    }
    return classKeyCache.get(hwType);
  };
}

function gatherMetricSpecifications(specs: ItemSpec[], observedItemsPerSpec: ObjectItem[][]): Promise<IMultiSpecification[]> {
  const metricSpecsCache = new Map<string, Promise<IMultiSpecification>>();
  return Promise.all(specs.map((spec, i) => {
    if (!REPORT_TYPES_WITH_METRIC_SPECS.has(spec.report_type) || observedItemsPerSpec[i].length === 0) {
      return Promise.resolve({} as IMultiSpecification);
    }
    const key = idSourceKey(spec);
    if (!metricSpecsCache.has(key)) {
      metricSpecsCache.set(key, Reporter.getMetricSpecification2(observedItemsPerSpec[i].map((item) => item.item_id)));
    }
    return metricSpecsCache.get(key);
  }));
}

function gatherHwTypeLabels(specs: ItemSpec[], observedItemsPerSpec: ObjectItem[][]): Promise<(string | undefined)[]> {
  return Promise.all(specs.map((spec, i) => {
    if (spec.report_type === 'boxTable' || REPORT_TYPES_WITHOUT_ITEMS.has(spec.report_type)) {
      return Promise.resolve(undefined as string | undefined);
    }
    if ((spec.report_type === 'multiGraph' || spec.report_type === 'customTable') && observedItemsPerSpec[i].length > 0) {
      const [hwType, subsystem] = resolveItemInfo(spec, observedItemsPerSpec[i]);
      return HwTypeLabel.getLabel(hwType, subsystem);
    }
    if (spec.class !== 'pdf_export') {
      return Promise.resolve(undefined as string | undefined);
    }
    return HwTypeLabel.getLabel(spec.hwType ? spec.hwType : spec.class, spec.subsystem);
  }));
}

async function gatherConfigTables(specs: ItemSpec[], observedItemsPerSpec: ObjectItem[][], resolveClassKey: ClassKeyResolver): Promise<(ConfigTableData | undefined)[]> {
  const configTables: (ConfigTableData | undefined)[] = new Array(specs.length).fill(undefined);
  const configIndexes = specs.flatMap((spec, i) => (
    spec.report_type === 'configTable' && spec.propertyKeys && observedItemsPerSpec[i].length > 0 ? [i] : []
  ));
  if (configIndexes.length === 0) {
    return configTables;
  }
  const configurations = await Promise.all(configIndexes.map(async (i) => {
    const spec = specs[i] as ConfigTableSpec;
    const [hwType, subsystem] = resolveItemInfo(spec, observedItemsPerSpec[i]);
    const classKey = await resolveClassKey(spec, hwType);
    // The tablePerItem variant historically used the multi-hw-type lookup.
    return spec.tablePerItem
      ? MetricsWrapper.getConfigurations(classKey, [hwType], subsystem)
      : MetricsWrapper.getConfiguration(classKey, hwType, subsystem);
  }));

  const whereByKey = new Map<string, { item_id: ReturnType<typeof In>; property_name: ReturnType<typeof In>; }>();
  for (const i of configIndexes) {
    const spec = specs[i] as ConfigTableSpec;
    const key = `${idSourceKey(spec)}#${spec.propertyKeys.join(',')}`;
    if (!whereByKey.has(key)) {
      whereByKey.set(key, {
        item_id: In(observedItemsPerSpec[i].map((item) => item.item_id)),
        property_name: In(spec.propertyKeys),
      });
    }
  }
  const propertyRows = await getDataSource().getRepository(ItemProperty).findBy([...whereByKey.values()]);

  const ownedKeys = configIndexes.map((i) => new Set((specs[i] as ConfigTableSpec).propertyKeys));
  const ownedItemIds = configIndexes.map((i) => new Set(observedItemsPerSpec[i].map((item) => item.item_id)));
  const specOwnsRow = (n: number, row: ItemProperty): boolean =>
    ownedKeys[n].has(row.property_name) && ownedItemIds[n].has(row.item_id);

  const referencedIds = new Set<string>();
  configIndexes.forEach((i, n) => {
    for (const row of propertyRows) {
      if (specOwnsRow(n, row) && configurations[n][row.property_name]?.['type'] === 'item') {
        referencedIds.add(row.property_value);
      }
    }
  });
  const referencedLabels = new Map<string, string>();
  if (referencedIds.size > 0) {
    const referenced = await getDataSource().getRepository(ObjectItem).find({
      where: { item_id: In([...referencedIds]) },
    });
    referenced.forEach((item) => referencedLabels.set(item.item_id, item.label));
  }

  configIndexes.forEach((i, n) => {
    const properties: ConfigTableData['properties'] = {};
    for (const row of propertyRows) {
      if (!specOwnsRow(n, row)) {
        continue;
      }
      let value = row.property_value;
      if (configurations[n][row.property_name]?.['type'] === 'item') {
        if (!referencedLabels.has(value)) {
          Reporter.winstonLogger.warn(`Configuration property ${row.property_name} references missing item ${value}`);
        }
        value = referencedLabels.get(value) ?? value;
      }
      (properties[row.item_id] ??= {})[row.property_name] = value;
    }
    configTables[i] = { configuration: configurations[n], properties };
  });
  return configTables;
}

function gatherMetricsTableValues(specs: ItemSpec[], observedItemsPerSpec: ObjectItem[][]): Promise<(any | undefined)[]> {
  return Promise.all(specs.map(async (spec, i) => {
    if (spec.report_type !== 'metricsTable' || !spec.metrics || observedItemsPerSpec[i].length === 0) {
      return undefined;
    }
    const itemIds = observedItemsPerSpec[i].map((item) => item.item_id);
    const perfBuilder = new PerformanceBuilder(spec.metrics, itemIds);

    if (spec.orderBy !== 'max' && spec.orderBy !== 'avg') {
      const rawValues: any = await perfBuilder.getLastValues(LastValueInterval.LAST_HOUR);
      for (const uuid in rawValues) {
        for (const metric in rawValues[uuid]) {
          rawValues[uuid][metric] = { [spec.orderBy]: rawValues[uuid][metric] };
        }
      }
      return rawValues;
    }

    await perfBuilder.aggregates(spec.ownStart / 1000, spec.ownEnd / 1000, [ExporterValuesEnum.avg, ExporterValuesEnum.max]);
    return perfBuilder.getAvgMaxPerMetric();
  }));
}

async function gatherTopTableValues(specs: ItemSpec[], observedItemsPerSpec: ObjectItem[][]): Promise<(any | undefined)[]> {
  const topTableValues: (any | undefined)[] = new Array(specs.length).fill(undefined);
  const topGroups = new Map<PlainReportItem, number[]>();
  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    if (spec.report_type !== 'topTable' || !spec.metric || observedItemsPerSpec[i].length === 0) {
      continue;
    }
    const indexes = topGroups.get(spec.source) ?? [];
    indexes.push(i);
    topGroups.set(spec.source, indexes);
  }
  await Promise.all([...topGroups.values()].map(async (indexes) => {
    // Splits of one report item share the id source, time window and order.
    const first = specs[indexes[0]] as TopTableSpec;
    const metrics = indexes.map((i) => (specs[i] as TopTableSpec).metric);
    const itemIds = observedItemsPerSpec[indexes[0]].map((item) => item.item_id);
    const perfBuilder = new PerformanceBuilder(metrics, itemIds);
    await perfBuilder.aggregates(first.ownStart / 1000, first.ownEnd / 1000, [ExporterValuesEnum.avg, ExporterValuesEnum.max]);
    const values = perfBuilder.getAvgMaxPerMetric();
    for (const i of indexes) {
      topTableValues[i] = values;
    }
  }));
  return topTableValues;
}

function gatherMappingHosts(specs: ItemSpec[], observedItemsPerSpec: ObjectItem[][]): Promise<(ObjectItem[] | undefined)[]> {
  return Promise.all(specs.map(async (spec, i) => {
    if (spec.report_type !== 'mappingTable' || observedItemsPerSpec[i].length === 0) {
      return undefined;
    }
    const subsystem = spec.source.subsystem;
    if (!['host', 'device', 'volume'].includes(subsystem)) {
      return [] as ObjectItem[];
    }
    const observedItemIds = observedItemsPerSpec[i].map((item) => item.item_id);
    return getDataSource().getRepository(ObjectItem).find({
      where: {
        hw_type_entity: {
          class: ClassKey.STORAGE
        },
        subsystem: 'host',
        item_id: subsystem === "host" ? In(observedItemIds) : undefined,
        parents: {
          _parent: {
            subsystem: 'device',
            item_id: subsystem === "device" ? In(observedItemIds) : undefined
          }
        },
        children: {
          _child: {
            subsystem: 'volume',
            item_id: subsystem === "volume" ? In(observedItemIds) : undefined,
          }
        }
      },
      relations: {
        children: {
          _child: true
        },
        parents: {
          _parent: true
        },
        hw_type_entity: true
      }
    });
  }));
}

function gatherHealthStatuses(specs: ItemSpec[], observedItemsPerSpec: ObjectItem[][], reportContext?: ReporterContext): Promise<(DeviceStatusBody[] | undefined)[]> {
  return Promise.all(specs.map((spec, i) => {
    if (spec.report_type === 'globalHealthStatus') {
      return new HealthStatus().setAclGroups(reportContext?.aclGroups).getGlobalStatus(undefined, undefined, undefined);
    }
    if (spec.report_type === 'healthStatusTable' && observedItemsPerSpec[i].length > 0) {
      return new HealthStatus().setAclGroups(reportContext?.aclGroups ?? []).getGlobalStatus(
        undefined,
        undefined,
        [spec.source.subsystem],
        observedItemsPerSpec[i].map((item) => item.item_id),
      );
    }
    return Promise.resolve(undefined as DeviceStatusBody[] | undefined);
  }));
}

function gatherCustomTables(specs: ItemSpec[], observedItemsPerSpec: ObjectItem[][], resolveClassKey: ClassKeyResolver): Promise<(CustomTablesData | undefined)[]> {
  return Promise.all(specs.map(async (spec, i) => {
    if (spec.report_type !== 'customTable' || observedItemsPerSpec[i].length === 0) {
      return undefined;
    }
    const [hwType, subsystem] = resolveItemInfo(spec, observedItemsPerSpec[i]);
    const classKey = await resolveClassKey(spec, hwType);
    const [jsonBodies, tableDefinitions] = await MetricsWrapper.getCustomTablesData(
      classKey,
      hwType,
      subsystem,
      observedItemsPerSpec[i].map((item) => item.item_id),
      spec.source.data as CustomTableDataElement,
    );
    if (!tableDefinitions || !jsonBodies.length) {
      return undefined;
    }

    const confDefinitions = MetricsWrapper.getConfiguration(spec.source.class as ClassKey, spec.source.hw_type, spec.source.subsystem);
    const customProps: IConfiguration = {};
    const customTableDefinitions = MetricsWrapper.getCustomTableDefinitions(classKey, hwType, subsystem);
    for (const prop of customTableDefinitions[spec.tablename]?.properties ?? []) {
      const key = Object.keys(prop)[0];
      if (key) customProps[key] = prop[key];
    }
    const mergedDefinitions: IConfiguration = { ...confDefinitions, ...customProps };

    const jsonBodyByItem = new Map(jsonBodies.map((jsonBody) => [jsonBody.item_id, jsonBody]));
    const tables: CustomTablesData['tables'] = [];
    for (const item of observedItemsPerSpec[i]) {
      const jsonBody = jsonBodyByItem.get(item.item_id);
      if (!jsonBody) {
        continue;
      }
      const table = JSON.parse(jsonBody.table_contents);
      if (spec.sort.sortBy) {
        sortTableRows(table, spec.sort.sortBy, spec.sort.sortOrder, spec.sort.sortBy === "ip_address" ? "string" : undefined);
      }
      const body = await getTableInfoFromJSON(table, tableDefinitions, mergedDefinitions);
      if (body) {
        tables.push({ itemId: item.item_id, body });
      }
    }
    if (!tables.length) {
      return undefined;
    }

    return { tableLabel: customTableDefinitions[spec.tablename]?.label ?? spec.tablename, tables };
  }));
}

async function gatherGraphSources(specs: ItemSpec[], observedItemsPerSpec: ObjectItem[][], reportContext: ReporterContext | undefined, metricSpecificationsPromise: Promise<IMultiSpecification[]>): Promise<ReportData['graphSources']> {
  const graphSources: ReportData['graphSources'] = new Array(specs.length).fill(undefined);
  const graphGroups = new Map<PlainReportItem, number[]>();
  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    if ((spec.report_type !== 'graph' && spec.report_type !== 'multiGraph') || observedItemsPerSpec[i].length === 0 || !spec.hasTimeScope) {
      continue;
    }
    const indexes = graphGroups.get(spec.source) ?? [];
    indexes.push(i);
    graphGroups.set(spec.source, indexes);
  }

  // The overrideInterval hack reads the metric specifications, so this stage
  // chains on stage 4 (the only inter-stage dependency).
  const metricSpecifications = await metricSpecificationsPromise;
  await Promise.all([...graphGroups.values()].map(async (indexes) => {
    const first = specs[indexes[0]];
    const items = observedItemsPerSpec[indexes[0]];
    const timeRange: TimeRange = { date_from: new Date(first.start), date_to: new Date(first.end) };
    const request = withImageProperties(
      Reporter.prepareGraphRequest(first.source.data as MultiMetricGraphDataElement, items.map((item) => item.item_id), timeRange, undefined, reportContext),
      reporterConfiguration.graph,
    );
    const series = await collectGraphSeries(request, items);
    if (first.report_type === 'multiGraph') {
      graphSources[indexes[0]] = { request, series };
      return;
    }
    await Promise.all(indexes.map(async (i) => {
      const spec = specs[i] as GraphSpec;
      const overrideInterval = metricSpecifications[i][spec.metric]?.overrideInterval;
      if (overrideInterval) {
        const overrideRequest = { ...request, overrideInterval: overrideInterval as GraphRequest['overrideInterval'] };
        graphSources[i] = { request: overrideRequest, series: await collectGraphSeries(overrideRequest, items) };
      } else {
        graphSources[i] = { request, series };
      }
    }));
  }));
  return graphSources;
}


type RenderModelBuilder<K extends ItemSpec['report_type']> =
  (spec: Extract<ItemSpec, { report_type: K; }>, data: ReportData, specIndex: number) => RenderModel | RenderModel[];

function sortTableRows(table: {}[], sortBy: string, sortOrder: string, forceType: "string" | "number" | undefined = undefined) {
  const parsed = new Map<object, number>();
  let isNumeric = forceType === "number";

  if (forceType !== "string") {
    isNumeric = true;
    for (const row of table) {
      const val = row[sortBy];
      if (!val || val === "") continue;
      const num = parseFloat(val);
      if (isNaN(num)) { isNumeric = false; break; }
      parsed.set(row, num);
    }
  }

  const dir = sortOrder === 'DESC' ? -1 : 1;

  return table.sort(function (a, b) {
    const aVal = a[sortBy], bVal = b[sortBy];
    if (!bVal || bVal === "") return -1;
    if (!aVal || aVal === "") return 1;
    if (isNumeric) {
      return dir * ((parsed.get(a) ?? parseFloat(aVal)) - (parsed.get(b) ?? parseFloat(bVal)));
    } else {
      return dir * String(aVal).localeCompare(String(bVal));
    }
  });
}

function intervalCaptionLabel(interval: string | undefined): string | undefined {
  if (!interval) {
    return undefined;
  }
  switch (interval) {
    case 'week':
      return 'Last Week';
    case 'month':
      return 'Last Month';
    case 'quarter':
      return 'Last 3 Months';
    case 'year':
      return 'Last Year';
    case 'day':
      return 'Last Day';
    default:
      Reporter.winstonLogger.warn(`Unknown interval ${interval}`);
      return undefined;
  }
}

function buildTableCaption(itemData: Record<string, any>, baseParts: (string | undefined)[]): string {
  const data = itemData ?? {};
  const parts = [...baseParts];
  const rangeLabel = intervalCaptionLabel(data.interval);
  let valueType = data.order_by ? data.order_by : undefined;
  if (rangeLabel) {
    let part = " (";
    part += rangeLabel;
    if (valueType) {
      part += ` ${valueType}`;
      valueType = undefined;
    }
    part += ")";
    parts.push(part);
  }
  if (valueType) {
    parts.push(`(${valueType})`);
  }

  return parts.filter(x => x).join(' ');
}

function buildTableAdditionalText(itemData: Record<string, any>): string {
  const timeRange: TimeRange = (itemData ?? {})['time_range'];

  return timeRange ? `${Reporter.formatDate(timeRange.date_from)} - ${Reporter.formatDate(timeRange.date_to)}` : '';
}

function buildMissingData(captionPrefix: string | undefined, hwTypeLabel?: string): ErrorRenderModel {
  const specification = [captionPrefix, hwTypeLabel].filter(x => x).join(' ');

  return { report_type: 'error', message: specification ? `Data required for ${specification} are missing` : 'Required data are missing' };
}

function metricCaptionLabel(metric: string, metricSpec?: Partial<IMetric>): string {
  if (metricSpec) {
    if (metricSpec.label) {
      return metricSpec.longLabel ? metricSpec.longLabel : metricSpec.label;
    }
    if (metricSpec.metric) {
      return metricSpec.metric;
    }
  }

  return metric;
}

function buildGraphError(errorPrefix: string, caption: string, error?: any): ErrorRenderModel {
  const message = `${errorPrefix} when trying to render ${caption}`;
  Reporter.winstonLogger.error(error ? `${message} : ${error}` : message);

  return { report_type: 'error', message };
}

function labelCell(text: string): TableCellModel {
  return { text, style: 'tableItemLabel', alignment: 'left' };
}

function valueCell(value: any): TableCellModel {
  return { text: String(value), style: 'tableItemValue', alignment: isNaN(+value) ? 'left' : 'right' };
}

function emptyCell(defaultValue: string): TableCellModel {
  return { text: defaultValue, style: 'tableItemNoValue', alignment: 'center' };
}

function buildTableBody(columnKeys: string[], tableRows: Record<string, any>[], items: ObjectItem[], rootParents: ReportData['rootParents']): TableCellModel[][] {
  const labelById = new Map(items.map((item) => [item.item_id, item.label]));

  return tableRows.map((row) => columnKeys.map((key) => {
    if (key === 'Parent') {
      return labelCell(getRootParentLabel(rootParents, row.id));
    }
    if (key === 'Item') {
      return labelCell(labelById.get(row.id));
    }
    return row[key] ? valueCell(row[key]) : emptyCell(' ');
  }));
}

function buildConfigTable(spec: ConfigTableSpec, data: ReportData, specIndex: number): RenderModel | RenderModel[] {
  const items = data.observedItemsPerSpec[specIndex];
  const hwTypeLabel = data.hwTypeLabels[specIndex];
  if (items.length === 0 || !spec.propertyKeys) {
    return buildMissingData('Configuration', hwTypeLabel);
  }

  const { configuration, properties } = data.configTables[specIndex];
  const additionalText = buildTableAdditionalText(spec.source.data);
  const propertyLabel = (key: string) => configuration[key] ? MetricTools.makeLabel(configuration[key], true) : key;

  if (spec.tablePerItem) {
    return items.map((item) => {
      const rows: TableCellModel[][] = [];
      for (const key of spec.propertyKeys) {
        const raw = properties[item.item_id]?.[key];
        if (!raw) {
          continue;
        }
        rows.push([
          labelCell(propertyLabel(key)),
          // Legacy right-aligned every value in the per-item variant.
          { text: String(MetricTools.formatNumber(raw, configuration[key])), style: 'tableItemValue', alignment: 'right' },
        ]);
      }

      return {
        report_type: 'table' as const,
        caption: `Configuration - ${item.label}`,
        additionalText,
        head: ['Property', 'Value'],
        rows,
        includeTextFields: true,
      };
    });
  }

  const tableRows = items.map((item) => {
    const row: Record<string, any> = { id: item.item_id };
    for (const key of spec.propertyKeys) {
      const raw = properties[item.item_id]?.[key];
      if (raw) {
        row[key] = MetricTools.formatNumber(raw, configuration[key]);
      }
    }
    return row;
  });

  if (spec.sort.sortBy) {
    sortTableRows(tableRows, spec.sort.sortBy, spec.sort.sortOrder, spec.sort.sortBy === "ip_address" ? "string" : undefined);
  }

  const [hwType, subsystem] = resolveItemInfo(spec, items);
  const columnKeys = isRootSubsystem(hwType, subsystem)
    ? ['Item', ...spec.propertyKeys]
    : ['Parent', 'Item', ...spec.propertyKeys];

  return {
    report_type: 'table',
    caption: buildTableCaption(spec.source.data, ['Configuration', hwTypeLabel]),
    additionalText,
    head: columnKeys.map(propertyLabel),
    rows: buildTableBody(columnKeys, tableRows, items, data.rootParents),
    includeTextFields: true,
  };
}

function buildCustomTableHead(tableValues: any): string[] {
  const header = tableValues.header;
  if (!header.every(entry => !Array.isArray(entry))) {
    return [];
  }

  return header.map(key => `${key.value} ${buildHeaderSpecs(key, tableValues.type)}`);
}

function buildHeaderSpecs(key: any, boxType: string): string {
  let prefix = key.prefix ? key.prefix : "";
  let shortcut = key.shortcut ? SHORTCUT[key.shortcut] ? SHORTCUT[key.shortcut] : key.shortcut : "";
  if (boxType && boxType === "CapacityTableBox") {
    if (key.prefix) {
      shortcut = key.shortcut ? key.shortcut : "B";
    }
    if (key.thermometer) {
      prefix = "%";
    }
  } else if (boxType && boxType !== "TableGroupBox") {
    if (key.shortcut === "timestamp") {
      shortcut = "";
    }
  }

  const unit = key.unit ? `[${SHORTCUT[key.unit] ? SHORTCUT[key.unit] : key.unit}]` : "[]";
  const headerSpecs = prefix ? `[${prefix}${shortcut}]` : unit;
  return headerSpecs !== "[]" ? headerSpecs : "";
}

function buildGroupedHead(tableValues: any): TableCellModel[] | undefined {
  let tableRow = [];
  if (!tableValues.groups) {
    return undefined;
  }
  const groups = tableValues.groups;

  groups.forEach(function (group, i) {
    group.prefix = group.prefix ? group.prefix : "";
    group.shortcut = group.shortcut ? SHORTCUT[group.shortcut] ? SHORTCUT[group.shortcut] : group.shortcut : "";
    let headerSpecs = `[${group.prefix}${group.shortcut}]`;

    if (i > 0) {
      for (let j = 0; j < group.colCount; j++) {
        tableRow.push({ text: `${group.group} ${headerSpecs}`, style: 'tableHeader', colSpan: group.colCount, alignment: 'center' });
      }
    } else {
      tableRow.push({ text: group.group, rowSpan: 2, style: 'tableHeader', alignment: 'center', margin: [0, 8, 0, 0] });
    }
  });

  if (tableValues.type === "TableGroupBox") {
    return tableRow;
  } else {
    return undefined;
  }
}

function buildCustomTableBody(tableValues: any, defaultValue: string = null, boxType = undefined): TableCellModel[][] {
  const tableRows: TableCellModel[][] = [];

  const header = tableValues.header;
  const rows = tableValues.rows;

  rows.forEach(function (row, i) {
    const tableRow = [];
    header.forEach(function (columnKey, j) {
      const key = row[j].spec ?? columnKey;
      let cell: TableCellModel;
      let alignment: Alignment = boxType !== "TablePivotBox" && (key.number || key.thermometer) ? "right" : "left";
      let label = row[j].value !== undefined ? row[j].value : defaultValue;
      if (key.number && !key.thermometer) {
        let value = row[j].value;
        value = Number.parseFloat(value);
        if (key.prefix) {
          value /= MetricTools.prefixToValue(key.prefix);
        }
        const precision = key.decimal;
        //this is different report_type of insanity, deconstructed formatNumber function, will investigate the idea behind it later
        if (precision !== undefined) {
          value *= Math.pow(10, precision);
          value = (value > 0) ? Math.ceil(value) : Math.floor(value);
          value /= Math.pow(10, precision);
          label = value.toFixed(precision);
        }
      }

      if (key.shortcut === "timestamp") {
        const ts = Number(row[j].value);
        if (!isNaN(ts) && ts > 0) {
          label = new Intl.DateTimeFormat('sv-SE', {
            year: 'numeric',
            month: 'numeric',
            day: 'numeric',
            hour: 'numeric',
            minute: 'numeric',
          }).format(ts * 1000);
        }
      }

      cell = { text: label, style: 'tableItemValue', alignment: alignment };
      if (key.thermometer) {
        if (+label >= 95) {
          cell.fillColor = "red";
          cell.color = Color.reporter.text;
        } else if (+label >= 80) {
          cell.fillColor = Color.reporter.thermometer.warning.bar;
          cell.color = Color.reporter.text;
        } else {
          cell.fillColor = Color.reporter.thermometer.good.bar;
          cell.color = Color.reporter.text;
        }
      }

      if (row[j].bgColor) {
        cell.fillColor = row[j].bgColor;
        cell.color = Color.reporter.text;
      }

      tableRow.push(cell);
    });

    tableRows.push(tableRow);
  });

  return tableRows;
}

function formatGroupedBoxData(data: { [key: string]: any; }) {
  let myData = data;
  for (let i = 0; i < myData.header.length; i++) {
    if (i === 0) {
      let group = {
        group: myData.header[i].value,
        colCount: 1,
      };
      myData.groups.unshift(group);
    }
    for (let j = 0; j < myData.groups.length; j++) {
      if (myData.header[i].group === myData.groups[j].group) {
        myData.groups[j].colCount = myData.groups[j].colCount ? myData.groups[j].colCount += 1 : 1;
        for (const key in myData.groups[j]) {
          myData.header[i][key] = myData.groups[j][key];
        }
        continue;
      }
    }
  }

  return myData;
}

function adjustPivotBoxData(data: any) {
  const rows = data.header.map((key, i) => {
    const headerSpecs = buildHeaderSpecs(key, data.type);
    return [
      { value: headerSpecs ? `${key.value} ${headerSpecs}` : key.value },
      { ...data.rows[0][i], spec: key },
    ];
  });

  return { ...data, header: [{ value: "Property" }, { value: "Value" }], rows };
}

function buildBoxTable(spec: BoxTableSpec, data: ReportData, specIndex: number): RenderModel {
  if (spec.class !== 'pdf_export' && data.observedItemsPerSpec[specIndex].length === 0) {
    return buildMissingData('TableBox');
  }

  const box = spec.box as Record<string, any>;
  const overrideLabel = box['label'] ? box['label'] : undefined;

  let tableValues: any;
  if (box.type === "CapacityTableBox" || box.type === "TableBox") {
    tableValues = box;
  } else if (box.type === "TableGroupBox") {
    tableValues = formatGroupedBoxData(box);
  } else if (box.type === "TablePivotBox") {
    tableValues = adjustPivotBoxData(box);
  } else {
    // Unreachable: planItem drops unknown box types with a warning.
    return buildMissingData('TableBox');
  }

  return {
    report_type: 'table',
    caption: buildTableCaption(box, overrideLabel ? [overrideLabel] : ['TableBox']),
    additionalText: buildTableAdditionalText(box),
    head: buildCustomTableHead(tableValues),
    additionalHead: buildGroupedHead(tableValues),
    rows: buildCustomTableBody(tableValues, '', box.type),
    includeTextFields: !!overrideLabel,
  };
}

function buildMappingTable(spec: MappingTableSpec, data: ReportData, specIndex: number): RenderModel {
  const items = data.observedItemsPerSpec[specIndex];
  const hwTypeLabel = data.hwTypeLabels[specIndex];
  if (items.length === 0) {
    return buildMissingData('Mapping', hwTypeLabel);
  }

  const subsystem = spec.source.subsystem;
  const hosts = data.mappingHosts[specIndex];

  let header = [];
  let tableBody = [];
  if (subsystem === "host") {
    header = [{ value: "Host" }, { value: "Device" }, { value: "Volumes" }];

    for (const hostInfo of hosts) {
      let children = [];
      for (const child of hostInfo.children) {
        children.push(child._child.label);
      }
      tableBody.push([{ value: hostInfo.label }, { value: hostInfo.parents[0]._parent.label }, { value: children.join(", ") }]);
    }
  }

  if (["volume", "device"].includes(subsystem)) {
    let volumeHostMap = {};
    let volumeParent = {};
    let volumeName = {};

    header = [{ value: "Volume" }, { value: "Device" }, { value: "Hosts" }];
    for (const hostInfo of hosts) {
      for (const child of hostInfo.children) {
        if (!volumeHostMap[child._child.item_id] || volumeHostMap[child._child.item_id].length < 1) {
          volumeHostMap[child._child.item_id] = [];
        }
        volumeHostMap[child._child.item_id].push(hostInfo.label);

        if (!volumeParent[child._child.item_id]) {
          volumeParent[child._child.item_id] = hostInfo.parents[0]._parent.label;
        }
        if (!volumeName[child._child.item_id]) {
          volumeName[child._child.item_id] = child._child.label;
        }
      }
    }
    for (const volumeId in volumeHostMap) {
      tableBody.push([{ value: volumeName[volumeId] ?? volumeId }, { value: volumeParent[volumeId] }, { value: volumeHostMap[volumeId].join(", ") }]);
    }
  }

  tableBody.sort((a, b) => String(a[0].value).localeCompare(String(b[0].value)));

  const tableValues = {
    type: "Mapping",
    header: header,
    rows: tableBody,
  };

  return {
    report_type: 'table',
    caption: buildTableCaption(spec.source.data, [`Mapping ${subsystem}`, hwTypeLabel]),
    additionalText: buildTableAdditionalText(spec.source.data),
    head: buildCustomTableHead(tableValues),
    additionalHead: buildGroupedHead(tableValues),
    rows: buildCustomTableBody(tableValues, ''),
    includeTextFields: true,
  };
}

function buildGlobalHealthStatus(spec: GlobalHealthStatusSpec, data: ReportData, specIndex: number): RenderModel {
  const score = HealthStatus.getScoreForSorting();

  let deviceStatuses = data.healthStatuses[specIndex];
  if (spec.statuses?.length) {
    deviceStatuses = deviceStatuses.filter(status => spec.statuses.includes(status.health));
  }
  if (spec.ignoreReason) {
    deviceStatuses = deviceStatuses.filter(status => !status?.reason?.includes(spec.ignoreReason));
  }
  deviceStatuses.sort(function (a, b) {
    let aliasScore = (a["name"] as string).localeCompare((b["name"] as string), undefined, { numeric: true, sensitivity: 'base' });
    let aScore = (score[a["health"]] + score[a["connection"]] + score[a["data"]]);
    let bScore = (score[b["health"]] + score[b["connection"]] + score[b["data"]]);

    return aScore > (bScore + aliasScore) ? -1 : 1;
  });

  deviceStatuses = deviceStatuses.map(device => {
    return {
      ...device,
      reason: device?.reason.length > 120 ? device.reason.substring(0, 120) + '...' : device.reason,
    };
  });

  const columnKeys = ['health', 'connection', 'data', 'name', 'parent', 'class', 'hwTypeLabel', 'reason'];
  const rows = deviceStatuses.map((device) => columnKeys.map((key) => {
    const cell: TableCellModel = {
      text: device[key] !== undefined ? device[key] : '',
      style: 'tableItemValue',
      alignment: 'left',
    };
    if (key === 'health' || key === 'connection' || key === 'data') {
      cell.text = "";
      cell.fillColor = COLORS[device[key]];
      cell.color = Color.reporter.text;
    }
    return cell;
  }));

  return {
    report_type: 'table',
    caption: buildTableCaption(spec.source.data, ['Global Health Status']),
    additionalText: buildTableAdditionalText(spec.source.data),
    head: buildCustomTableHead({
      header: [
        { value: 'Health', },
        { value: 'Connection', },
        { value: 'Data', },
        { value: 'Name', },
        { value: 'Parent', },
        { value: 'Class', },
        { value: 'HW Type', },
        { value: 'Reason', },
      ],
    }),
    rows,
    includeTextFields: false,
  };
}

function buildHealthStatusTable(spec: HealthStatusTableSpec, data: ReportData, specIndex: number): RenderModel {
  const items = data.observedItemsPerSpec[specIndex];
  const hwTypeLabel = data.hwTypeLabels[specIndex];
  if (items.length === 0) {
    return buildMissingData('Health status', hwTypeLabel);
  }

  const scopeParts = [spec.source.class, spec.source.hw_type, spec.source.subsystem].filter(item => item !== undefined).join(" ");
  const captionPrefix = `Health status (${scopeParts})`;

  const rows = data.healthStatuses[specIndex]
    .filter(status => spec.statuses ? spec.statuses.includes(status.health) : true)
    .filter(status => (spec.ignoreReason && status?.reason.includes(spec.ignoreReason)) ? false : true)
    .map(device => {

      return [
        COLORS[device.health] ? { text: device.health, style: 'tableItemValue', fillColor: COLORS[device.health] }
          : { text: device.health, style: 'tableItemValue', fillColor: "blue" },
        device.name,
        Reporter.formatDate(device.healthUpdatedAt),
        device.reason,
      ];
    });

  return {
    report_type: 'table',
    caption: buildTableCaption(spec.source.data, [captionPrefix, hwTypeLabel]),
    additionalText: buildTableAdditionalText(spec.source.data),
    head: ['Status', 'Item', 'Last Update', 'Reason'],
    rows,
    includeTextFields: true,
  };
}

function buildCustomTable(spec: CustomTableSpec, data: ReportData, specIndex: number): RenderModel | RenderModel[] {
  const items = data.observedItemsPerSpec[specIndex];
  const hwTypeLabel = data.hwTypeLabels[specIndex];
  if (items.length === 0) {
    return buildMissingData('Custom', hwTypeLabel);
  }

  const customTables = data.customTables[specIndex];
  if (!customTables) {
    return buildMissingData('Custom', hwTypeLabel);
  }

  const caption = buildTableCaption(spec.source.data, ['Custom', hwTypeLabel, customTables.tableLabel]);
  const additionalText = buildTableAdditionalText(spec.source.data);
  return customTables.tables.map(({ itemId, body }) => ({
    report_type: 'table' as const,
    caption: `${caption} - ${data.itemsById.get(itemId)?.label ?? itemId}`,
    additionalText,
    head: buildCustomTableHead(body),
    additionalHead: buildGroupedHead(body),
    rows: buildCustomTableBody(body, ''),
    includeTextFields: true,
  }));
}

function buildTopTable(spec: TopTableSpec, data: ReportData, specIndex: number): RenderModel {
  const items = data.observedItemsPerSpec[specIndex];
  const hwTypeLabel = data.hwTypeLabels[specIndex];
  if (items.length === 0 || !spec.metric) {
    return buildMissingData('Top', hwTypeLabel);
  }

  const metricSpec = data.metricSpecifications[specIndex][spec.metric];
  const metricLabel = metricCaptionLabel(spec.metric, metricSpec);

  const customGroupData = data.topTableValues[specIndex];
  const observedIds = new Set(items.map((item) => item.item_id));
  const rawValues = [];
  for (const key of Object.keys(customGroupData)) {
    if (observedIds.has(key) && customGroupData[key][spec.metric]) {
      rawValues.push({
        'item_id': key,
        'item_ids': key,
        'avg': customGroupData[key][spec.metric].avg,
        'max': customGroupData[key][spec.metric].max,
      });
    }
  }
  sortTableRows(rawValues, spec.orderBy, 'DESC');

  let rowIds = rawValues.map(row => row.item_id);
  if (spec.maxItems) {
    rowIds = rowIds.slice(0, spec.maxItems);
  }

  const columnKeys = ['Item', 'avg', 'max'];
  const formatted = new Map(rawValues.map((row) => {
    const values: Record<string, any> = { id: row.item_id };
    for (const key of columnKeys) {
      if (row[key]) {
        values[key] = MetricTools.formatNumber(row[key], metricSpec);
      }
    }
    return [row.item_id, values];
  }));
  const tableRows = rowIds.map((id) => formatted.get(id));

  const head = columnKeys.map(key => {
    if (key === 'Item') {
      return key;
    }
    let label = `${key.at(0).toUpperCase()}${key.slice(1)}`;
    if (metricSpec) {
      label = `${label} ${MetricTools.makeLabel(metricSpec, true)}`;
    }
    return label;
  });

  return {
    report_type: 'table',
    caption: buildTableCaption(spec.source.data, ['Top', hwTypeLabel, metricLabel]),
    additionalText: buildTableAdditionalText(spec.source.data),
    head,
    rows: buildTableBody(columnKeys, tableRows, items, data.rootParents),
    includeTextFields: true,
  };
}

function buildMetricsTable(spec: MetricsTableSpec, data: ReportData, specIndex: number): RenderModel {
  const items = data.observedItemsPerSpec[specIndex];
  const hwTypeLabel = data.hwTypeLabels[specIndex];
  if (items.length === 0 || !spec.metrics) {
    return buildMissingData('Metrics', hwTypeLabel);
  }

  const metricSpecs = data.metricSpecifications[specIndex];
  const rawValues = data.metricsTableValues[specIndex];

  let itemIds = items.map((item) => item.item_id);
  if ((spec.orderBy === 'max' || spec.orderBy === 'avg')
    && spec.metrics.length == 1 && spec.metrics[0] == "schedule_errored") {
    itemIds = itemIds.filter(itemId => rawValues[itemId][spec.metrics[0]][spec.orderBy] !== null);
  }

  const valueType = spec.orderBy === undefined ? 'avg' : spec.orderBy;
  const tableRows = itemIds.map((id) => {
    const row: Record<string, any> = { id };
    for (const key of spec.metrics) {
      if (rawValues[id] && rawValues[id][key]) {
        const value = (valueType !== null) ? rawValues[id][key][valueType] : rawValues[id][key];
        row[key] = MetricTools.formatNumber(value, metricSpecs[key]);
      }
    }
    return row;
  });
  tableRows.sort((a, b) => parseFloat(b[spec.metrics[0]]) - parseFloat(a[spec.metrics[0]]));
  sortTableRows(tableRows, spec.sort.sortBy, spec.sort.sortOrder);

  const [hwType, subsystem] = resolveItemInfo(spec, items);
  const columnKeys = isRootSubsystem(hwType, subsystem)
    ? ['Item', ...spec.metrics]
    : ['Parent', 'Item', ...spec.metrics];

  return {
    report_type: 'table',
    caption: buildTableCaption(spec.source.data, ['Metrics', hwTypeLabel]),
    additionalText: buildTableAdditionalText(spec.source.data),
    head: columnKeys.map(key => metricSpecs[key] ? MetricTools.makeLabel(metricSpecs[key], true) : key),
    rows: buildTableBody(columnKeys, tableRows, items, data.rootParents),
    includeTextFields: true,
  };
}

function makeGraphUnitString(metricSpec: Partial<IMetric> | null): string {
  const unit = (metricSpec && 'unit' in metricSpec && metricSpec.unit) ? MetricTools.makeUnitString(metricSpec.unit, metricSpec.defaultPrefix) : '';

  return unit ? `\n [${unit}]` : '';
}

function makeMoreItemsNote(totalItems: number, maxItems: number | undefined): string | undefined {
  const maxAllowed = maxItems !== undefined ? maxItems : reporterConfiguration.graphSummary.maxItems;

  return maxAllowed > 0 && totalItems > maxAllowed
    ? `Note: Out of a total of ${totalItems} items only the first ${maxAllowed} are listed here.`
    : undefined;
}

function makeGraphImageModel(caption: string): GraphRenderModel['image'] {
  const format = reporterConfiguration.graph.format;
  if (format !== 'svg' && format !== 'png') {
    Reporter.winstonLogger.error(`Format '${format}' is not supported when trying to render ${caption}`);
  }

  return { format: format as 'svg' | 'png', data: '', width: reporterConfiguration.graph.width, height: reporterConfiguration.graph.height };
}

function buildGraphLegendTables(timeserieItems: TimeseriesItem[], maxItems: number | undefined, includeParent: boolean, metricSpecs: IMultiSpecification, rootParents: ReportData['rootParents'], multiMetricsCount?: number): { body: GraphLegendRow[]; }[] {
  const maxLength = reporterConfiguration.graphSummary.labelMaxLength;
  const columns = reporterConfiguration.graphSummary.columns;
  const maxItemsInLegend = maxItems !== undefined ? maxItems : reporterConfiguration.graphSummary.maxItems;

  let limit = timeserieItems.length < maxItemsInLegend || maxItemsInLegend === 0 ? timeserieItems.length : maxItemsInLegend;
  let rowItems = timeserieItems.slice(0, limit);
  if (multiMetricsCount !== undefined) {
    const limitItemIds = timeserieItems.slice(0, limit + 1).map((item) => item.metadata.uuid);
    limit = limit * multiMetricsCount;
    rowItems = timeserieItems.filter((item) => limitItemIds.includes(item.metadata.uuid));
  }

  const tableRows: GraphLegendRow[] = rowItems.map((timeserieItem, i) => {
    let label = timeserieItem.metadata.name;
    if (label.length > maxLength) {
      label = label.substring(0, maxLength - 3) + '...';
    }
    return {
      parent: includeParent ? getRootParentLabel(rootParents, timeserieItem.metadata.uuid) : undefined,
      label,
      metric: metricSpecs[timeserieItem.metadata.metric]?.label,
      avg: MetricTools.formatNumber(timeserieItem.metadata.avg, metricSpecs[timeserieItem.metadata.metric]),
      max: MetricTools.formatNumber(timeserieItem.metadata.max, metricSpecs[timeserieItem.metadata.metric]),
      color: Color.getIndexColor(i),
    };
  });

  const sepNumber = includeParent ? limit : Math.ceil(limit / columns) < 6 ? 5 : Math.ceil(limit / columns);
  const tables: { body: GraphLegendRow[]; }[] = [];
  for (let i = 0; i < columns; i++) {
    const part = tableRows.slice(i * sepNumber, (i + 1) * sepNumber);
    if (part.length) {
      tables.push({ body: part });
    }
  }

  return tables;
}

function buildGraph(spec: GraphSpec, data: ReportData, specIndex: number): RenderModel {
  const items = data.observedItemsPerSpec[specIndex];
  const hwTypeLabel = data.hwTypeLabels[specIndex];
  if (items.length === 0) {
    return buildMissingData(undefined, hwTypeLabel);
  }
  if (!spec.metric || !spec.hasTimeScope) {
    return buildMissingData(undefined, hwTypeLabel);
  }

  const source = data.graphSources[specIndex];
  const [hwType, subsystem] = resolveItemInfo(spec, items);
  const includeParent = !isRootSubsystem(hwType, subsystem);
  const maxItems = spec.maxItems !== undefined ? +spec.maxItems : undefined;

  const metricSpecs = data.metricSpecifications[specIndex];
  const metricSpec = metricSpecs[spec.metric];
  const model = deriveGraphModel({ ...source.request, metrics: [spec.metric] }, source.series, { metricSpecification: metricSpec });

  const caption = buildTableCaption(spec.source.data, spec.overrideLabel ? [spec.overrideLabel] : [hwTypeLabel, metricCaptionLabel(spec.metric, metricSpec)]);
  if (model.timeserieItems.length < 1) {
    return buildGraphError('No data found', caption);
  }
  if (!metricSpec) {
    return buildGraphError('No metric definitions found', caption);
  }

  return {
    report_type: 'graph',
    caption,
    graph: model,
    image: makeGraphImageModel(caption),
    legend: buildGraphLegendTables(model.timeserieItems, maxItems, includeParent, metricSpecs, data.rootParents),
    includeMetric: false,
    unitString: makeGraphUnitString(model.metricSpecification),
    includeParent,
    moreItemsNote: makeMoreItemsNote(items.length, maxItems),
  };
}

function buildMultiGraph(spec: MultiGraphSpec, data: ReportData, specIndex: number): RenderModel {
  const items = data.observedItemsPerSpec[specIndex];
  const hwTypeLabel = data.hwTypeLabels[specIndex];
  if (items.length === 0) {
    return buildMissingData(undefined, hwTypeLabel);
  }
  if (!spec.metrics.length || !spec.hasTimeScope) {
    return buildMissingData(undefined, hwTypeLabel);
  }

  const source = data.graphSources[specIndex];
  const [hwType, subsystem] = resolveItemInfo(spec, items);
  const includeParent = !isRootSubsystem(hwType, subsystem);
  const maxItems = spec.maxItems !== undefined ? +spec.maxItems : undefined;

  const metricSpecs = data.metricSpecifications[specIndex];
  const model = deriveGraphModel(source.request, source.series, { metricSpecification: metricSpecs[spec.metrics[0]] });

  let timeserieItems = model.timeserieItems;
  if (model.timeDataPoints.length === 0 || timeserieItems.length <= 0) {
    const itemData = spec.source.data as MultiMetricGraphDataElement;
    const { start, end } = Reporter.getStartAndEnd(itemData.time_range, itemData.interval, undefined);
    timeserieItems = model.objectItems.map((item) => ({
      metadata: { uuid: 'itemId', name: item.label, start, end, interval: 1, avg: '-', max: '-' },
      timeseries: [{ start: null, end: null }],
    })) as unknown as TimeseriesItem[];
  }

  const caption = buildTableCaption(spec.source.data, spec.overrideLabel ? [spec.overrideLabel] : [hwTypeLabel]);
  if (timeserieItems.length < 1) {
    return buildGraphError('No data found', caption);
  }
  if (!metricSpecs) {
    return buildGraphError('No metric definitions found', caption);
  }

  return {
    report_type: 'graph',
    caption,
    graph: model,
    image: makeGraphImageModel(caption),
    legend: buildGraphLegendTables(timeserieItems, maxItems, includeParent, metricSpecs, data.rootParents, spec.metrics.length),
    includeMetric: true,
    unitString: makeGraphUnitString(model.metricSpecification),
    includeParent,
    moreItemsNote: makeMoreItemsNote(items.length, maxItems),
  };
}

function buildText(spec: TextSpec): TextRenderModel {
  return {
    report_type: 'text',
    text: spec.text || 'wrong text data',
    style: spec.style || 'textItem',
  };
}

function buildUnsupported(spec: UnsupportedSpec): ErrorRenderModel {
  return {
    report_type: 'error',
    message: `Requested item ${spec.specification} is not supported yet`,
  };
}

const renderModelBuilders: { [K in ItemSpec['report_type']]?: RenderModelBuilder<K> } = {
  text: buildText,
  configTable: buildConfigTable,
  metricsTable: buildMetricsTable,
  topTable: buildTopTable,
  customTable: buildCustomTable,
  boxTable: buildBoxTable,
  mappingTable: buildMappingTable,
  healthStatusTable: buildHealthStatusTable,
  globalHealthStatus: buildGlobalHealthStatus,
  graph: buildGraph,
  multiGraph: buildMultiGraph,
  unsupported: buildUnsupported,
};

export function buildRenderModels(spec: ItemSpec, data: ReportData, specIndex: number): RenderModel[] {
  const builder = renderModelBuilders[spec.report_type] as ((spec: ItemSpec, data: ReportData, specIndex: number) => RenderModel | RenderModel[]) | undefined;
  if (!builder) {
    throw new Error(`No render model builder for report item report_type '${spec.report_type}'`);
  }
  const result = builder(spec, data, specIndex);
  return Array.isArray(result) ? result : [result];
}

export async function materializeRenderModels(models: RenderModel[]): Promise<RenderModel[]> {
  return Promise.all(models.map(async (model) => {
    if (model.report_type !== 'graph') {
      return model;
    }
    try {
      return { ...model, image: { ...model.image, data: await renderGraphImage(model.graph) } };
    } catch (e) {
      return buildGraphError('An error occured', model.caption, e);
    }
  }));
}

export function renderModelToPdfMake(model: RenderModel): any {
  switch (model.report_type) {
    case 'text':
      return { text: model.text, style: model.style };
    case 'table':
      return PdfMakeWrapper.makeTable({
        caption: model.caption,
        addtitionalText: model.additionalText,
        additionalHead: model.additionalHead,
        table: {
          head: LongStringHandler.treat(model.head),
          body: LongStringHandler.treat(model.rows),
        },
      }, model.includeTextFields);
    case 'graph': {
      const content: any[] = [
        {
          unbreakable: true,
          style: 'graphBlock',
          stack: [
            { text: model.caption, style: ['caption', 'graphCaption'] },
            renderGraphImageNode(model.image),
          ],
        },
        renderGraphLegend(model),
      ];
      if (model.moreItemsNote) {
        content.push({ text: model.moreItemsNote, style: 'graphMoreItemsNote' });
      }
      return { unbreakable: false, stack: content };
    }
    case 'error':
      return { text: model.message, style: 'error' };
    default:
      throw new Error(`No pdfmake renderer for render model report_type '${(model as RenderModel).report_type}'`);
  }
}

/** Mirrors ReportGraphItemData.formatImage. */
function renderGraphImageNode(image: GraphRenderModel['image']) {
  const element: any = image.format === 'svg' ? { svg: image.data } : { image: `data:image/png;base64,${image.data}` };
  if (image.width) {
    element.width = image.width;
  }
  if (image.height) {
    element.height = image.height;
  }

  return element;
}

/** Mirrors ReportGraphItemData.formatTables: legend tables side by side; a single table keeps half the width free. */
function renderGraphLegend(model: GraphRenderModel) {
  return {
    columnGap: 10,
    columns:
      (model.legend.length > 1) ?
        model.legend.map((table) => renderGraphLegendTable(table, model.unitString, model.includeParent, model.includeMetric))
        :
        [
          renderGraphLegendTable(model.legend[0], model.unitString, model.includeParent, model.includeMetric),
          { width: '50%', text: '' },
        ],
  };
}

let graphLegendFirstRowSeq = 0;

function renderGraphLegendTable(table: { body: GraphLegendRow[]; }, unitString: string, includeParent: boolean, includeMetric: boolean) {
  // pdfmake corrects a line's page after keepWithHeaderRows moves it only for nodes
  // with an id, so the first-row marker needs a unique one.
  const legendLabelCell = (text: string, first: boolean) => ({
    text, noWrap: true, alignment: 'left', margin: [0, -2],
    ...(first ? { style: ['graphSummaryItemLabel', 'graphLegendFirstRow'], id: `graphLegendFirstRow-${graphLegendFirstRowSeq++}` } : { style: 'graphSummaryItemLabel' }),
  });

  let widths: (string | number)[];
  let headStart: any[];
  if (includeMetric) {
    widths = includeParent ? [3, '*', '*', '*', 'auto', 'auto'] : [3, '*', '*', 'auto', 'auto'];
    headStart = includeParent
      ? ['', { text: 'Parent', alignment: 'center' }, { text: 'Item', alignment: 'center' }, { text: `Metric ${unitString}`, alignment: 'center' }]
      : ['', { text: 'Item', alignment: 'center' }, { text: `Metric ${unitString}`, alignment: 'center' }];
  } else {
    widths = includeParent ? [3, '*', '*', 'auto', 'auto'] : [3, '*', 'auto', 'auto'];
    headStart = includeParent
      ? ['', { text: 'Parent', alignment: 'center' }, { text: 'Item', alignment: 'center' }]
      : [{ text: 'Item', colSpan: 2, alignment: 'center' }, ''];
  }
  const avgMaxHead = includeMetric
    ? [{ text: 'Avg', alignment: 'center' }, { text: 'Max', alignment: 'center' }]
    : [{ text: `Avg${unitString}`, alignment: 'center' }, { text: `Max${unitString}`, alignment: 'center' }];

  return {
    layout: 'standardTableLayout',
    table: {
      headerRows: 1,
      keepWithHeaderRows: 1,
      widths,
      body: [
        [...headStart, ...avgMaxHead],
        ...table.body.map(({ parent, label, avg, max, color, metric }, i) => [
          { fillColor: color, text: '', margin: [0, -2] },
          ...(includeParent ? [legendLabelCell(parent, false)] : []),
          legendLabelCell(label, i === 0),
          ...(includeMetric ? [legendLabelCell(metric, false)] : []),
          { text: avg, alignment: 'right', margin: [0, -2] },
          { text: max, alignment: 'right', margin: [0, -2] },
        ]),
      ],
    },
  };
}

// PdfMakeWrapper and LongStringHandler below are the render stage's pdfmake
// plumbing (page breaks, fonts, long-string wrapping), unchanged from legacy.

class PdfMakeWrapper {

  static makeAndSave(content: any[], saveToFilePath: string, viaHtml = false): Promise<void> {
    //console.time('PdfMakeWrapper.makeAndSave');
    const pdfDoc = PdfMakeWrapper.makePdfStream(content, viaHtml);
    //console.timeEnd('PdfMakeWrapper.makeAndSave');

    const file = fs.createWriteStream(saveToFilePath);

    return pipeline(pdfDoc, file);
  }

  static makeTable(content: { caption: string, table: { head: string[], body: string[][]; }, addtitionalText: string, additionalHead?: any[]; }, includeTextFields: boolean = true) {
    let headers;
    if (content.additionalHead) {
      headers = [content.additionalHead, content.table.head.map(t => ({ text: t, style: "tableHeader", }))];
    } else {
      headers = [content.table.head.map(t => ({ text: t, style: "tableHeader", }))];
      delete content.additionalHead;
    }

    const unbreakable = content.table.body.length < 15;
    const body = unbreakable ? content.table.body : content.table.body.map((row, i) => i === 0 ? PdfMakeWrapper.markFirstRow(row) : row);

    let result: any = [
      {
        ...(unbreakable ? {} : { style: 'tableCaption' }),
        text: [
          {
            text: `${content.caption}\n`,
            style: 'caption',
            lineHeight: 1,
          },
          {
            text: content.addtitionalText,
            style: 'text',
            lineHeight: 1,
          },
        ],
        // margin: [left, top, right, bottom]
        // margin: [horizontal, vertical]
        margin: [0, 20, 0, 5]
      },
      {
        layout: 'standardTableLayout',
        table: {
          headerRows: 1,
          keepWithHeaderRows: 1,
          body: [
            ...headers,
            ...body,
          ],
        },
        margin: [0, 10, 0, 10],
      }
    ];

    if (!includeTextFields) {
      result.shift();
    }

    if (unbreakable) {
      result = {
        unbreakable: true,
        stack: result,
      };
    }
    return result;
  }

  static #tableFirstRowSeq = 0;

  static markFirstRow(row: any[]) {
    const asCell = (cell: any) => (cell !== null && typeof cell === 'object' && !Array.isArray(cell)) ? cell : { text: cell ?? '' };
    const hasText = (text: any) => Array.isArray(text) ? text.length > 0 : (text !== undefined && String(text).trim() !== '');
    const index = row.findIndex((cell) => hasText(asCell(cell).text));
    if (index === -1) {
      return row;
    }
    const cell = asCell(row[index]);
    const style = [...(cell.style === undefined ? [] : Array.isArray(cell.style) ? cell.style : [cell.style]), 'tableFirstRow'];
    return row.map((c, i) => i === index ? { ...cell, style, id: `tableFirstRow-${PdfMakeWrapper.#tableFirstRowSeq++}` } : c);
  }

  static makePdfStream(content: any[], viaHtml = false) {
    const config = reporterConfiguration.pdfMake;
    //console.time('PdfMakeWrapper.makePdfStream');
    const docDefinition = PdfMakeWrapper.#prepareDocDefinition(content, config, viaHtml);
    //console.timeEnd('PdfMakeWrapper.makePdfStream');

    if (config.useFontDefinition && (config.useFontDefinition in config.fontDefinitions)) {
      return PdfMakeWrapper.#preparePdfStream(
        docDefinition,
        config.tableLayouts,
        config.fontDefinitions[config.useFontDefinition]
      );
    } else { // Fallback to embedded fonts
      return PdfMakeWrapper.#preparePdfStreamWithRobotoFonts(docDefinition, config.tableLayouts);
    }
  }

  static #elementHasClass = function (node: Node, className: string) {
    if (!('style' in node)) {

      return false;
    }
    if (typeof node.style === 'string') {

      return node.style === className;
    }
    if (Array.isArray(node.style)) {

      return node.style.includes(className);
    }
    return false;
  };

  static #filterEmptyNodes = function (nodes: Node[]) {
    return nodes.filter((n: Node) => !((('text' in n) && (typeof (n.text) === 'string') && n.text.trim() === '') || PdfMakeWrapper.#elementHasClass(n, 'footer')));
  };

  static #nodesAreOnSamePage = function (node1: Node, node2: Node) {
    if (node1.pageNumbers.length !== node2.pageNumbers.length) {
      return false;
    }
    for (const pageNumber of node1.pageNumbers) {
      if (!node2.pageNumbers.includes(pageNumber)) {
        return false;
      }
    }
    return true;
  };

  static #firstRowOnNextPage = function (firstRowClass: string, followingNodesOnPage: Node[], nodesOnNextPage: Node[], previousNodesOnPage: Node[]) {
    if (previousNodesOnPage.length === 0) {
      return false;
    }
    const findFirstRow = (nodes: Node[]) => {
      for (const node of nodes) {
        if (PdfMakeWrapper.#elementHasClass(node, 'graphBlock') || PdfMakeWrapper.#elementHasClass(node, 'tableCaption')) {
          return 'stop';
        }
        if (PdfMakeWrapper.#elementHasClass(node, firstRowClass)) {
          return 'found';
        }
      }
      return 'none';
    };
    if (findFirstRow(followingNodesOnPage) !== 'none') {
      return false;
    }
    return findFirstRow(nodesOnNextPage) === 'found';
  };

  static #pageBreakBeforeCaption = function (currentNode: Node, followingNodesOnPage: Node[], nodesOnNextPage: Node[], previousNodesOnPage: Node[]) {
    // break blocks, not nodes, nor captions
    if (PdfMakeWrapper.#elementHasClass(currentNode, 'graphCaption')) {
      return false;
    }
    if (PdfMakeWrapper.#elementHasClass(currentNode, 'graphBlock')) {
      return PdfMakeWrapper.#firstRowOnNextPage('graphLegendFirstRow', followingNodesOnPage, nodesOnNextPage, previousNodesOnPage);
    }
    if (PdfMakeWrapper.#elementHasClass(currentNode, 'tableCaption')) {
      return PdfMakeWrapper.#firstRowOnNextPage('tableFirstRow', followingNodesOnPage, nodesOnNextPage, previousNodesOnPage);
    }
    //Keep caption together with the table
    if (PdfMakeWrapper.#elementHasClass(currentNode, 'caption')) {
      if (followingNodesOnPage.length === 0) {

        return true;
      }
      if (PdfMakeWrapper.#nodesAreOnSamePage(currentNode, followingNodesOnPage[0])) {

        return false;
      }
      //If the following content is quite long, make break before if the caption would be quite low on the page.
      return (currentNode.startPosition.top > (currentNode.startPosition.pageInnerHeight * 0.7));
    }
    return false;
  };

  static #pageBreakBeforeCaptionWhenViaHtml = function (currentNode: Node, followingNodesOnPage: Node[], nodesOnNextPage: Node[], previousNodesOnPage: Node[]) {
    // break blocks, not nodes, nor captions
    if (PdfMakeWrapper.#elementHasClass(currentNode, 'graphCaption')) {
      return false;
    }
    if (PdfMakeWrapper.#elementHasClass(currentNode, 'graphBlock')) {
      return PdfMakeWrapper.#firstRowOnNextPage('graphLegendFirstRow', followingNodesOnPage, nodesOnNextPage, previousNodesOnPage);
    }
    if (PdfMakeWrapper.#elementHasClass(currentNode, 'tableCaption')) {
      return PdfMakeWrapper.#firstRowOnNextPage('tableFirstRow', followingNodesOnPage, nodesOnNextPage, previousNodesOnPage);
    }
    //Keep caption together with the table
    if (PdfMakeWrapper.#elementHasClass(currentNode, 'caption')) {
      const followingNonEmptyNodesOnPage = PdfMakeWrapper.#filterEmptyNodes(followingNodesOnPage);
      if (followingNonEmptyNodesOnPage.length === 0) {
        return true;
      }
      return !PdfMakeWrapper.#nodesAreOnSamePage(currentNode, followingNonEmptyNodesOnPage[0]);
    }
    return false;
  };

  static #footerWithPageNumbers = function (currentPage, pageCount, pageSize) {
    return {
      text: `${currentPage.toString()} / ${pageCount}`,
      alignment: 'right',
      style: ['footer'],
      margin: [0, 5, 30, 0],
    };
  };

  // https://pdfmake.github.io/docs/0.1/document-definition-object/
  // https://pdfmake.github.io/docs/0.1/document-definition-object/styling/
  // https://pdfmake.github.io/docs/0.1/document-definition-object/page/
  static #prepareDocDefinition(content: any[], config: any, viaHtml = false): TDocumentDefinitions {
    const docDefinition = config.docDefinition ?? {};
    docDefinition['content'] = content;
    if (viaHtml) {
      docDefinition['pageBreakBefore'] = PdfMakeWrapper.#pageBreakBeforeCaptionWhenViaHtml;
    } else {
      docDefinition['pageBreakBefore'] = PdfMakeWrapper.#pageBreakBeforeCaption;
    }
    if (config.addPageNumberFooter) {
      docDefinition['footer'] = PdfMakeWrapper.#footerWithPageNumbers;
    }
    return docDefinition;
  }

  // https://pdfmake.github.io/docs/0.1/getting-started/client-side/
  static #preparePdfStreamWithRobotoFonts(docDefinition: TDocumentDefinitions, tableLayouts: { [key: string]: CustomTableLayout; }) {
    pdfMakeForBrowser.vfs = pdfFonts.vfs; // Use included Roboto fonts
    const pdfDocGenerator = pdfMakeForBrowser.createPdf(docDefinition, tableLayouts);
    const pdfDoc = pdfDocGenerator.getStream();
    pdfDoc.end();

    return pdfDoc;
  }

  // https://pdfmake.github.io/docs/0.1/getting-started/server-side/
  static #preparePdfStream(docDefinition: TDocumentDefinitions, tableLayouts: { [key: string]: CustomTableLayout; }, fonts) {
    const printer = new pdfMakeForServer(fonts);
    const pdfDoc = printer.createPdfKitDocument(docDefinition, { tableLayouts: tableLayouts });
    pdfDoc.end();

    return pdfDoc;
  }
}

/**
 * Helper class to handle strings (and their structures)
 * so that they would wrap nicely in restricted space (e.g. table fields)
 * by adding zero width spaces where considered useful
 */
class LongStringHandler {
  /**
   * Maximum allowed number of character per line
   */
  protected static pageWidth: number = reporterConfiguration.longStringHandler.pageWidth;

  private readonly maxLength: number;

  /**
   * Limit for allowed number of characters (e.g. for a given table field)
   *
   * @param maxLength
   */
  constructor(maxLength: number) {
    this.maxLength = maxLength ? maxLength : 1;
  }

  /**
   * Handles simple or structured input
   *
   * @param input Simple (string, number) or structured (array, object) input
   * @returns similar structure, but with treated strings instead of original strings or numbers
   */
  static treat(input: any): any {
    return LongStringHandler.#treatRecursively(input, LongStringHandler.pageWidth);
  }

  static #treatRecursively(input: any, maxLength: number) {
    if (['number', 'bigint'].includes(typeof (input))) {
      input = input.toString();
    }
    if (typeof (input) === 'string') {
      const handler = new LongStringHandler(maxLength);

      return handler.treatString(input);
    }
    if (input && (typeof (input) === 'object')) {
      const childMaxLength = Math.floor(LongStringHandler.pageWidth / Object.keys(input).length);
      for (const i in input) {
        input[i] = LongStringHandler.#treatRecursively(input[i], childMaxLength);
      }
    } else if (input) {
      console.warn('[GenerateReportWarning]: LongTextHandler: weird field data ', input); // Report if non empty but not any of the above
    }
    return input;
  }

  /**
   * Check's whether parts of the string which wraps automatically (separated by space/zero width space) are not too long.
   * If so, splits them by zero width space
   *
   * Source of solution idea: https://github.com/bpampuch/pdfmake/issues/204#issuecomment-294484053
   * See also https://en.wikipedia.org/wiki/Unicode_character_property
   *
   * @param input string to treat
   * @returns treated string
   */
  treatString(input: string) {
    if (input.length <= this.maxLength) {
      return input; //If substring length OK, do no further splitting
    }
    if (/\s/.test(input)) {
      //if contains whitespace, check substrings separated by whitespace
      //also replaces multiple whitespace with space
      return this.#splitAndJoin(input, /\s+/, ' ');
    }
    input = input.replace(/([,?!])([^,?!])/g, '$1\u200b$2'); //split after specific punctuation (usally used on end)
    if (input.includes('\u200b')) {
      return this.#splitAndJoin(input, '\u200b', '\u200b');
    }
    input = input.replace(/(\p{Ll})(\p{Lu})/gu, '$1\u200b$2'); //split on camel-case boundaries
    if (input.includes('\u200b')) {
      return this.#splitAndJoin(input, '\u200b', '\u200b');
    }
    input = input.replace(/(\P{L})(\p{L})/gu, '$1\u200b$2'); //split before letter sequence
    if (input.includes('\u200b')) {
      return this.#splitAndJoin(input, '\u200b', '\u200b');
    }
    input = input.replace(/(\p{L})(\P{L})/gu, '$1\u200b$2'); //split after letter sequence
    if (input.includes('\u200b')) {
      return this.#splitAndJoin(input, '\u200b', '\u200b');
    }
    input = input.replace(/([^0-9])([0-9])/g, '$1\u200b$2'); //split before numerical sequence
    if (input.includes('\u200b')) {
      return this.#splitAndJoin(input, '\u200b', '\u200b');
    }
    input = input.replace(/([0-9])([^0-9])/g, '$1\u200b$2'); //split after numerical sequence
    if (input.includes('\u200b')) {
      return this.#splitAndJoin(input, '\u200b', '\u200b');
    }
    if (/^[0-9]+$/.test(input)) {
      return this.#treatNumber(input);
    }
    if (/^\p{L}+$/u.test(input)) {
      return this.#treatWord(input);
    }
    input = input.replace(/([\p{P}\p{S}])/gu, '\u200b$1').replace(/^\u200b*/, ''); //split before each symbol or punctuation
    if (input.includes('\u200b')) {
      return this.#splitAndJoin(input, '\u200b', '\u200b');
    }
    return this.#splitAndJoin(input, '', '\u200b'); //finally, if nothing helped, make split possible anywhere within substring
  }

  #splitAndJoin(input: string, separator: string | RegExp, glue: string) {
    let parts = input.split(separator);
    for (const i in parts) {
      parts[i] = this.treatString(parts[i]);
    }
    return parts.join(glue);
  }

  /**
   * Tries to split numerical string,
   * so that, apart from first and last sequence, each part has the same number of digits, multiple of 3
   *
   * @param input numerical string
   * @returns
   */
  #treatNumber(input: string) {
    if (this.maxLength < 3) {
      return this.#splitAndJoin(input, '', '\u200b'); //If maxLength too small, just split by each digit
    }
    const length = input.length;
    const openingTripletLength = (length % 3) || 3;
    const additionalTripletsForFirstSequence = Math.floor((this.maxLength - openingTripletLength) / 3);
    const firstSequenceLegth = openingTripletLength + additionalTripletsForFirstSequence * 3;
    const nextSequenceLength = Math.floor(this.maxLength / 3) * 3;
    const parts = [];
    let i = 0;
    let start = 0;
    let end = firstSequenceLegth;
    while (start < length) {
      parts[i] = input.slice(start, end);
      i++;
      start = end;
      end += nextSequenceLength;
    }
    return parts.join('\u200b');
  }

  /**
   * Try to split the word by English syllables
   * Taking into account common English consonant digraphs and blends
   * See e.g.:
   * https://www.howmanysyllables.com/syllable_rules/divideintosyllables
   * https://literacylearn.com/teaching-consonant-blends/
   * https://scholarwithin.com/consonant-blends
   * https://literacylearn.com/teaching-consonant-blends/
   * https://en.wikipedia.org/wiki/Digraph_(orthography)
   * https://examples.yourdictionary.com/reference/examples/digraph-examples.html
   * https://mrswordsmith.com/blogs/free-resources/digraphs-double-letters
   *
   * @param input word
   * @returns
   */
  #treatWord(input: string) {
    if (this.maxLength < 3) {
      return this.#splitAndJoin(input, '', '\u200b'); //If maxLength too small, just split by each letter
    }
    const VCVRegex = /([aeiouy])((?:wr)|(?:wh)|(?:zh)|(?:th)|(?:rh)|(?:gh)|(?:ph)|(?:ch)|(?:kn)|(?:sh)|(?:sc)|(?:sk)|(?:sm)|(?:sn)|(?:st)|(?:sp)|(?:sw)|(?:sl)|(?:bl)|(?:fl)|(?:gl)|(?:cl)|(?:pl)|(?:br)|(?:cr)|(?:dr)|(?:fr)|(?:gr)|(?:pr)|(?:tr)|(?:dw)|(?:sw)|(?:tw)|(?:scr)|(?:shr)|(?:spl)|(?:spr)|(?:str)|(?:thr)|[^aeiouy\u200b])([aeiouy])/gu;
    const VCCVLazyRegex = /([aeiouy])((?:th)|(?:gh)|(?:ph)|(?:ch)|(?:ck)|(?:sh)|[^aeiouy\u200b])((?:wr)|(?:wh)|(?:zh)|(?:th)|(?:rh)|(?:gh)|(?:ph)|(?:ch)|(?:kn)|(?:sh)|(?:sc)|(?:sk)|(?:sm)|(?:sn)|(?:st)|(?:sp)|(?:sw)|(?:sl)|(?:bl)|(?:fl)|(?:gl)|(?:cl)|(?:pl)|(?:br)|(?:cr)|(?:dr)|(?:fr)|(?:gr)|(?:pr)|(?:tr)|(?:dw)|(?:sw)|(?:tw)|(?:scr)|(?:shr)|(?:spl)|(?:spr)|(?:str)|(?:thr)|[^aeiouy\u200b])([aeiouy])/gu;
    const VCCVEagerRegex = /([aeiouy])((?:zh)|(?:th)|(?:rh)|(?:gh)|(?:ph)|(?:ch)|(?:ck)|(?:sh)|(?:sc)|(?:ct)|(?:ft)|(?:lt)|(?:nt)|(?:pt)|(?:st)|(?:xt)|(?:lb)|(?:ld)|(?:lf)|(?:lk)|(?:lp)|(?:lt)|(?:nd)|(?:nk)|(?:nt)|(?:ng)|(?:sk)|(?:sp)|(?:mp)|(?:nch)|[^aeiouy\u200b])((?:wr)|(?:wh)|(?:zh)|(?:th)|(?:rh)|(?:gh)|(?:ph)|(?:ch)|(?:kn)|(?:sh)|(?:sc)|(?:sk)|(?:sm)|(?:sn)|(?:st)|(?:sp)|(?:sw)|(?:sl)|(?:bl)|(?:fl)|(?:gl)|(?:cl)|(?:pl)|(?:br)|(?:cr)|(?:dr)|(?:fr)|(?:gr)|(?:pr)|(?:tr)|(?:dw)|(?:sw)|(?:tw)|(?:scr)|(?:shr)|(?:spl)|(?:spr)|(?:str)|(?:thr)|[^aeiouy\u200b])([aeiouy])/gu;
    // Split (C)CV(VV...) clusters
    // Replacing two times because od regex match overlap
    input = input.replace(VCVRegex, '$1\u200b$2$3');
    input = input.replace(VCVRegex, '$1\u200b$2$3');
    // Split (C)CV(VV...)C(C) clusters
    input = input.replace(VCCVLazyRegex, '$1$2\u200b$3$4');
    input = input.replace(VCCVLazyRegex, '$1$2\u200b$3$4');
    input = input.replace(VCCVEagerRegex, '$1$2\u200b$3$4');
    input = input.replace(VCCVEagerRegex, '$1$2\u200b$3$4');
    // Now put some syllables together so as not to split unnecessarily
    const parts = [];
    let j = 0;
    const syllables = input.split('\u200b');
    for (let i = 0; i < syllables.length; i++) {
      if (syllables[i].length > this.maxLength) { // if the given syllable does not fit in the limit, handle it separatelly
        j += (j in parts) ? 1 : 0; // Make a new part if needed
        parts[j] = this.#splitAndJoin(syllables[i], '', '\u200b'); // Split by single letter
        j++; // ... And put coming syllables into new part
        continue;
      }
      parts[j] ??= '';
      if (parts[j].length + syllables[i].length > this.maxLength) {
        j++; // If there is not enough space in the old part, let's make a new part
        parts[j] = '';
      }
      parts[j] += syllables[i];
    }
    return parts.join('\u200b');
  }
}

// ── Section 7: Facade ─────────────────────────────────────────────────────────
// The Reporter class keeps the public statics other modules rely on and runs
// the pipeline end to end in generateReportPdfMakeContent.

interface canGetContentForPdfMake {
  getContentForPdfMake(): any;
}

class ReportTitleData implements canGetContentForPdfMake {

  title: string;

  constructor(title: string) {
    this.title = title;
  }

  getContentForPdfMake(): any {
    return [
      {
        text: " ", //Add empty space before title, as the page margin have been reduced by 20 points
        margin: [0, 10, 0, 0],
      },
      {
        table: {
          widths: ['*'],
          body: [[{
            text: this.title,
            style: 'title',
            border: [false, false, false, false]
          }]],
        }
      }
    ];
  }
}

class ReportGeneratedAtData implements canGetContentForPdfMake {

  generatedAt: Date;

  constructor(generatedAt: Date) {
    this.generatedAt = generatedAt;
  }

  getContentForPdfMake(): any {
    const formatter = new Intl.DateTimeFormat('en-GB', { dateStyle: "full", timeStyle: "medium" });
    return {
      text: `Report generated on ${formatter.format(this.generatedAt)}`,
      style: 'generatedAt'
    };
  }
}


export class Reporter {

  private static EXPORT_PATH = resolve('./files/reporter');
  private static LOGS_PATH = resolve('./logs');
  static async ensureExportPath(): Promise<string> {
    return mkdir(Reporter.getReportTmpPath(), { recursive: true }); //Expects that Tmp path is subdirectory of general fila saving path
  }

  static getReportFilePath(reportFile: ReportFile) {
    return `${Reporter.EXPORT_PATH}/${reportFile.relative_path}`;
  }

  static getReportPath() {
    return Reporter.EXPORT_PATH;
  }

  static getReportTmpPath() {
    return `${Reporter.getReportPath()}/tmp`; //If changing check ensureExportPath functionality
  }

  static async getObjectItemsWithParents(itemIds: string[]): Promise<ObjectItem[]> {
    return getDataSource().getRepository(ObjectItem).find({
      where: {
        item_id: In(itemIds)
      },
      relations: {
        hw_type_entity: true,
        parents: {
          _parent: true
        }
      },
      withDeleted: true
    });
  }

  static winstonLogger = winston.createLogger({
    format: winston.format.combine(winston.format.timestamp(), logFormat),
    transports: [
      new winston.transports.File({ filename: Reporter.LOGS_PATH + '/reporter-error.log', level: 'error' }),
      new winston.transports.File({ filename: Reporter.LOGS_PATH + '/reporter.log' }),
      new winston.transports.Console(),
    ],
  });


  private static sanitizeFileName(name: string): string {
    const normalized = name.normalize("NFKD");
    let sanitized = normalized.replace(/\p{M}/gu, '');
    sanitized = sanitized.replace(/[^a-zA-Z0-9-]/g, '_');

    return sanitized;
  }

  private static async generateReportPdfMakeContent(report: PlainReport, generatedAt: Date, _request?: Request, reportContext?: ReporterContext): Promise<any[]> {
    const planStart = Date.now();
    const plan = await expandOverviewSpecs(planReport(report, generatedAt), report, generatedAt, _request, reportContext);
    plan.warnings.forEach((warning) => Reporter.winstonLogger.warn(warning));
    const gatherStart = Date.now();
    const data = await gatherReportData(plan.specs, reportContext);
    const buildStart = Date.now();
    const models = plan.specs.flatMap((spec, i) => buildRenderModels(spec, data, i));
    const materializeStart = Date.now();
    const materialized = await materializeRenderModels(models);
    Reporter.winstonLogger.info(`Reporter: Content stages for '${report.label}' (${plan.specs.length} specs): plan ${gatherStart - planStart} ms, gather ${buildStart - gatherStart} ms, build ${materializeStart - buildStart} ms, materialize ${Date.now() - materializeStart} ms.`);

    return [
      new ReportTitleData(report.label).getContentForPdfMake(),
      new ReportGeneratedAtData(generatedAt).getContentForPdfMake(),
      ...materialized.map(renderModelToPdfMake),
    ];
  }

  static async generateReport(report: PlainReport | ReportEntity, request?: Request) {
    try {
      const generatedAt = new Date();
      const sanitizedLabel = Reporter.sanitizeFileName(report.label);
      const fileName = `report-${sanitizedLabel}-${(new Date()).getTime()}.pdf`;
      const reportFile = new ReportFile();
      reportFile.created_at = generatedAt;
      reportFile.file_name = fileName;
      if ('report_id' in report) {
        reportFile.report_id = report.report_id;
        reportFile.relative_path = `${(!report.on_generate_create_report_file) ? 'tmp/' : ''}${fileName}`;
      } else {
        reportFile.relative_path = `tmp/on_the_fly_${uuidv4()}-${fileName}`;
      }
      if (!Array.isArray(report.report_items)) {
        Reporter.winstonLogger.warn("[GenerateReportWarning]: Report without array of report items.");
        report.report_items = [];
      }
      const reportContext = new ReporterContext();
      if (request || report['user_id'] || (report['group_id'])) {
        if (report['group_id']) {
          reportContext.setAclGroups([report['group_id']]);
        } else {
          await reportContext.setUser(request, report['user_id']);
          reportContext.setAclGroups();
        }
      }
      const path = Reporter.getReportFilePath(reportFile);
      const content = await Reporter.generateReportPdfMakeContent(report, generatedAt, request, reportContext);
      const contentMadeAt = new Date();
      Reporter.winstonLogger.info(`Reporter: PdfMake Content for ${fileName} done in ${contentMadeAt.valueOf() - generatedAt.valueOf()} miliseconds.`);

      await PdfMakeWrapper.makeAndSave(content, path);

      const renderedAt = new Date();
      Reporter.winstonLogger.info(`Reporter: PdfMake emit of ${fileName} done in ${renderedAt.valueOf() - contentMadeAt.valueOf()} miliseconds.`);
      Reporter.winstonLogger.info(`Reporter: Rendering of ${fileName} done in ${renderedAt.valueOf() - generatedAt.valueOf()} miliseconds.`);

      //      if ('report_id' in report) {
      //        console.log(report);
      //        const emails = await extractEmails(report);
      //        if (emails) {
      //          const path = Reporter.getReportFilePath(reportFile);
      //          const text = "<b>The output can be found in the attachments</b>";
      //          const subject = `Report: ${report.label}`
      //          await this.mailService.send(emails, subject, text, [path]);
      //          this.winstonLogger.log("info", `[EID ${report.report_id} ] ${report.label} sent to ${emails.length} emails - END`);
      //        } else {
      //          this.winstonLogger.log("info", `[EID ${report.report_id} ] ${report.label} not sent to any email - END`);
      //        }
      //      }

      return reportFile;

    } catch (e) {
      Reporter.winstonLogger.error("[GenerateReportError]: " + e);

      throw e;
    }
  }

  //async extractEmails (){
  //  await getDataSource().getRepository(Report).find({
  //    relations: {
  //      report: true,
  //    }
  //  })
  //}
  //
  static async getIds(_item_group_id: string, _custom_group_id: string, item_ids?: string[], reportContext?: ReporterContext): Promise<ObjectItem[]> {
    let items = [];

    if (_custom_group_id) {
      items = await CustomGroupWrapper.getItems(_custom_group_id, true, undefined, true);
    } else if (_item_group_id) {
      items = await ItemGroupWrapper.getItems(_item_group_id, 'report', true, true);
    } else if (item_ids) {
      items = await Reporter.getObjectItemsWithParents(item_ids);
    }

    // ACL Check
    if (reportContext?.aclGroups) {
      items = await ACLCheck.filterObjectItemsWithGroups(reportContext.aclGroups, items);
    }

    return items;
  }


  static prepareGraphRequest(data: MultiMetricGraphDataElement, itemIds: string[], timeRange: TimeRange | null, now?: Date, reportContext?: ReporterContext): GraphRequest {
    const { start, end } = Reporter.getStartAndEnd(timeRange ? timeRange : data.time_range, data.interval, now);
    const request = makeGraphRequest(data.metrics, itemIds, start, end, reportContext?.getUserTimezone() ?? "Etc/Utc");
    request.stacked = data.stacked;

    return request;
  }

  public static getStartAndEnd(timeRange?: TimeRange | null, interval?: string | null, endDate?: Date) {
    let start: number;
    let end = endDate ? this.makeTimeNumberFromDate(endDate) : new Date().getTime();
    if (timeRange) {
      start = this.makeTimeNumberFromDate(timeRange.date_from);
      if (timeRange.date_to) {
        end = this.makeTimeNumberFromDate(timeRange.date_to);
      }
    } else {
      start = end - this.secondsInTimeInterval(interval);
    }

    return { start: start, end: end };
  }

  public static makeTimeNumberFromDate(date: Date = undefined) {
    return Math.floor((date ? new Date(date) : new Date()).getTime());
  }

  public static secondsInTimeInterval(interval: string): number {
    switch (interval) {
      case 'week':
        return 7 * 24 * 60 * 60 * 1000;
      case 'month':
        return 31 * 24 * 60 * 60 * 1000;
      case 'quarter':
        return 3 * 31 * 24 * 60 * 60 * 1000;
      case 'year':
        return 365 * 24 * 60 * 60 * 1000;
      case 'day':
      default:
        return 1 * 24 * 60 * 60 * 1000;
    }
  }
  static async getMetricSpecification2(item_ids: string[]): Promise<IMultiSpecification> {
    const ms = await Item.getMetrics(item_ids, undefined, true);

    let specifications = {};
    ms.forEach(s => { if ((typeof s === "object") && s.metric) { specifications[s.metric] = s; } });

    return specifications;
  }

  static async getMetricSpecification(_class: string, hw_type: string[], subsystem: string): Promise<IMultiSpecification> {
    const ms = await MetricsWrapper.getMetrics(hw_type, subsystem);

    let specifications = {};
    ms.forEach(s => { if ((typeof s === "object") && s.metric) { specifications[s.metric] = s; } });

    return specifications;
  }

  public static formatDate(date: Date) {
    let formattedDate = new Intl.DateTimeFormat('sv-SE', {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric'
    }).format(new Date(date).getTime());

    return formattedDate;
  }

}

export const generateHistoricalReportPage = async (request: Request, _class: string, subsystem: string, hwType?: string): Promise<Page> => {
  const isFree = !(await License.checkTechnology(hwType ?? _class));
  if (isFree) {
    const label = hwType
      ? (await getDataSource().getRepository(HwType).findOneBy({ hw_type: hwType }))?.label
      : (await getDataSource().getRepository(Class).findOneBy({ _class: _class }))?.label;

    return new Page("Historical Reports", [{
      title: "Historical Reports",
      content: [{
        type: BOX_TYPE.HtmlTextBox,
        html: `To view historical reports, you must have purchased XorMon ${label} edition. <a href="https://xormon.com/historical-reporting.php">Historical Reports</a>`,
      } as HtmlTextBox],
    }]);
  }

  let items = await getDataSource().getRepository(ObjectItem).find({
    where: {
      subsystem: subsystem,
      hw_type: hwType,
      hw_type_entity: {
        class: _class
      }
    }, relations: {
      hw_type_entity: true
    }
  });

  items = await ACLCheck.filterObjectItemsWithRequest(request, items);

  return new Page("Historical Reports", [{
    title: "Historical Reports",
    content: [{
      type: BOX_TYPE.HistoricalReportBox,
      items: items.map(i => {
        return {
          item_id: i.item_id,
          label: i.label,
          hw_type: i.hw_type,
          class: i.hw_type_entity.class,
          subsystem: i.subsystem,
        };
      })
    } as HistoricalReportBox],
  }]);
};
