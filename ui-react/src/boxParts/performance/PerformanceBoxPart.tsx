import { SearchOutlined } from '@ant-design/icons';
import { Color } from '@const/color.constants';
import { GRAPH_INTERVAL, ORIENTATION, TABLE_STYLE_CLASS } from '@const/pageResponse.constants';
import { TIMESERIES_TOP_ORDER } from '@const/timeseriesRequest.contants';
import { FindItem } from "@dto/dashboard.dto";
import { Export, GraphBase, GraphInterval, PerformanceBox, PerformanceFacet, PerformanceFacetValue, PerformanceFilterRequestDTO, PerformanceFilterResponseWrapperDTO, TableBase, TableCell, TableHeader } from '@dto/pageResponse.dto';
import { TimeseriesRequestDTO, TimeseriesRequestParams } from '@dto/timeseriesRequest.dto';
import { TimeseriesResponseDTO } from '@dto/timeseriesResponse.dto';
import { DateUtil } from '@dto/util/DateUtil';
import { sameMembers } from '@dto/util/util';
import { Badge, Button, Checkbox, Col, Collapse, Empty, Input, Row } from 'antd';
import { AxiosError } from 'axios';
import React, { FC, useContext, useState } from 'react';
import { FaFilterCircleXmark } from "react-icons/fa6";
import { MdFilterList } from "react-icons/md";
import { LazyLoadComponent } from 'react-lazy-load-image-component';
import { DEFAULT_REGROUP, GraphHeightContext, GraphType, KTM, RegroupContext, RegroupProps } from 'src/component/graph/GraphTypes';
import { COLOR_SQUARE_WIDTH, XmColorSquare } from 'src/component/graph/XmColorSquare';
import XmGraphControls, { resolveGraphIntervals } from 'src/component/graph/XmGraphControls';
import { XmSpinner } from 'src/component/spinner/XmSpinner';
import { ColProps, XmTableEntry } from 'src/component/table/tableTypes';
import { API_URL } from 'src/data/Api';
import { Const } from 'src/data/Const';
import { Log } from 'src/service/log.service';
import { postApi } from 'src/util/apiCalls';
import { ColorUtil } from 'src/util/ColorUtil';
import { GLOB } from 'src/util/Glob';
import { useShallow } from 'zustand/react/shallow';
import { CustomGraphInterval, SyncBoxCtx, SyncBoxSlice, useAppGlobStore } from '../../appGlobalStore';
import { getTopItems, XmGraph } from '../../component/graph/XmGraph';
import { AbstractGraphPart, AbstractGraphPartState, GraphPartProps } from '../graph/AbstractGraphPart';
import '../graph/GraphPart.less';
import BoxTable, { baseTable } from '../table/BoxTable';
import { BoxColumn, KTC } from '../table/utils';
import './PerformanceTable.less';

interface PerformanceBoxState extends AbstractGraphPartState {
  canLoadNonDaily: boolean;
  selectedFilters: Record<string, string[]>;
  facets: PerformanceFacet[];
  matchedUuids: string[];
  /** Null until the table (or its absence) first reported which rows to chart. */
  graphUuids: string[] | null;
  sidebarVisible: boolean;
  tableBase: TableBase | null;
  tableLoading: boolean;
  tableRowUuids: string[];
  regroup: RegroupProps;
  /** Rows before the items limit was applied, for the footer. */
  tableTotal: number;
}

const TABLE_EXPORT: Export = { ...Const.DEFAULT_EXPORT, body: { headers: [], values: [] } };

/** Shorter than the default plot so several rows of charts leave room for the table. */
const MULTI_ROW_GRAPH_HEIGHT = 200;

interface PerformanceBoxPartInnerProps extends GraphPartProps<PerformanceBox> {
  syncSlice: SyncBoxSlice;
}

interface ResolvedRange {
  interval: GraphInterval;
  start: number;
  end: number;
}

