import { AreaChartOutlined } from '@ant-design/icons';
import { CHART_TYPE } from '@const/pageResponse.constants';
import { IMetric } from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import type { DashboardGraph } from '@dto/dashboard.dto';
import { GraphBase, GraphInterval, Metric } from '@dto/pageResponse.dto';
import { DateUtil } from '@dto/util/DateUtil';
import { Checkbox, Form, Segmented } from 'antd';
import { AxiosError } from 'axios';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { XmButton } from 'src/component/button/XmButton';
import { GraphType } from 'src/component/graph/GraphTypes';
import { XmGraph } from 'src/component/graph/XmGraph';
import { XmSelect } from 'src/component/select/XmSelect';
import { regexApi } from 'src/component/selectItems/comp/preview/Preview';
import { RuleGroup } from 'src/component/selectItems/XmRuleList';
import { XmSpinner } from 'src/component/spinner/XmSpinner';
import { buildItemGroupRequest, hasSelection } from 'src/hook/useItemGroupMetrics';
import { Log } from 'src/service/log.service';
import { FormGraph, INTERVAL_OPTIONS, MetricEntry } from './graphBuilderTypes';

/**
 * Preview box tagged as custom graph, so plotting matches the dashboard one.
 */
type PreviewBox = GraphBase & Pick<DashboardGraph, 'type'>;

interface PlotState {
  boxes: PreviewBox[];
  perItem: boolean;
  range: { start: number; end: number; };
  interval: GraphInterval;
  revision: number;
}

interface Props {
  cls: string;
  available: IMetric[];
  catalogLoading?: boolean;
  readonly?: boolean;
}

const ALL_GRAPHS = '';

