import { ClassKey } from '@const/class.constants';
import type { IDefaultSubsystem, IOverviewDefinition } from './Classes';
import { MetricsWrapper } from './MetricsWrapper';

export type PagePlace = 'overview' | 'tab' | 'table' | 'totals';

export interface PageChartMetric {
  metric: string;
  subsystem: string;
}

// a chart, tab or table title on a kind's pages and the metrics it draws, as the definitions declare them
export interface PageChart {
  title: string;
  within: string | null;
  place: PagePlace;
  metrics: PageChartMetric[];
  children: boolean;
  // true: the page draws the children's total; null: the page code decides
  total: boolean | null;
}

type Declared = { metric?: unknown; childSubsystem?: unknown };

type Tab = { label?: unknown; metrics?: unknown; childSubsystem?: unknown; subTabs?: unknown };

// the parts of a subsystem definition that carry page titles (storage, SAN and LAN kinds declare their tabs)
type WithPages = IDefaultSubsystem & {
  single?: Record<string, Tab>;
  totals?: Record<string, { label?: unknown; tabs?: Record<string, Tab> }>;
};

function titleOf(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

function subsystemsOf(child: unknown): string[] {
  const list = Array.isArray(child) ? child : [child];
  return list.filter((one): one is string => titleOf(one) !== null);
}

function listOf<T>(value: unknown): T[] {
  return Array.isArray(value) ? value.filter((one) => one !== null && typeof one === 'object') : [];
}

// a metric's own childSubsystem wins over the one its tab declares
function drawn(declared: Declared[], own: string, child: unknown): { metrics: PageChartMetric[]; children: boolean } {
  const metrics: PageChartMetric[] = [];
  let children = false;
  for (const entry of declared) {
    const metric = titleOf(entry.metric);
    if (!metric) {
      continue;
    }
    const from = subsystemsOf(entry.childSubsystem ?? child);
    children = children || from.length > 0;
    for (const subsystem of from.length > 0 ? from : [own]) {
      metrics.push({ metric, subsystem });
    }
  }
  return { metrics, children };
}

function sameChart(one: PageChart, other: PageChart): boolean {
  return one.title === other.title && one.place === other.place
    && one.metrics.length === other.metrics.length
    && one.metrics.every((metric, at) => metric.metric === other.metrics[at].metric && metric.subsystem === other.metrics[at].subsystem);
}

export class PageCharts {
  static of(classKey: ClassKey, hwType: string, subsystem: string): PageChart[] {
    const definition = MetricsWrapper.getSubsystemDefinition(classKey, hwType, subsystem) as WithPages | undefined;
    if (!definition) {
      return [];
    }
    const labelOf = (kind: string): string | null =>
      titleOf(MetricsWrapper.getHwTypeDefinition(classKey, hwType)?.subsystems?.[kind]?.label);
    const rows: PageChart[] = [];
    const add = (row: PageChart | null): void => {
      if (row && row.metrics.length > 0 && !rows.some((held) => sameChart(held, row))) {
        rows.push(row);
      }
    };
    for (const overview of PageCharts.overviews(definition.overview)) {
      for (const graph of listOf<{ metric?: unknown; label?: unknown }>(overview.simpleGraphs)) {
        const title = titleOf(graph.label);
        const metric = titleOf(graph.metric);
        add(title && metric ? { title, within: null, place: 'overview', metrics: [{ metric, subsystem }], children: false, total: false } : null);
      }
      for (const graph of listOf<{ label?: unknown; fullMetrics?: unknown; partialMetrics?: unknown; childSubsystem?: unknown }>(overview.graphs)) {
        const title = titleOf(graph.label);
        // Summary.gen draws a child graph as the total over the object's children of that kind
        const from = drawn(listOf<Declared>(graph.fullMetrics ?? graph.partialMetrics), subsystem, graph.childSubsystem);
        add(title ? { title, within: null, place: 'overview', ...from, total: from.children } : null);
      }
      const table = overview.performanceTable;
      const tableKind = titleOf(table?.subsystem);
      if (table && tableKind && (!table.hwType || table.hwType === hwType)) {
        // Summary.addPerformanceTable titles an unlabelled table after its kind, one row per child
        const kindLabel = labelOf(tableKind);
        const title = titleOf(table.label) ?? (kindLabel ? `${kindLabel}s` : null);
        const metrics = (Array.isArray(table.metrics) ? table.metrics : [])
          .map((metric) => titleOf(metric))
          .filter((metric): metric is string => metric !== null)
          .map((metric) => ({ metric, subsystem: tableKind }));
        add(title ? { title, within: null, place: 'table', metrics, children: true, total: false } : null);
      }
    }
    for (const tab of Object.values(definition.single ?? {})) {
      PageCharts.tab(tab, null, 'tab', subsystem).forEach(add);
    }
    for (const page of Object.values(definition.totals ?? {})) {
      for (const tab of Object.values(page?.tabs ?? {})) {
        PageCharts.tab(tab, titleOf(page?.label), 'totals', subsystem).forEach(add);
      }
    }
    return rows;
  }

  private static overviews(overview: IOverviewDefinition | undefined): Omit<IOverviewDefinition, 'variants'>[] {
    return overview ? [overview, ...Object.values(overview.variants ?? {})] : [];
  }

  // a tab and its subTabs; the page code decides how a tab drawn from children is summed, so total stays null
  private static tab(tab: Tab | undefined, page: string | null, place: PagePlace, own: string): PageChart[] {
    if (!tab || typeof tab !== 'object') {
      return [];
    }
    const out: PageChart[] = [];
    const label = titleOf(tab.label);
    const whole = drawn(listOf<Declared>(tab.metrics), own, tab.childSubsystem);
    if (label) {
      out.push({ title: label, within: page, place, ...whole, total: whole.children ? null : false });
    }
    for (const sub of listOf<Tab>(tab.subTabs)) {
      const title = titleOf(sub.label);
      const part = drawn(listOf<Declared>(sub.metrics), own, sub.childSubsystem ?? tab.childSubsystem);
      if (title) {
        out.push({ title, within: label ?? page, place, ...part, total: part.children ? null : false });
      }
    }
    return out;
  }
}