const CUSTOM_RANGE_DAY_LIMIT = 24 * 60 * 60;

/** What XmGraphControls starts from — read from the store's default so the two cannot drift.
 *  What this box mounts with is defaultRange(), which clamps it to box.timeRanges. */
const DEFAULT_INTERVAL = new SyncBoxCtx().interval;

const TITLE_MAP: Record<GraphInterval, string> = {
  day: 'Last day',
  week: 'Last week',
  month: 'Last month',
  year: 'Last year',
};

interface TableSquareProps {
  uuid: string;
  color: string;
  onToggle: (uuid: string) => void;
  onIsolate: (uuid: string) => void;
}

/** Reads the shared list itself, so a click re-renders the squares and not the whole table's columns. */
const TableSquare: FC<TableSquareProps> = ({ uuid, color, onToggle, onIsolate }) => {
  const { hiddenItems } = useContext(RegroupContext);
  return <XmColorSquare color={color} visible={!hiddenItems.includes(uuid)}
    tooltip={<span>Click to show/hide this item in all graphs<br />Double-click to show/hide other items.</span>}
    onClick={() => onToggle(uuid)}
    onDoubleClick={() => onIsolate(uuid)} />;
};

/** Facets shorter than this get no search box — it would be clutter. */
const FACET_SEARCH_MIN_VALUES = 8;

const ISO_DATE_TIME_REGEX = /^\d{4}-\d{2}-\d{2}T/;

const FacetPanel: FC<{
  values: PerformanceFacetValue[];
  selected: string[];
  onToggle: (value: string, checked: boolean) => void;
}> = ({ values, selected, onToggle }) => {
  const [search, setSearch] = useState('');
  const term = search.trim().toLowerCase();
  // Selected values stay listed whatever the term is — a facet must never hide its own active
  // state, or the only way back to it is guessing the term that reveals it again.
  const shown = term
    ? values.filter(v => v.value.toLowerCase().includes(term) || selected.includes(v.value))
    : values;

  return (
    <>
      {values.length > FACET_SEARCH_MIN_VALUES &&
        <Input
          size="small"
          allowClear
          prefix={<SearchOutlined />}
          placeholder="Filter"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />}
      <div className="performance-box-facet-values">
        {shown.map(({ value, count }) => (
          <Checkbox key={value} checked={selected.includes(value)} onChange={e => onToggle(value, e.target.checked)}>
            <span className="performance-box-facet-value">
              <span>{value}</span>
              <span className="performance-box-facet-count">{count}</span>
            </span>
          </Checkbox>
        ))}
        {!shown.length && <span className="performance-box-facet-count">No match</span>}
      </div>
    </>
  );
};