export default function GraphBuilderPreview({ cls, available, catalogLoading, readonly }: Readonly<Props>) {
  const form = Form.useFormInstance<FormGraph>();
  const rule = Form.useWatch<RuleGroup>('rule', form);
  const entries = Form.useWatch<MetricEntry[]>('metrics', form);
  const perItem = Form.useWatch('per_item', form);
  const interval = Form.useWatch('interval', form) ?? 'day';
  const legend = Form.useWatch('legend', form) ?? false;

  const [plot, setPlot] = useState<PlotState>();
  const [selectedGraph, setSelectedGraph] = useState<string>(ALL_GRAPHS);
  const allGraphsPickedRef = useRef(false);
  const [note, setNote] = useState<string>();
  const [loading, setLoading] = useState(false);
  const abortRef = useRef<AbortController>(undefined);
  const debounceRef = useRef<number>(undefined);
  const runIdRef = useRef(0);

  useEffect(() => () => abortRef.current?.abort(), []);

  const canPreview = hasSelection(rule) && !!entries?.length && !catalogLoading;

  const runPreview = (intv: GraphInterval) => {
    globalThis.clearTimeout(debounceRef.current);
    const v = form.getFieldsValue(true) as FormGraph;
    const selected = v.metrics ?? [];
    const lastIndex = selected.length - 1;
    const plotMetrics = selected.flatMap<Metric>((m, index) => {
      const info = available.find(am => am.metric === m.metric);
      return info ? [{
        ...info,
        metric: m.metric,
        type: m.type,
        stacked: m.type === CHART_TYPE.area,
        order: lastIndex - index,
        aggregate: v.per_item ? undefined : m.aggregation,
        color: m.color,
      }] : [];
    });
    if (!plotMetrics.length) {
      setLoading(false);
      Log.warn('Metrics catalog is not loaded yet — try again in a moment.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    regexApi(
      buildItemGroupRequest({ cls: v.class ?? cls, hwType: v.hw_type, subsystem: v.subsystem, rule: v.rule }),
      { signal: controller.signal },
    ).then(
      ({ data: { data: items } }) => {
        if (controller.signal.aborted) return;
        if (!items.length) {
          setPlot(undefined);
          setNote('No items match the current selection.');
          return;
        }
        const boxes: PreviewBox[] = v.per_item
          ? items.map(i => ({ type: 'custom_graph_per_item', uuids: [i.item_id], metrics: plotMetrics, graphLabel: i.label }))
          : [{ type: 'custom_graph', uuids: items.map(i => i.item_id), metrics: plotMetrics, graphLabel: v.label || 'Preview', aggregated: true }];
        setNote(undefined);
        if (!v.per_item) allGraphsPickedRef.current = false;
        setSelectedGraph(prev => {
          if (!v.per_item) return ALL_GRAPHS;
          if (allGraphsPickedRef.current) return ALL_GRAPHS;
          return boxes.some(b => b.uuids[0] === prev) ? prev : boxes[0].uuids[0];
        });
        setPlot({
          boxes,
          perItem: !!v.per_item,
          range: DateUtil.getRange(intv),
          interval: intv,
          revision: ++runIdRef.current,
        });
      },
      (reason: AxiosError<BasicResponseDTO>) => {
        if (controller.signal.aborted) return;
        Log.error(reason.response?.data?.message ?? 'Failed to resolve items for the preview!', reason);
      },
    ).finally(() => { if (!controller.signal.aborted) setLoading(false); });
  };

  const hidePreview = () => {
    // A pending debounced refresh would re-open the preview right after hiding it.
    globalThis.clearTimeout(debounceRef.current);
    abortRef.current?.abort();
    setPlot(undefined);
    setNote(undefined);
    setLoading(false);
    allGraphsPickedRef.current = false;
  };

  const plotOpenRef = useRef(false);
  plotOpenRef.current = !!plot;
  const intervalRef = useRef(interval);
  intervalRef.current = interval;
  useEffect(() => {
    if (!plotOpenRef.current) return;
    if (!hasSelection(rule) || !entries?.length) {
      setLoading(false);
      return;
    }
    setLoading(true);
    if (catalogLoading) return;
    debounceRef.current = window.setTimeout(() => runPreview(intervalRef.current), 700);
    return () => globalThis.clearTimeout(debounceRef.current);
  }, [rule, entries, perItem, interval, catalogLoading]);

  const pickedBox = plot?.perItem && selectedGraph !== ALL_GRAPHS
    ? plot.boxes.find(b => b.uuids[0] === selectedGraph)
    : undefined;

  const [pendingGraphs, setPendingGraphs] = useState(0);
  const renderSet = plot ? `${plot.revision}-${selectedGraph}` : '';
  const renderSetRef = useRef(renderSet);
  useLayoutEffect(() => {
    renderSetRef.current = renderSet;
    setPendingGraphs(plot ? plot.perItem && !pickedBox ? plot.boxes.length : 1 : 0);
  }, [renderSet]);
  const onGraphLoaded = (token: string) => () => {
    if (renderSetRef.current === token) setPendingGraphs(c => Math.max(0, c - 1));
  };
  const busy = loading || pendingGraphs > 0;

  return (
    <div className="xm-gb-preview">
      <div className="xm-gb-preview-bar">
        <Form.Item name="interval" noStyle>
          <Segmented options={INTERVAL_OPTIONS} disabled={readonly} />
        </Form.Item>
        <Form.Item name="legend" valuePropName="checked" noStyle>
          <Checkbox disabled={readonly}>Legend</Checkbox>
        </Form.Item>
        <XmButton icon={<AreaChartOutlined />} loading={loading && !plot} disabled={!plot && !canPreview}
          onClick={() => plot ? hidePreview() : runPreview(interval)}>
          {plot ? 'Hide preview' : 'Preview'}
        </XmButton>
        {plot?.perItem && canPreview && (
          <XmSelect
            size="small"
            className="xm-gb-preview-pick"
            value={selectedGraph}
            options={[
              { value: ALL_GRAPHS, label: `All graphs (${plot.boxes.length})` },
              ...plot.boxes.map(b => ({ value: b.uuids[0], label: b.graphLabel })),
            ]}
            onChange={(v: string) => { allGraphsPickedRef.current = v === ALL_GRAPHS; setSelectedGraph(v); }}
          />
        )}
        {note && <span className="xm-gb-preview-note">{note}</span>}
      </div>
      {canPreview && plot && (
        <div className={`xm-gb-preview-body${busy ? ' xm-gb-refreshing' : ''}`}>
          {busy && (
            <div className="xm-gb-preview-overlay">
              <XmSpinner size="small" />
            </div>
          )}
          {plot.perItem && !pickedBox
            ? (
              <div className="xm-gb-preview-grid" key={plot.revision}>
                {plot.boxes.map(box => (
                  <div key={box.uuids[0]} className="xm-gb-preview-cell">
                    <div className="xm-gb-preview-cell-title">{box.graphLabel}</div>
                    <XmGraph box={box} start={plot.range.start} end={plot.range.end} interval={plot.interval}
                      type={GraphType.dashboard} showLegend={legend} title={box.graphLabel} filename={box.graphLabel}
                      onLoadFinished={onGraphLoaded(renderSet)} />
                  </div>
                ))}
              </div>
            )
            : (
              <div className="xm-gb-preview-plot" key={`${plot.revision}-${selectedGraph}`}>
                <XmGraph box={pickedBox ?? plot.boxes[0]} start={plot.range.start} end={plot.range.end} interval={plot.interval}
                  type={GraphType.dashboard} showLegend={legend} title={(pickedBox ?? plot.boxes[0]).graphLabel} filename={(pickedBox ?? plot.boxes[0]).graphLabel}
                  onLoadFinished={onGraphLoaded(renderSet)} />
              </div>
            )}
        </div>
      )}
    </div>
  );
}
