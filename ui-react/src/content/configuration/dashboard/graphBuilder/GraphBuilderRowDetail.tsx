import { EyeOutlined } from '@ant-design/icons';
import { ItemGroupPreview } from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Divider, Form, Segmented } from 'antd';
import { AxiosError } from 'axios';
import { useEffect, useRef, useState } from 'react';
import { XmButton } from 'src/component/button/XmButton';
import { makePreviewApiData } from 'src/component/selectItems/comp/preview/CgPreviewHandler';
import { usePreviewModal } from 'src/component/selectItems/comp/preview/Preview';
import XmRule from 'src/component/selectItems/XmRule';
import { RuleGroup } from 'src/component/selectItems/XmRuleList';
import { XmSpinner } from 'src/component/spinner/XmSpinner';
import { getCustomGraph } from 'src/content/configuration/dashboard/graphBuilder/dashboardCustomGraphService';
import { hasSelection, useItemGroupMetrics } from 'src/hook/useItemGroupMetrics';
import { Log } from 'src/service/log.service';
import { GLOB } from 'src/util/Glob';
import GraphBuilderMetricsField from './GraphBuilderMetricsField';
import GraphBuilderPreview from './GraphBuilderPreview';
import { FormGraph, GraphBuilderFormValues, MetricEntry, customGraphToFormValues, resetFormTouched } from './graphBuilderTypes';

interface Props {
  cls: string;
  seed?: Partial<GraphBuilderFormValues>;
}