// Menu page URLs follow the pattern /api/menu/v1/page/{hw_type}/{type}?item_id=...&group_id=...#tab=...
const parseMenuUrl = (url: string): { hw_type?: string; type?: string; item_id?: string; group_id?: string; } => {
  if (!url) return {};
  const withoutPrefix = url.replace(/^.*\/page\//, '').split('#')[0];
  const [pathPart, queryPart] = withoutPrefix.split('?');
  const [hw_type, type] = pathPart.split('/');
  const params = new URLSearchParams(queryPart ?? '');
  return {
    hw_type,
    type,
    item_id: params.get('item_id') ?? undefined,
    group_id: params.get('group_id') ?? undefined,
  };
};

class PerformanceBoxPartInner extends AbstractGraphPart<PerformanceBox, PerformanceBoxState> {

  declare props: Readonly<PerformanceBoxPartInnerProps>;

  constructor(props: PerformanceBoxPartInnerProps) {
    super(props);
    this.state = {
      ...this.state,
      selectedFilters: {},
      facets: [],
      matchedUuids: [],
      graphUuids: null,
      sidebarVisible: false,
      tableBase: null,
      tableLoading: false,
      tableRowUuids: [],
      regroup: { ...DEFAULT_REGROUP, setHiddenItems: items => this.setTableHiddenItems(items) },
      tableTotal: 0,
    };
    this.common = {
      availableMetrics: [],
      tabName: this.props.tabName,
      subTabName: this.props.subTabName,
      tabId: this.props.tabId,
      // dashUrl intentionally omitted: it enables the star (add to dashboard) button, disabled for Performance for now.
      colorMap: this.buildColorMap(),
      setDashboardItems: (fgs: FindItem[]) => this.setState({ dashboardGraphs: fgs }),
      setMaxValue: () => undefined,
    };
  }

  private buildColorMap(): Record<string, string> {
    const { box } = this.props;
    const colorPalette: Record<string, string> = {};
    const otherUuids = [...box.uuids, KTM.ITEM_OTHERS];
    otherUuids.forEach((uuid, i) => {
      const color = ColorUtil.colorPalette[i % ColorUtil.colorPalette.length];
      for (const metric of box.metrics) {
        colorPalette[uuid + metric.metric] = color;
      }
    });
    for (const metric of box.metrics) {
      colorPalette[KTM.ITEM_DELETED + metric.metric] = ColorUtil.NO_DATA_COLOR;
    }
    return colorPalette;
  }

  /**
   * What the last fetch ran with. Compared instead of `prevProps` because XmGraphControls
   * republishes the default on every mount, which would otherwise look like a change.
   */
  private fetchedInterval: CustomGraphInterval = DEFAULT_INTERVAL;
  private fetchedStart = 0;
  private fetchedEnd = 0;

  componentDidMount(): void {
    super.componentDidMount();
    this.setState({ canLoadNonDaily: this.props.box.uuids.length < 500 });
    // Every page starts at the default interval, so fetch that — not a value the page-global
    // store may still hold from a previous page.
    void this.fetchFilteredData(this.defaultRange());
  }

  componentDidUpdate(): void {
    const next = this.props.syncSlice;

    // Only the user changes the slice (the rolling clock does not), so a new range starts a
    // new view with every item shown; the graphs follow the shared list.
    const rangeChanged = next.interval !== this.fetchedInterval
      || (next.interval === 'custom' && (next.start !== this.fetchedStart || next.end !== this.fetchedEnd));
    if (!rangeChanged) return;
    this.setTableHiddenItems([]);
    void this.fetchFilteredData();
  }

  /** Must match what XmGraphControls publishes on mount, or the box fetches twice. */
  private defaultRange(): ResolvedRange {
    const allowed = resolveGraphIntervals(this.props.box.timeRanges);
    const interval = allowed.includes(DEFAULT_INTERVAL as GraphInterval)
      ? DEFAULT_INTERVAL as GraphInterval
      : allowed[0];
    return { interval, start: this.getStart(interval), end: this.getEnd(interval) };
  }

  /**
   * The range every fetch and graph in this box must agree on. A preset takes it from
   * AbstractGraphPart's rolling clock; a custom one carries its own absolute bounds.
   */
  private resolveRange(): ResolvedRange {
    const { interval, start, end } = this.props.syncSlice;
    // Guards the store's initial 0/0 — a custom interval without bounds would fetch from the epoch.
    if (interval === 'custom' && start && end)
      return {
        interval: end - start > CUSTOM_RANGE_DAY_LIMIT ? GRAPH_INTERVAL.month : GRAPH_INTERVAL.day,
        start,
        end,
      };
    const preset = interval === 'custom' ? GRAPH_INTERVAL.day : interval;
    return { interval: preset, start: this.getStart(preset), end: this.getEnd(preset) };
  }

  // ── Server-side filtering ────────────────────────────────────────────────────

  /** @param override range to use instead of the store's — see componentDidMount. */
  private async fetchFilteredData(override?: ResolvedRange): Promise<void> {
    const { box, url } = this.props;
    const { hw_type, type, item_id, group_id } = parseMenuUrl(url);
    const range = override ?? this.resolveRange();
    this.fetchedInterval = override ? override.interval : this.props.syncSlice.interval;
    this.fetchedStart = range.start;
    this.fetchedEnd = range.end;

    // A single-item box without filter properties (e.g. the CPU Performance subtab of an OS agent
    // page, which may be shown under a Power/Skytap page URL) has nothing to filter or facet and its
    // page has no ingredients builder, so the server round trip would only fail.
    const nothingToFilter = !box.filterProperties?.length && box.uuids.length <= 1;

    if (!hw_type || !type || nothingToFilter) {
      // Fallback: no server-resolvable page context, use the full uuid list unfiltered.
      this.setState({ facets: [], matchedUuids: box.uuids });
      await this.fetchTableData(box.uuids, range);
      return;
    }

    const { start, end } = range;
    const body: PerformanceFilterRequestDTO = {
      hw_type,
      type,
      item_id,
      group_id,
      tab: box.tab,
      selectedFilters: this.state.selectedFilters,
      start,
      end,
    };

    try {
      const resp = await postApi<PerformanceFilterResponseWrapperDTO, PerformanceFilterRequestDTO>(
        `${API_URL.MENU}/performance-filter/${hw_type}/${type}`,
        body,
      );
      const { facets, uuids } = resp.data.data;
      // Deliberately not publishing `graphUuids`: this list is a pre-table estimate (the table
      // fetches with deleted=hide/skipNull, so items without metrics drop out), and setting it
      // made every filter change fetch and redraw all graphs twice. The table is the authority
      // — see setGraphUuids and fetchTableData's fallbacks.
      this.setState({ facets, matchedUuids: uuids });
      await this.fetchTableData(uuids, range);
    } catch (e) {
      Log.error('PerformanceBoxPart: failed to fetch filtered data', e as AxiosError);
    }
  }

  /** Clears the sidebar facets. Per-facet search terms are view state inside FacetPanel and
   *  deliberately left alone — they filter the list, not the data. */
  private readonly handleResetFilters = (): void => {
    this.setState({ selectedFilters: {} }, () => void this.fetchFilteredData());
  };

  private readonly handleSidebarFilterToggle = (label: string, value: string, checked: boolean): void => {
    this.setState(
      prev => {
        const current = prev.selectedFilters[label] ?? [];
        return {
          selectedFilters: {
            ...prev.selectedFilters,
            [label]: checked ? [...current, value] : current.filter(v => v !== value),
          },
        };
      },
      () => void this.fetchFilteredData(),
    );
  };

  /**
   * Single writer for `graphUuids`: every graph keys its fetch on `box.uuids.join(',')`, so an
   * accepted change costs one request and one Plotly redraw PER GRAPH.
   */
  private setGraphUuids(next: string[]): void {
    if (this.state.graphUuids && sameMembers(next, this.state.graphUuids)) return;
    this.setState({ graphUuids: next });
  }

  private setTableHiddenItems(hiddenItems: string[]): void {
    if (sameMembers(hiddenItems, this.state.regroup.hiddenItems)) return;
    this.setState(prev => ({ regroup: { ...prev.regroup, hiddenItems } }));
  }

  /** As the graph legend square (colorSquare), but in all graphs. */
  private readonly toggleItem = (uuid: string): void => {
    const { hiddenItems } = this.state.regroup;
    this.setTableHiddenItems(hiddenItems.includes(uuid) ? hiddenItems.filter(u => u !== uuid) : [...hiddenItems, uuid]);
  };

  private readonly isolateItem = (uuid: string): void => {
    const { hiddenItems } = this.state.regroup;
    this.setTableHiddenItems(hiddenItems.length
      ? []
      // Others/Deleted are graph-only traces
      : [...this.state.tableRowUuids.filter(u => u !== uuid), KTM.ITEM_OTHERS, KTM.ITEM_DELETED]);
  };

  // The table filters its rows itself (client-side, see Table.tsx/Grid.tsx onFilter).
  // Rather than re-deriving that same filter server-side, just read back which
  // rows are currently visible and send their uuids straight to the backend for
  // the chart data — no separate filter-translation/round-trip needed.
  private readonly handleTableFilteredDataChange = (visibleRows: KTC[]): void => {
    const { tableRowUuids } = this.state;
    const next = visibleRows.map(row => tableRowUuids[row.key as number]).filter(Boolean);
    // The table reports every change, sorting included — same rows, new order. Only the set
    // matters: XmGraph's key is order-sensitive, so a reordered array would refetch and redraw
    // every graph. Keeping the previous order is deliberate — series order isn't the table's.
    this.setGraphUuids(next);
  };

  private async fetchTableData(uuids: string[], range: ResolvedRange): Promise<void> {
    const { box } = this.props;
    // No table here, so nothing reports visible rows back — the graphs take the matched set.
    if (!box.columns?.length) {
      this.setGraphUuids(uuids);
      return;
    }

    if (!uuids.length) {
      // The table unmounts with no rows, so its callback cannot clear the graphs either.
      this.setState({ tableBase: null });
      this.setGraphUuids([]);
      return;
    }

    const metrics = box.columns.map(c => c.metric);
    const { start, end } = range;
    const body: TimeseriesRequestDTO = {
      uuid: uuids,
      metrics,
      start,
      end,
    };
    const params: TimeseriesRequestParams = {
      parent: box.parent?.subsystem,
      deleted: box.withoutDeleted ? 'hide' : undefined,
      skipNull: box.skipNull,
      // Same limit and order as the graphs (see XmGraph), applied by the server
      top: getTopItems(),
      order: box.sort?.order || GLOB?.userInfo?.configuration?.graphLegendOrderBy || TIMESERIES_TOP_ORDER.avg,
    };

    this.setState({ tableLoading: true });
    try {
      const resp = await postApi<TimeseriesResponseDTO, TimeseriesRequestDTO>(
        API_URL.METRICS + '/data/timeseries',
        body,
        { params },
      );
      const data = resp.data.data;

      // Collect per-uuid values and properties
      interface RowData { uuid: string; name: string; parentLabel?: string; parentUrl?: string; values: Record<string, number>; }
      const rowMap = new Map<string, RowData>();

      for (const metric of metrics) {
        const items = data.metrics?.[metric] ?? [];
        for (const item of items) {
          const { uuid, name, parent, avg } = item.metadata;
          if (!uuid) continue;
          if (!rowMap.has(uuid)) {
            rowMap.set(uuid, { uuid, name: name ?? uuid, parentLabel: parent?.label, parentUrl: parent?.url, values: {} });
          }
          rowMap.get(uuid).values[metric] = avg;
        }
      }

      // The server applied the limit (top N by the first metric, the rest summed into an Others item without uuid, skipped above)
      const tableTotal = rowMap.size + (data.metadata?.others ?? 0);

      // Resolve property values per uuid
      const propValues: Record<string, Record<string, string>> = {};
      const propUrls: Record<string, Record<string, string>> = {};
      if (box.properties?.length) {
        for (const [uuid] of rowMap) {
          propValues[uuid] = {};
          propUrls[uuid] = {};
          for (const propLabel of box.properties.map(p => p.label)) {
            const prop = box.properties.find(p => p.label === propLabel);
            if (prop) {
              const url = prop.values?.[uuid]?.url;
              if (url) propUrls[uuid][propLabel] = url;
              const raw = prop.values?.[uuid]?.value;
              if (raw != null) {
                propValues[uuid][propLabel] = ISO_DATE_TIME_REGEX.test(raw)
                  ? DateUtil.getDateISO(raw)
                  : raw;
              }
            }
          }
        }
      }

      // Build TableBase header
      let order = 0;
      const header: TableHeader[] = [];

      // Name column
      header.push({ order: order++, value: box.nameColumnLabel ?? 'Name', trim: true });

      // Parent column
      if (box.parent?.label) {
        header.push({ order: order++, value: box.parent.label, trim: true });
      }

      // Property columns
      for (const prop of box.properties ?? []) {
        header.push(prop.unit
          ? {
            order: order++,
            value: prop.label,
            trim: false,
            number: true,
            unit: prop.unit,
            shortcut: prop.shortcut,
            prefix: prop.defaultPrefix,
            decimal: prop.decimal,
          }
          : { order: order++, value: prop.label, trim: true });
      }

      // Metric columns
      for (const [i, col] of box.columns.entries()) {
        header.push({
          order: order++,
          value: col.label ?? col.metric,
          trim: false,
          number: true,
          unit: col.unit,
          shortcut: col.shortcut,
          prefix: col.defaultPrefix,
          decimal: col.decimal,
          // Only the first column: antd puts EVERY defaultSortOrder into its initial sort state,
          // so marking them all shows every metric header as sorted until the first click.
          sort: i === 0 ? 'desc' : undefined,
          styleClass: col.thermometer ? TABLE_STYLE_CLASS.thermometer : undefined,
          disable: col.sortable === false ? { sort: true } : undefined,
        });
      }

      // Build TableBase rows
      const rows: TableCell[][] = [];
      for (const row of rowMap.values()) {
        let cellOrder = 0;
        const cells: TableCell[] = [];

        // Name cell
        cells.push({ order: cellOrder++, value: [row.name], url: [box.nameUrls?.[row.uuid]] });

        // Parent cell
        if (box.parent?.label) {
          cells.push({ order: cellOrder++, value: [row.parentLabel ?? ''], url: row.parentUrl ? [row.parentUrl] : undefined });
        }

        // Property cells
        for (const propLabel of box.properties?.map(p => p.label) ?? []) {
          const propUrl = propUrls[row.uuid]?.[propLabel];
          cells.push({ order: cellOrder++, value: [propValues[row.uuid]?.[propLabel] ?? ''], url: propUrl ? [propUrl] : undefined });
        }

        // Metric cells
        for (const col of box.columns) {
          const val = row.values[col.metric];
          cells.push({
            order: cellOrder++,
            value: [val ?? ''],
            styleClass: col.thermometer ? TABLE_STYLE_CLASS.thermometer : undefined,
          });
        }

        rows.push(cells);
      }

      const tableBase: TableBase = { header, rows, orientation: ORIENTATION.horizontal };
      const tableRowUuids = Array.from(rowMap.keys());
      this.setState({ tableBase, tableLoading: false, tableRowUuids, tableTotal });
    } catch (e) {
      Log.error('PerformanceBoxPart: failed to fetch table data', e as AxiosError);
      this.setState({ tableLoading: false });
    }
  }

  // ── Sidebar filter helpers ──────────────────────────────────────────────────

  private get filterableProps(): { label: string; }[] {
    const { box } = this.props;
    if (!box.filterProperties?.length) return [];
    return box.filterProperties.map(label => ({ label }));
  }

  // ── Render: sidebar ─────────────────────────────────────────────────────────

  private renderSidebar(): React.ReactNode {
    const filterables = this.filterableProps;
    if (!filterables.length) return null;
    const { selectedFilters, sidebarVisible, facets } = this.state;

    if (!sidebarVisible) {
      return <></>;
    }

    return (
      <div className="performance-box-body-side">
        <Collapse className="xm-side-collapse" defaultActiveKey={filterables.map(f => f.label)}>
          {filterables.map(({ label }) => {
            const valueCounts = (facets.find(f => f.label === label)?.values ?? [])
              .slice()
              .sort((a, b) => b.count - a.count);
            const selected = selectedFilters[label] ?? [];
            return (
              <Collapse.Panel
                key={label}
                header={
                  <span style={{ fontWeight: 600 }}>
                    {label}
                    {selected.length > 0 && (
                      <Badge count={selected.length} size="small" style={{ marginLeft: 6 }} />
                    )}
                  </span>
                }
              >
                <FacetPanel
                  values={valueCounts}
                  selected={selected}
                  onToggle={(value, checked) => this.handleSidebarFilterToggle(label, value, checked)}
                />
              </Collapse.Panel>
            );
          })}
        </Collapse>
      </div>
    );
  }

  // ── Render: graphs ───────────────────────────────────────────────────────────

  private renderSingleGraph(box: GraphBase, range: ResolvedRange, isFirst: boolean): React.ReactNode {
    const { interval, start, end } = range;
    // A single-metric panel is titled with that metric's own label; else fall back to the interval title.
    const title = (box.metrics.length === 1 ? (box.metrics[0].longLabel ?? box.metrics[0].label ?? TITLE_MAP[interval]) : TITLE_MAP[interval]);

    const graph = (
      <XmGraph
        key={`graph_${interval}_${box.metrics.map(m => m.metric).join('_')}`}
        box={box}
        interval={interval}
        common={this.common}
        type={GraphType.regular}
        end={end}
        start={start}
        title={title}
        showLegend={this.props.syncSlice.showLegend}
        onLoadFinished={isFirst ? () => this.setState({ canLoadNonDaily: true }) : undefined}
      />
    );

    if (isFirst) {
      return this.state.canLoadNonDaily == null ? <XmSpinner /> : graph;
    }
    return this.state.canLoadNonDaily ? <LazyLoadComponent>{graph}</LazyLoadComponent> : <XmSpinner />;
  }

  private makeMetricsBox(metrics: GraphBase['metrics']): GraphBase {
    const { box } = this.props;

    return {
      ...box,
      metrics,
      uuids: this.state.graphUuids,
      properties: box.properties?.filter(p => p.showInGraph),
    };
  }

  private renderGraphs(): React.ReactNode {
    const { box } = this.props;
    // The table reports the rows to chart; mounting the graphs earlier fetches an empty list first.
    if (!this.state.graphUuids) return <XmSpinner />;
    if (!this.state.graphUuids.length) return <Empty description="No data" image={Empty.PRESENTED_IMAGE_SIMPLE} />;
    const charted = box.metrics.filter(m => !m.legendOnly);
    const CHARTS_PER_ROW = 3;
    const charts = charted.map(metric => ({ key: metric.metric, metrics: [metric] }));
    const rows: typeof charts[] = [];
    for (let i = 0; i < charts.length; i += CHARTS_PER_ROW) {
      rows.push(charts.slice(i, i + CHARTS_PER_ROW));
    }
    // Once per render, so the rolling clock can't tick between two panels.
    const range = this.resolveRange();

    return (
      <GraphHeightContext.Provider value={rows.length > 1 ? MULTI_ROW_GRAPH_HEIGHT : undefined}>
        <div className="performance-box-body-content-graphs">
          {rows.map((row, rowIndex) => (
            <Row key={row.map(c => c.key).join('_')}>
              {row.map((chart, i) => (
                <Col
                  key={chart.key}
                  lg={24 / row.length}
                >
                  {this.renderSingleGraph(this.makeMetricsBox(chart.metrics), range, rowIndex === 0 && i === 0)}
                </Col>
              ))}
            </Row>
          ))}
        </div>
      </GraphHeightContext.Provider>
    );
  }

  private renderTop(): React.ReactNode {
    const { sidebarVisible } = this.state;
    const hasFilters = this.filterableProps.length > 0;
    const activeFilterCount = Object.values(this.state.selectedFilters)
      .reduce((total, vals) => total + (vals?.length ?? 0), 0);

    return (
      <div className="performance-box-top">
        {hasFilters
          ? <span className="performance-box-top-filter">
            <Button
              size="small"
              type="text"
              icon={<MdFilterList />}
              onClick={() => this.setState({ sidebarVisible: !sidebarVisible })}
            >
              {sidebarVisible ? 'Hide Filter' : 'Filter'}
              {activeFilterCount > 0 &&
                <Badge count={activeFilterCount} size="small" />}
            </Button>
            {activeFilterCount > 0 &&
              <Button
                className="performance-box-top-filter-reset"
                size="small"
                type="text"
                icon={<FaFilterCircleXmark />}
                title="Reset filters"
                onClick={this.handleResetFilters}
              />}
          </span>
          : <span />}
        <XmGraphControls intervals={this.props.box.timeRanges} />
      </div>
    );
  }

  // ── Render: table ────────────────────────────────────────────────────────────

  private cachedTableBase: TableBase | null = null;
  private cachedTable: [BoxColumn[], KTC[]] | null = null;
  private cachedSquareRows: string[] | null = null;
  private cachedSquareCols: ColProps<KTC & XmTableEntry>[] = [];

  /** Cached: a new array re-runs BoxTable's column memos. */
  private squareColumns(): ColProps<KTC & XmTableEntry>[] {
    const { tableRowUuids } = this.state;
    if (this.cachedSquareRows === tableRowUuids) return this.cachedSquareCols;
    this.cachedSquareRows = tableRowUuids;
    // one color per item over all metrics, see buildColorMap
    const metric = this.props.box.metrics[0]?.metric;
    this.cachedSquareCols = [{
      key: 'color',
      className: 'square-td',
      width: COLOR_SQUARE_WIDTH,
      render: (_value, record) => {
        const uuid = tableRowUuids[record.key as number];
        const color = this.common.colorMap[uuid + metric];
        return color ? <TableSquare uuid={uuid} color={color} onToggle={this.toggleItem} onIsolate={this.isolateItem} /> : null;
      },
    }];
    return this.cachedSquareCols;
  }

  /** Tells that the table and graphs list only the top items, see the graph items limit in app settings. */
  private renderLimitNote(): React.ReactNode {
    const { box } = this.props;
    const { tableRowUuids, tableTotal } = this.state;
    if (tableTotal <= tableRowUuids.length) return null;
    return (
      <div className="performance-box-limit-note">
        Only {tableRowUuids.length} {box.itemLabel ?? 'items'} out of {tableTotal} are displayed. You can change this value in the app settings.
      </div>
    );
  }

  private renderTable(): React.ReactNode {
    const { tableBase, tableLoading } = this.state;
    if (!tableBase) return null;
    if (this.cachedTableBase !== tableBase) {
      this.cachedTableBase = tableBase;
      this.cachedTable = baseTable(tableBase);
    }
    const [columns, tableData] = this.cachedTable;
    return (
      <BoxTable
        columns={columns}
        data={tableData}
        orientation={tableBase.orientation}
        tableProps={{ loading: tableLoading, pagination: false }}
        fillHeight
        onFilteredDataChange={this.handleTableFilteredDataChange}
        leadingColumns={this.squareColumns()}
        export={TABLE_EXPORT}
        stretch
      />
    );
  }

  // ── Render ───────────────────────────────────────────────────────────────────

  render(): React.ReactNode {
    return (
      <RegroupContext.Provider value={this.state.regroup}>
        <div className="performance-box">
          {this.renderTop()}
          <div className="performance-box-body">
            {this.renderSidebar()}
            <div className="performance-box-body-content">
              {this.renderGraphs()}
              {this.renderTable()}
              {this.renderLimitNote()}
            </div>
          </div>
        </div>
      </RegroupContext.Provider>
    );
  }
}

const PerformanceBoxPart: FC<GraphPartProps<PerformanceBox>> = props => {
  const syncSlice = useAppGlobStore(useShallow(s => ({
    interval: s.syncBoxCtx.interval,
    showLegend: s.syncBoxCtx.showLegend,
    start: s.syncBoxCtx.start,
    end: s.syncBoxCtx.end,
  })));
  return <PerformanceBoxPartInner {...props} syncSlice={syncSlice} />;
};

export default PerformanceBoxPart;
