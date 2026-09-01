import {
  REPORT_ITEM_FORMAT,
  REPORT_ITEM_TYPE,
  TOP_INTERVAL,
} from '@const/reportItem.constants';
import { RecurrenceElement } from "@dto/elements/report.elements";
import { NamePath } from "antd/es/form/interface";
import { ISavedReport, IUpdateReportItem } from "src/content/tools/reporter/interface/iReporterItemsModal";

export enum REPORTS_API {
  URL = '/api/reporter/v1/reports',
  FILES = '/api/reporter/v1/files/',
  DATA_ITEMS_BY_REGEX = '/api/architecture/v1/preview',
  HW_TYPES = '/api/architecture/v1/hw_types',
  LABELS = '/api/architecture/v1/labels',
  CUSTOM_GROUP = '/api/custom_group/v1/custom_groups',
  PROPERTY_KEY = '/api/configuration/v1/properties_key/',
  PROPS = '/api/configuration/v1/props/',
  TMPL = '/api/reporter/v1/templates',
}

export enum CUSTOM_TASK_API {
  URL = '/api/custom_task/v1/custom_task',
}

export const orderByOptionsForTop = [
  { label: 'Avg', value: 'avg' },
  { label: 'Max', value: 'max' },
  { label: 'Latest', value: 'latest' },
]

export const orderByOptions = [
  { label: 'Avg', value: 'avg' },
  { label: 'Max', value: 'max' },
]
export const OPTIONS_CLASS = {
  storage: 'storage',
  san: 'san',
  virtualization: 'virtualization',
  custom_group: 'custom_group',
} as const

export const OPTIONS_HWTYPE = {
  vmware: 'vmware',
  nutanix: 'nutanix',
  proxmox: 'proxmox',
  power: 'power',
} as const

export const OPTIONS_SUBSYSTEM = {
  device: 'device',
  cluster: 'cluster',
  host: 'host',
  node: 'node',
  lpar: 'vm',
  server: 'server',
} as const

export const NAMEPATH_REPORTER_FORM = {
  label: 'label',
  mailGroupIds: 'mail_group_ids',
  groupId: 'group_id',
  file: 'on_generate_create_report_file',
  disabled: 'disabled',
  recurrence: 'recurrence',
  //recurrences: 'recurrences',
  //mode: 'mode',
  // weekdayRec: ['recurrence', 'weekday'],
  // monthRec: ['recurrence', 'month'],
} satisfies Record<string, NamePath<ISavedReport>>;