export default function GraphBuilderRowDetail({ cls, seed }: Readonly<Props>) {
  const form = Form.useFormInstance<FormGraph>();

  const subsystem = Form.useWatch('subsystem', form);
  const hwType = Form.useWatch('hw_type', form);
  const rule = Form.useWatch<RuleGroup>('rule', form);

  const { readonly } = GLOB.userInfo;
  const perItem = Form.useWatch('per_item', form) ?? false;

  const [showItemsPreview, itemsPreviewCtx] = usePreviewModal();

  const handleResultPreview = () => {
    const r = (rule ?? {}) as RuleGroup;
    const data: ItemGroupPreview = makePreviewApiData({
      cls, hwType: hwType ?? '', subsystem, parents: r.parents, regex: r.regex, tags: r.tags, items: r.items, exclude: r.exclude,
    });
    showItemsPreview({ subsystem, hw_type: hwType, data });
  };

  useEffect(() => {
    if (!perItem) return;
    const selected = (form.getFieldValue('metrics') as MetricEntry[] | undefined) ?? [];
    if (selected.some(m => m.aggregation !== undefined)) {
      form.setFieldsValue({ metrics: selected.map(m => ({ ...m, aggregation: undefined })) });
    }
  }, [perItem, form]);

  const graphId = (form.getFieldsValue(true) as FormGraph).dashboard_custom_graph_id;
  const loadedRef = useRef(false);
  const justLoadedRef = useRef(false);
  // Hydration survives collapse via the form store: a re-expanded row must not
  // refetch and clobber the user's unsaved edits with server state.
  const hydrated = Boolean((form.getFieldsValue(true) as FormGraph).__hydrated);
  // XmRule derives its mode (items/regex/tags) once at mount — defer until rule loads.
  const [loaded, setLoaded] = useState((!graphId || hydrated) && !seed);

  const seedAppliedRef = useRef(false);
  useEffect(() => {
    if (!seed || seedAppliedRef.current) return;
    seedAppliedRef.current = true;
    form.setFieldsValue(seed);
    justLoadedRef.current = true;
    setLoaded(true);
  }, [seed, form]);

  useEffect(() => {
    if (!loaded || !justLoadedRef.current) return;
    justLoadedRef.current = false;
    const id = globalThis.setTimeout(() => resetFormTouched(form), 0);
    return () => globalThis.clearTimeout(id);
  }, [loaded, form]);

  useEffect(() => {
    if (!graphId || hydrated || loadedRef.current) return;
    loadedRef.current = true;
    const controller = new AbortController();
    getCustomGraph(graphId, controller.signal).then(
      ({ data: { data } }) => {
        const values = customGraphToFormValues(data);
        // Keep fields the user edited while the row was collapsed. A subsystem/hw_type
        // edit invalidates the saved rule/metrics (and the matching programmatic class
        // reset), so the empty detail defaults stay for reconfiguration.
        const detailInvalidated = form.isFieldTouched('subsystem') || form.isFieldTouched('hw_type');
        const patch: Partial<FormGraph> = { __hydrated: true };
        (['label', 'dashboard_group_id', 'class', 'hw_type', 'subsystem'] as const).forEach(k => {
          if (!form.isFieldTouched(k) && !(k === 'class' && detailInvalidated)) patch[k] = values[k];
        });
        if (!detailInvalidated) {
          patch.rule = values.rule;
          patch.metrics = values.metrics;
          patch.per_item = values.per_item;
          patch.interval = values.interval;
          patch.legend = values.legend;
        }
        form.setFieldsValue(patch);
        justLoadedRef.current = true;
        setLoaded(true);
      },
      (reason: AxiosError<BasicResponseDTO>) => {
        if (controller.signal.aborted) return;
        loadedRef.current = false;
        Log.error(reason.response?.data?.message ?? 'Failed to load custom graph!', reason);
      }
    );
    return () => controller.abort();
  }, [graphId, hydrated, form]);

  const { metrics, loading: metricsLoading, error: metricsError } = useItemGroupMetrics({ cls, hwType, subsystem, rule });

  useEffect(() => {
    if (hasSelection(rule) && form.getFieldError('metrics').length) {
      void form.validateFields(['metrics']);
    }
  }, [rule, form]);

  const [catalogFetched, setCatalogFetched] = useState(false);
  useEffect(() => { if (metricsLoading) setCatalogFetched(true); }, [metricsLoading]);

  // Drop selected metrics that disappeared from the catalog after a rule change.
  // An empty rule is skipped: it is usually a transient edit (re-picking items),
  // so the configured metrics survive — saving is blocked by the validator anyway.
  // A failed catalog fetch is skipped too: its empty list means "unknown", not
  // "metrics gone" — pruning on it would wipe the user's selection.
  useEffect(() => {
    if (!loaded || metricsLoading || metricsError || !catalogFetched || !hasSelection(rule)) return;
    const selected = form.getFieldValue('metrics') as MetricEntry[] | undefined;
    if (!selected?.length) return;
    const availableSet = new Set(metrics.map(m => m.metric));
    const filtered = selected.filter(e => availableSet.has(e.metric));
    if (filtered.length !== selected.length) {
      form.setFieldValue('metrics', filtered);
    }
  }, [metrics, metricsLoading, metricsError, loaded, catalogFetched, rule, form]);

  return (
    <div className="xm-graph-builder-detail">

      <Divider titlePlacement="start" className="xm-divider-flush">Items</Divider>
      {loaded
        ? <XmRule cls={cls} hw_type={hwType ?? ''} subsystem={subsystem} mountPoint={['rule']} />
        : <XmSpinner size="small" />}
      {loaded && hasSelection(rule) && !!rule?.exclude && (
        <div className="xm-gb-result-preview">
          <XmButton icon={<EyeOutlined />} disabled={readonly} onClick={handleResultPreview}>
            Preview result
          </XmButton>
        </div>
      )}
      {itemsPreviewCtx}

      <Divider titlePlacement="start" className="xm-divider-flush">Graph mode</Divider>
      <Form.Item
        name="per_item"
        getValueProps={(v?: boolean) => ({ value: v ? 'per_item' : 'single' })}
        normalize={(v: string | number) => v === 'per_item'}
      >
        <Segmented
          disabled={readonly}
          options={[
            { value: 'single', label: 'Single graph' },
            { value: 'per_item', label: 'Graph per item' },
          ]}
        />
      </Form.Item>

      <Divider titlePlacement="start" className="xm-divider-flush">Metrics</Divider>
      <Form.Item
        name="metrics"
        rules={[{
          validator: (_, value?: MetricEntry[]) => {
            if (!hasSelection(form.getFieldValue('rule') as RuleGroup | undefined)) {
              return Promise.reject(new Error('Select at least one item'));
            }
            return value?.length ? Promise.resolve() : Promise.reject(new Error('Select at least one metric'));
          },
        }]}
      >
        <GraphBuilderMetricsField available={metrics} loading={metricsLoading} perItem={perItem} itemsSelected={hasSelection(rule)} />
      </Form.Item>

      <Divider titlePlacement="start" className="xm-divider-flush">Display</Divider>
      <GraphBuilderPreview cls={cls} available={metrics} catalogLoading={metricsLoading} readonly={readonly} />
    </div>
  );
}
