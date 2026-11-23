import { DeleteOutlined, HolderOutlined } from '@ant-design/icons';
import { Color } from '@const/color.constants';
import { CHART_TYPE, METRIC_AGGREGATE } from '@const/pageResponse.constants';
import type { DragEndEvent } from '@dnd-kit/core';
import { DndContext } from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { IMetric } from '@dto/architecture.dto';
import { ChartType, MetricAggregate } from '@dto/pageResponse.dto';
import { Segmented, Tooltip } from 'antd';
import { ReactNode, useMemo, useState } from 'react';
import { XmButton } from 'src/component/button/XmButton';
import OptionDetail from 'src/component/select/OptionDetail';
import { optionDetail } from 'src/component/select/optionMeta';
import { XmSelect } from 'src/component/select/XmSelect';
import { GLOB } from 'src/util/Glob';
import { UnitHelper } from 'src/util/UnitHelper';
import GraphBuilderColorPicker from './GraphBuilderColorPicker';
import { MetricEntry } from './graphBuilderTypes';

const TYPE_OPTIONS = [
  { value: CHART_TYPE.line, label: 'Line' },
  { value: CHART_TYPE.area, label: 'Area' },
];

const AGGREGATION_LABELS: Record<string, string> = {
  '': 'None',
  [METRIC_AGGREGATE.sum]: 'Sum',
  [METRIC_AGGREGATE.max]: 'Max',
  [METRIC_AGGREGATE.avg]: 'Avg',
};

const AGGREGATION_OPTIONS = [
  { value: '', label: AGGREGATION_LABELS[''] },
  { value: METRIC_AGGREGATE.sum, label: AGGREGATION_LABELS[METRIC_AGGREGATE.sum] },
  { value: METRIC_AGGREGATE.max, label: AGGREGATION_LABELS[METRIC_AGGREGATE.max] },
  { value: METRIC_AGGREGATE.avg, label: AGGREGATION_LABELS[METRIC_AGGREGATE.avg] },
];

const REORDER_HINT = <>Drag rows to reorder — sets legend order and stacking layers<br />Lines always draw above areas</>;

const metricLabel = (m: IMetric) => m.longLabel || m.label || m.metric;

const aggregationLabel = (a: MetricAggregate) => AGGREGATION_LABELS[a] ?? a;

const nextFreeColor = (entries: MetricEntry[], skipMetric?: string): string => {
  const used = new Set(entries
    .map((e, i) => (e.metric === skipMetric ? undefined : e.color ?? Color.getIndexColor(i)))
    .filter((c): c is string => !!c));
  return Color.colors.find(c => !used.has(c)) ?? Color.getIndexColor(entries.length);
};

interface Props {
  value?: MetricEntry[];
  onChange?: (value: MetricEntry[]) => void;
  available: IMetric[];
  loading?: boolean;
  perItem: boolean;
  itemsSelected: boolean;
}