export const NAMEPATH_RECURRENCE_FORM = {
  freq: 'freq',
  tzid: 'tzid',
  hour: 'hour',
  weekday: 'weekday',
  month: 'month',
  setpos: 'setpos',
  week_number: 'week_number',
  month_day: 'month_day',
  year_day: 'year_day',
} satisfies Record<string, NamePath<RecurrenceElement>>;
const NAMEPATH_STYLE = {
  fontSize: ["data", "style", "fontSize"],
  lineHeight: ["data", "style", "lineHeight"],
  characterSpacing: ["data", "style", "characterSpacing"],
  marginTop: ["data", "style", "marginTop"],
  marginRight: ["data", "style", "marginRight"],
  marginBottom: ["data", "style", "marginBottom"],
  marginLeft: ["data", "style", "marginLeft"],
  styleBold: ["data", "style", "bold"],
  styleItalics: ["data", "style", "italics"],
  styleUnderline: ["data", "style", "underline"],
  color: ["data", "style", "color"],
  background: ["data", "style", "background"],
  alignment: ["data", "style", "alignment"],
  decoration: ["data", "style", "decoration"],
  decorationStyle: ["data", "style", "decorationStyle"],
  decorationColor: ["data", "style", "decorationColor"],
};
const NAMEPATH_TOP = {
  format: "format",
  type: "type",
  custom_group_id: "custom_group_id",
  class: "class",
  hw_type: "hw_type",
  subsystem: "subsystem",
  rule: "rule",
  ruleItems: ["rule", "items"],
  ruleRegex: ["rule", "regex"],
  ruleTags: ["rule", "tags"],
  metrics: ["data", "metrics"],
  custom_table: ["data", "tablename"],
  //custom_table_properties: ["data", "properties"],
  sortBy: ["data", "sort_by"],
  metricsSortByMetric: ["data", "sort_by", "metric"],
  metricsSortByOrder: ["data", "sort_by", "sort_order"],
  propertiesKey: ["data", "properties_key"],
  healthStatusStatusesKey: ["data", "statuses"],
  healthStatusReasonKey: ["data", "ignore_reason"],
  tablePerItem: ["data", "tablePerItem"],
  orderBy: ["data", "order_by"],
  interval: ["data", "interval"],
  timeRange: ["data", "time_range"],
  stacked: ["data", "stacked"],
  maxItems: ["data", "maxItems"],
  text: ["data", "text"],
  style: ["data", "style"],
} satisfies Readonly<Record<string, NamePath<IUpdateReportItem>>>;
export const NAMEPATH_ITEMS_FORM = {
  // format: "format",
  // type: "type",
  // custom_group_id: "custom_group_id",
  // class: "class",
  // hw_type: "hw_type",
  // subsystem: "subsystem",
  // rule: "rule",
  // ruleItems: ["rule", "items"],
  // ruleRegex: ["rule", "regex"],
  // ruleTags: ["rule", "tags"],
  // metrics: ["data", "metrics"],
  // custom_table: ["data", "tablename"],
  // //custom_table_properties: ["data", "properties"],
  // sortBy: ["data", "sort_by"],
  // metricsSortByMetric: ["data", "sort_by", "metric"],
  // metricsSortByOrder: ["data", "sort_by", "sort_order"],
  // propertiesKey: ["data", "properties_key"],
  // healthStatusStatusesKey: ["data", "statuses"],
  // healthStatusReasonKey: ["data", "ignore_reason"],
  // tablePerItem: ["data", "tablePerItem"],
  // orderBy: ["data", "order_by"],
  // interval: ["data", "interval"],
  // timeRange: ["data", "time_range"],
  // stacked: ["data", "stacked"],
  // maxItems: ["data", "maxItems"],
  // text: ["data", "text"],
  // style: ["data", "style"],
  ...NAMEPATH_TOP,
  ...(NAMEPATH_STYLE as Record<keyof typeof NAMEPATH_STYLE, NamePath<IUpdateReportItem>>),
  // fontSize: ["data", "style", "fontSize"] as NamePath,
  // lineHeight: ["data", "style", "lineHeight"],
  // characterSpacing: ["data", "style", "characterSpacing"],
  // marginTop: ["data", "style", "marginTop"],
  // marginRight: ["data", "style", "marginRight"],
  // marginBottom: ["data", "style", "marginBottom"],
  // marginLeft: ["data", "style", "marginLeft"],
  // styleBold: ["data", "style", "bold"],
  // styleItalics: ["data", "style", "italics"],
  // styleUnderline: ["data", "style", "underline"],
  // color: ["data", "style", "color"],
  // background: ["data", "style", "background"],
  // alignment: ["data", "style", "alignment"],
  // decoration: ["data", "style", "decoration"],
  // decorationStyle: ["data", "style", "decorationStyle"],
  // decorationColor: ["data", "style", "decorationColor"],
};
export const RANGE_ITEMS_LABEL = {
  [TOP_INTERVAL.day]: 'Last Day',
  [TOP_INTERVAL.week]: 'Last Week',
  [TOP_INTERVAL.month]: 'Last Month',
  [TOP_INTERVAL.quarter]: 'Last 3 Months',
  [TOP_INTERVAL.year]: 'Last Year',
} as const

export const FORMAT_ITEMS_LABEL = {
  [REPORT_ITEM_FORMAT.table]: 'Table',
  [REPORT_ITEM_FORMAT.graph]: 'Graph',
  [REPORT_ITEM_FORMAT.predefined]: 'Predefined',
  [REPORT_ITEM_FORMAT.text]: 'Text',
} as const

export const TYPE_ITEMS_LABEL = {
  [REPORT_ITEM_TYPE.metric]: 'Single Metric',
  [REPORT_ITEM_TYPE.multi_metric]: 'Multi Metric',
  [REPORT_ITEM_TYPE.custom_group]: 'Custom group',
  [REPORT_ITEM_TYPE.health_status]: 'Health Status',
  [REPORT_ITEM_TYPE.top]: 'Top',
  [REPORT_ITEM_TYPE.configuration]: 'Configuration',
  [REPORT_ITEM_TYPE.mapping]: 'Mapping',
  [REPORT_ITEM_TYPE.overview]: 'Overview',
  [REPORT_ITEM_TYPE.custom_table]: 'Custom Table',
} as const
export const FONT_STYLES_ITEMS_LABEL = {
  simple: 'Simple',
  h1: 'H1',
  h2: 'H2',
  h3: 'H3',
  h4: 'H4',
  custom: 'Custom',
} as const

export const styleKeys = [
  'alignment',
  'background',
  'characterSpacing',
  'decoration',
  'decorationColor',
  'decorationStyle',
  'fontSize',
  'lineHeight',
  'marginBottom',
  'marginLeft',
  'marginRight',
  'marginTop',
]