function useMetricApi({ value = [], onChange, available }: Props) {
  const { readonly } = GLOB.userInfo;

  const labelByMetric = useMemo(() => {
    const map = new Map<string, string>();
    available.forEach(m => {
      const shortcut = UnitHelper.getMetricShortcut(m);
      map.set(m.metric, shortcut ? `${metricLabel(m)} · ${shortcut}` : metricLabel(m));
    });
    return map;
  }, [available]);

  const unitByMetric = useMemo(() => {
    const map = new Map<string, IMetric['unit']>();
    available.forEach(m => map.set(m.metric, m.unit));
    return map;
  }, [available]);

  // A graph mixes only same-unit metrics: lock to the first still-present metric's unit.
  const lockedUnit = useMemo(() => {
    for (const e of value) {
      const u = unitByMetric.get(e.metric);
      if (u != null) return u;
    }
    return undefined;
  }, [value, unitByMetric]);

  // Used by the tooltip on unit-locked (disabled) options in the add dropdown.
  const lockedUnitLabel = useMemo(() => {
    if (lockedUnit == null) return undefined;
    const m = available.find(am => am.unit === lockedUnit);
    return m?.unitLabel || String(lockedUnit);
  }, [available, lockedUnit]);

  const addOptions = useMemo(() =>
    available.map(m => {
      const shortcut = UnitHelper.getMetricShortcut(m);
      return {
        value: m.metric,
        label: metricLabel(m),
        detail: shortcut,
        text: shortcut ? `${metricLabel(m)} ${shortcut}` : metricLabel(m),
        disabled: lockedUnit != null && m.unit !== lockedUnit,
      };
    }),
    [available, lockedUnit]);

  const selectedMetrics = useMemo(() => value.map(e => e.metric), [value]);

  const labelFor = (metric: string) => labelByMetric.get(metric) ?? metric;
  const add = (metric: string) =>
    onChange?.([...value, { metric, type: CHART_TYPE.line, stacked: false, color: nextFreeColor(value) }]);
  const update = (metric: string, patch: Partial<MetricEntry>) =>
    onChange?.(value.map(e => (e.metric === metric ? { ...e, ...patch } : e)));
  const remove = (metric: string) => onChange?.(value.filter(e => e.metric !== metric));
  const clear = () => onChange?.([]);
  const move = (fromMetric: string, toMetric: string) => {
    const from = value.findIndex(e => e.metric === fromMetric);
    const to = value.findIndex(e => e.metric === toMetric);
    if (from >= 0 && to >= 0 && from !== to) onChange?.(arrayMove(value, from, to));
  };

  return { readonly, value, addOptions, selectedMetrics, lockedUnitLabel, labelFor, add, update, remove, clear, move };
}

function AddMetricSelect({ api, loading }: Readonly<{ api: ReturnType<typeof useMetricApi>; loading?: boolean; }>) {
  const [open, setOpen] = useState(false);
  return (
    <XmSelect
      className="xm-mv-add"
      mode="multiple"
      value={api.selectedMetrics}
      placeholder="Add metric"
      loading={loading}
      disabled={api.readonly || !api.addOptions.length}
      options={api.addOptions}
      onSelect={(m: string) => api.add(m)}
      onDeselect={(m: string) => api.remove(m)}
      showSearch={{ optionFilterProp: 'text' }}
      onOpenChange={setOpen}
      defaultActiveFirstOption={false}
      optionRender={option => {
        const content = <OptionDetail label={option.label} detail={optionDetail(option.data)} />;
        return option.data.disabled
          ? <Tooltip title={`Only "${api.lockedUnitLabel}" metrics can be mixed in one graph`}>
            <span className="xm-mv-opt-locked">{content}</span>
          </Tooltip>
          : content;
      }}
      maxTagCount={0}
      maxTagPlaceholder={() => (open ? '' : 'Add metric')}
    />
  );
}

function SortableRow({ id, className, children }: Readonly<{ id: string; className: string; children: ReactNode; }>) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };
  return (
    <div ref={setNodeRef} style={style} className={className}>
      <span className="xm-mv-drag" {...attributes} {...listeners} title="Drag to reorder">
        <HolderOutlined />
      </span>
      {children}
    </div>
  );
}

function SortableList({ api, children }: Readonly<{ api: ReturnType<typeof useMetricApi>; children: ReactNode; }>) {
  const onDragEnd = (e: DragEndEvent) => {
    if (e.over) api.move(String(e.active.id), String(e.over.id));
  };
  return (
    <DndContext onDragEnd={onDragEnd}>
      <SortableContext items={api.value.map(e => e.metric)} strategy={verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </DndContext>
  );
}

function CountHeader({ api }: Readonly<{ api: ReturnType<typeof useMetricApi>; }>) {
  return (
    <div className="xm-mv-count">
      <span>{api.value.length} selected</span>
      {!api.readonly && !!api.value.length && (
        <button type="button" className="xm-mv-clear" onClick={api.clear}>Clear all</button>
      )}
    </div>
  );
}

export default function GraphBuilderMetricsField(props: Readonly<Props>) {
  const api = useMetricApi(props);
  const { perItem, itemsSelected } = props;

  if (!itemsSelected) {
    return (
      <div className="xm-mv">
        <div className="xm-mv-empty">
          Select items first{api.value.length ? ' — the configured metrics will reappear' : ''}.
        </div>
      </div>
    );
  }

  // Line = non-stacked line, Area = stacked area — the Segmented drives both fields.
  const setType = (metric: string, type: ChartType) =>
    api.update(metric, type === CHART_TYPE.area
      ? { type: CHART_TYPE.area, stacked: true }
      : { type: CHART_TYPE.line, stacked: false });

  return (
    <div className="xm-mv">
      <CountHeader api={api} />
      <AddMetricSelect api={api} loading={props.loading} />
      {!!api.value.length && (
        <div className="xm-mv-head">
          <Tooltip title={REORDER_HINT}>
            <span className="xm-mv-head-drag"><HolderOutlined /></span>
          </Tooltip>
          <span>Metric</span>
          <span>Type</span>
          <span>Aggregation</span>
          <span>Color</span>
          <span />
        </div>
      )}
      <SortableList api={api}>
        {api.value.map((entry, idx) => {
          // Non-aggregated metric (single-graph) → chart colors it per item; aggregated/per-item → one pickable color.
          const autoPerItem = !perItem && !entry.aggregation;
          const colorEnabled = !api.readonly && !autoPerItem;
          const autoColor = Color.getIndexColor(idx);
          const colorTooltip = api.readonly ? undefined
            : colorEnabled ? entry.color ? 'Metric color'
              : 'Auto color (by position) — pick to bind it to the metric'
              : 'Color is auto-assigned per item — choose an aggregation to pick it';
          return (
            <SortableRow key={entry.metric} id={entry.metric} className="xm-mv-row">
              <span className="xm-mv-col-name">{api.labelFor(entry.metric)}</span>
              <Segmented size="small" disabled={api.readonly} value={entry.type} options={TYPE_OPTIONS}
                onChange={val => setType(entry.metric, val)} />
              <Tooltip title={!api.readonly && perItem ? 'Not available for per-item graphs' : undefined}>
                <span className="xm-mv-agg-wrap">
                  <XmSelect
                    size="small"
                    disabled={api.readonly || perItem}
                    value={entry.aggregation ?? ''}
                    options={AGGREGATION_OPTIONS}
                    onChange={(v: string) =>
                      api.update(entry.metric, { aggregation: v === '' ? undefined : (v as MetricAggregate) })}
                  />
                </span>
              </Tooltip>
              <Tooltip title={colorTooltip}>
                <span className="xm-mv-color-wrap">
                  <GraphBuilderColorPicker
                    disabled={!colorEnabled}
                    multi={autoPerItem}
                    value={entry.color ?? autoColor}
                    onChange={css => api.update(entry.metric, { color: css })}
                  />
                </span>
              </Tooltip>
              <XmButton type="text" className={api.readonly ? undefined : 'hover-danger'} title="Remove metric"
                icon={<DeleteOutlined />} disabled={api.readonly} onClick={() => api.remove(entry.metric)} />
            </SortableRow>
          );
        })}
      </SortableList>
      {!!api.value.length && (
        <div className="xm-mv-legend">
          <span>Legend preview:</span>
          {api.value.map((entry, idx) => {
            const autoPerItem = !perItem && !entry.aggregation;
            return (
              <span key={entry.metric} className="xm-mv-legend-item">
                <span
                  className={`xm-mv-legend-swatch${entry.type === CHART_TYPE.area ? ' xm-mv-legend-area' : ''}${autoPerItem ? ' xm-mv-legend-multi' : ''}`}
                  style={autoPerItem ? undefined : { backgroundColor: entry.color ?? Color.getIndexColor(idx) }}
                />
                {api.labelFor(entry.metric)}{autoPerItem ? ' · per item' : entry.aggregation ? ` · ${aggregationLabel(entry.aggregation)}` : ''}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
