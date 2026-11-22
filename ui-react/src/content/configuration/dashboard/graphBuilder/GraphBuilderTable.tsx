import { HwTypesResponseDTO, IHwTypeBase, Subsystem, SubsystemsResponseDTO } from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { DashboardCustomGraphPreview } from '@dto/dashboard.dto';
import { BodyRowProps } from '@rc-component/table/es/Body/BodyRow';
import { Button, Form, FormInstance } from 'antd';
import { FormProviderProps } from 'antd/lib/form/context';
import axios, { AxiosError } from 'axios';
import { Attributes, PropsWithChildren, ReactElement, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { TreeMenuConfig } from 'src/component/dashboardTree/TreeContextMenu';
import { XmHelp } from "src/component/help/XmHelp";
import { XmTableScope } from 'src/component/table/XmTable';
import { ColProps, XmTableEntry } from "src/component/table/tableTypes";
import { createCustomGraph, deleteCustomGraph, getCustomGraph, updateCustomGraph } from 'src/content/configuration/dashboard/graphBuilder/dashboardCustomGraphService';
import { API_URL } from 'src/data/Api';
import { isClassWithHwType } from 'src/data/Class';
import { usePrompt } from 'src/hook/usePrompt';
import { Log } from 'src/service/log.service';
import { GLOB } from 'src/util/Glob';
import './GraphBuilder.less';
import { ActionsCell, DashboardGroupCell, HwTypeCell, NameCell, SubsystemCell, SubsystemLparCell } from './GraphBuilderColumns';
import GraphBuilderRowDetail from './GraphBuilderRowDetail';
import { FormGraph, GraphBuilderFormValues, IndexedGraph, SubsPromise, customGraphToFormValues, emptyFormValues, formValuesToDTO, resetFormTouched, subTypes, type GbTreeNode as TreeNode } from './graphBuilderTypes';

// Errors live inside the collapsed Items / Metrics rows — table expands the row on failure.
const ValidationFailedContext = createContext<((rowKey: string) => void) | null>(null);

const DirtyChangeContext = createContext<((rowKey: string, dirty: boolean) => void) | null>(null);

// Distinct, non-empty values of one column → antd `filters` entries, labelled via `text`.
function uniqueFilterOpts<T>(rows: T[], pick: (r: T) => string | undefined, text: (v: string) => string) {
  return rows
    .map(pick)
    .filter((v): v is string => !!v)
    .filter(GLOB.uniqueArrayFilter)
    .map(v => ({ text: text(v), value: v }));
}

interface Props {
  cls: string;
  items: DashboardCustomGraphPreview[];
  dashGroupTree: TreeNode[];
  ancestorsByGroupId: Map<string, string[]>;
  treeComplete: boolean;
  treeMenu: TreeMenuConfig<TreeNode>;
  onChanged: () => void;
}

export default function GraphBuilderTable({ cls, items, dashGroupTree, ancestorsByGroupId, treeComplete, treeMenu, onChanged }: Readonly<Props>) {
  const { readonly } = GLOB.userInfo;
  const [graphs, setGraphs] = useState<IndexedGraph[]>(
    () => items.map(g => ({ ...g, rowKey: g.dashboard_custom_graph_id })).sort((a, b) => GLOB.naturalSort(a.label, b.label))
  );
  // Client keys for unsaved rows — a counter (not list length) so rapid Adds can't collide.
  const newRowSeq = useRef(0);
  const [tscope] = useState(() => new XmTableScope<IndexedGraph>('plain'));
  const [activeRows, setActiveRows] = useState<string[]>([]);
  const [isLoadingDelete, setIsLoadingDelete] = useState(false);

  const [dirtyKeys, setDirtyKeys] = useState<Set<string>>(() => new Set());
  const handleDirtyChange = useCallback((rowKey: string, dirty: boolean) => {
    setDirtyKeys(prev => {
      if (dirty === prev.has(rowKey)) return prev;
      const next = new Set(prev);
      if (dirty) next.add(rowKey); else next.delete(rowKey);
      return next;
    });
  }, []);
  usePrompt({ message: 'You have unsaved custom graph!' }, dirtyKeys.size > 0);

  const hasHwType = isClassWithHwType(cls);
  const [hwTypes, setHwTypes] = useState<IHwTypeBase[] | undefined>(undefined);
  const [hwTypesLoading, setHwTypesLoading] = useState<boolean>(hasHwType);
  const [lparSubsystemLabels, setLparSubsystemLabels] = useState<Record<string, string>>({});

  const subsPromises = useRef<{ promises: Record<string, SubsPromise>; controller: AbortController; }>({
    promises: {},
    controller: new AbortController(),
  });

  useEffect(() => {
    if (!hasHwType) return;
    const controller = new AbortController();
    const subsCache = { promises: {} as Record<string, SubsPromise>, controller: new AbortController() };
    subsPromises.current = subsCache;
    axios.get<HwTypesResponseDTO>(
      `${API_URL.ARCHITECTURE}/hw_types?type=customGroup&active=true`,
      { signal: controller.signal, params: { class: cls } },
    ).then(
      res => setHwTypes(res.data.data),
      (reason: AxiosError) => {
        if (controller.signal.aborted) return;
        Log.error(`Failed to load hw_types for class ${cls}`, reason);
      },
    ).finally(() => { if (!controller.signal.aborted) setHwTypesLoading(false); });

    return () => {
      controller.abort();
      subsCache.controller.abort();
    };
  }, [cls, hasHwType]);

  const getSubsPromise = useCallback((hwType: string): SubsPromise | undefined => {
    if (!hwType) return undefined;
    const cache = subsPromises.current;
    const existing = cache.promises[hwType];
    if (existing !== undefined) return existing;
    const created = axios.get<SubsystemsResponseDTO>(
      `${API_URL.ARCHITECTURE}/hw_types/${hwType}/subsystems?type=custom_group&active=true&skip_acl=true`,
      { signal: cache.controller.signal },
    );
    created.then(undefined, () => {
      if (cache.promises[hwType] === created) delete cache.promises[hwType];
    });
    cache.promises[hwType] = created;
    return created;
  }, []);

  const handleSubsystemsLoaded = useCallback((subs: Subsystem[]) => {
    setLparSubsystemLabels(prev => {
      const patch: Record<string, string> = {};
      for (const s of subs) if (prev[s.subsystem] !== s.label) patch[s.subsystem] = s.label;
      return Object.keys(patch).length ? { ...prev, ...patch } : prev;
    });
  }, []);

  const handleSave: FormProviderProps['onFormFinish'] = (formName, { forms }) => {
    if (readonly) return;
    const form = forms[formName] as FormInstance<GraphBuilderFormValues>;
    if (!form) return;

    const values = form.getFieldsValue(true) as GraphBuilderFormValues & FormGraph;
    const graphId = values.dashboard_custom_graph_id;
    const rowKey = formName;

    const save = (vals: GraphBuilderFormValues & FormGraph) => {
      const dto = formValuesToDTO(vals);
      const req = graphId ? updateCustomGraph(graphId, dto) : createCustomGraph(dto);
      req.then(
        ({ data: { data } }) => {
          Log.info(`Custom graph ${vals.label} saved.`);
          resetFormTouched(form);
          (form as FormInstance<FormGraph>).setFieldsValue({ dashboard_custom_graph_id: data.dashboard_custom_graph_id, __hydrated: true });
          // Patch row inline so new rows pick up the id (and FormRow remounts via key suffix).
          setGraphs(prev => prev.map(g => g.rowKey === rowKey ? {
            ...g,
            dashboard_custom_graph_id: data.dashboard_custom_graph_id,
            label: data.label,
            class: data.class,
            hw_type: data.hw_type,
            subsystem: data.subsystem,
            dashboard_group_id: data.dashboard_group_id,
          } : g));
          onChanged();
        },
        (reason: AxiosError<BasicResponseDTO>) =>
          Log.error(reason.response?.data?.message ?? `Failed to save custom graph ${vals.label}!`, reason)
      );
    };

    // A collapsed row that was never expanded holds the empty rule/metrics defaults
    // (and its validator is unmounted) — a direct PUT would wipe the graph's items
    // and metrics server-side. Merge the saved detail in first.
    if (graphId && !values.__hydrated) {
      getCustomGraph(graphId).then(
        ({ data: { data } }) => {
          const detail = customGraphToFormValues(data);
          // A header edit that invalidates the detail (other subsystem/hw_type) makes
          // the saved rule/metrics meaningless — expand instead so the user reconfigures.
          // `?? ''` folds null/undefined: the preview row and the detail GET may encode
          // an absent hw_type differently.
          if ((detail.subsystem ?? '') !== (values.subsystem ?? '') || (detail.hw_type ?? '') !== (values.hw_type ?? '')) {
            setActiveRows([rowKey]);
            Log.warn('Select items and metrics for the changed subsystem before saving.');
            return;
          }
          const patch = { rule: detail.rule, metrics: detail.metrics, per_item: detail.per_item, interval: detail.interval, legend: detail.legend, __hydrated: true };
          form.setFieldsValue(patch);
          save({ ...values, ...patch });
        },
        (reason: AxiosError<BasicResponseDTO>) =>
          Log.error(reason.response?.data?.message ?? `Failed to load custom graph ${values.label} before save!`, reason)
      );
      return;
    }

    save(values);
  };

  const handleDelete = useCallback((record: IndexedGraph) => () => {
    setActiveRows(prev => prev[0] === record.rowKey ? [] : prev);

    if (!record.dashboard_custom_graph_id) {
      setGraphs(prev => prev.filter(g => g.rowKey !== record.rowKey));
      return;
    }

    setIsLoadingDelete(true);
    deleteCustomGraph(record.dashboard_custom_graph_id).then(
      () => {
        Log.info(`Custom graph ${record.label} deleted.`);
        setGraphs(prev => prev.filter(g => g.rowKey !== record.rowKey));
        onChanged();
      },
      (reason: AxiosError<BasicResponseDTO>) =>
        Log.error(reason.response?.data?.message ?? `Failed to delete ${record.label}!`, reason)
    ).finally(() => setIsLoadingDelete(false));
  }, [onChanged]);

  const handleAdd = () => {
    const rowKey = `new-${++newRowSeq.current}`;
    setGraphs(prev => [{ class: cls, rowKey } as IndexedGraph, ...prev]);
    setActiveRows([rowKey]);
  };

  const handleClone = useCallback((record: IndexedGraph) => (live: FormGraph) => {
    const seedRow = (vals: GraphBuilderFormValues) => {
      const rowKey = `new-${++newRowSeq.current}`;
      const seed: Partial<GraphBuilderFormValues> = {
        label: `Copy of ${vals.label ?? ''}`.trim(),
        dashboard_group_id: vals.dashboard_group_id,
        class: vals.class,
        hw_type: vals.hw_type,
        subsystem: vals.subsystem,
        rule: vals.rule,
        metrics: vals.metrics,
        per_item: vals.per_item,
        interval: vals.interval,
        legend: vals.legend,
      };
      setGraphs(prev => [{
        class: vals.class ?? cls,
        hw_type: vals.hw_type,
        subsystem: vals.subsystem,
        dashboard_group_id: vals.dashboard_group_id,
        dashboard_group_label: record.dashboard_group_label,
        label: seed.label,
        rowKey,
        __seed: seed,
      } as IndexedGraph, ...prev]);
      setActiveRows([rowKey]);
    };

    if (record.dashboard_custom_graph_id && !live.__hydrated) {
      getCustomGraph(record.dashboard_custom_graph_id).then(
        ({ data: { data } }) => seedRow(customGraphToFormValues(data)),
        (reason: AxiosError<BasicResponseDTO>) =>
          Log.error(reason.response?.data?.message ?? `Failed to clone ${record.label}!`, reason),
      );
    } else {
      seedRow(live as GraphBuilderFormValues);
    }
  }, [cls]);

  const subsystemTextFor = useCallback((s: string | undefined) => {
    if (!s) return '';
    // A legacy LAN row keeps a class-wide subsystem, so the class list is the fallback.
    return lparSubsystemLabels[s] ?? (subTypes[cls] ?? []).find(e => e.subsystem === s)?.label ?? s;
  }, [lparSubsystemLabels, cls]);

  const hwTypeTextFor = useCallback((ht: string | undefined) => {
    if (!ht) return '';
    return hwTypes?.find(h => h.hw_type === ht)?.label ?? ht;
  }, [hwTypes]);

  const subsystemFilterOpts = useMemo(
    () => uniqueFilterOpts(graphs, g => g.subsystem, subsystemTextFor),
    [graphs, subsystemTextFor]);

  const hwTypeFilterOpts = useMemo(
    () => uniqueFilterOpts(graphs, g => g.hw_type, hwTypeTextFor),
    [graphs, hwTypeTextFor]);

  const groupFilterOpts = useMemo(
    () => uniqueFilterOpts(graphs, g => g.dashboard_group_label, l => l),
    [graphs]);

  const columns: ColProps<IndexedGraph & XmTableEntry>[] = useMemo(() => {
    const subsystemColumn: ColProps<IndexedGraph & XmTableEntry> = {
      title: 'Subsystem',
      dataIndex: 'subsystem',
      minWidth: '12em',
      className: 'xm-col',
      plainRender: true,
      sorter: (a, b) => GLOB.naturalSort(subsystemTextFor(a.subsystem), subsystemTextFor(b.subsystem)),
      filters: subsystemFilterOpts,
      onFilter: (value, record) => record.subsystem === value,
      render: () => hasHwType
        ? <SubsystemLparCell cls={cls} getSubsPromise={getSubsPromise} onSubsystemsLoaded={handleSubsystemsLoaded} />
        : <SubsystemCell cls={cls} />,
    };

    const typeColumn: ColProps<IndexedGraph & XmTableEntry> = {
      title: 'Type',
      dataIndex: 'hw_type',
      minWidth: '12em',
      className: 'xm-col',
      plainRender: true,
      sorter: (a, b) => GLOB.naturalSort(hwTypeTextFor(a.hw_type), hwTypeTextFor(b.hw_type)),
      filters: hwTypeFilterOpts,
      onFilter: (value, record) => record.hw_type === value,
      render: () => <HwTypeCell cls={cls} hwTypes={hwTypes} loading={hwTypesLoading} />,
    };

    return [
      {
        title: 'Name',
        dataIndex: 'label',
        minWidth: '14em',
        className: 'xm-col',
        plainRender: true,
        filter: { field: ['label'] },
        sorter: (a, b) => GLOB.naturalSort(a.label, b.label),
        render: () => <NameCell />,
      },
      {
        title: 'Dashboard Group',
        dataIndex: 'dashboard_group_label',
        minWidth: '16em',
        maxWidth: '290px',
        className: 'xm-col',
        plainRender: true,
        sorter: (a, b) => GLOB.naturalSort(a.dashboard_group_label ?? '', b.dashboard_group_label ?? ''),
        filters: groupFilterOpts,
        onFilter: (value, record) => record.dashboard_group_label === value,
        render: (_, record) => <DashboardGroupCell treeData={dashGroupTree} ancestorsByGroupId={ancestorsByGroupId} treeComplete={treeComplete} treeMenu={treeMenu} fallbackLabel={record.dashboard_group_label} />,
      },
      ...(hasHwType ? [typeColumn] : []),
      subsystemColumn,
      {
        key: 'actions',
        plainRender: true,
        width: '8em',
        render: (_, record) => <ActionsCell onClick={handleDelete(record)} onClone={handleClone(record)} />,
      },
    ];
  }, [
    hasHwType, cls, hwTypes, hwTypesLoading, dashGroupTree, ancestorsByGroupId, treeComplete, treeMenu,
    getSubsPromise, handleSubsystemsLoaded, subsystemTextFor, hwTypeTextFor,
    subsystemFilterOpts, hwTypeFilterOpts, groupFilterOpts, handleDelete, handleClone,
  ]);

  const handleValidationFailed = (rowKey: string) => setActiveRows([rowKey]);

  return (
    <div className="xm-graph-builder-table-wrap">
      <div className="xm-graph-builder-btn-help">
        <Button className="xm-graph-builder-add-button" disabled={readonly} onClick={handleAdd}>
          Add custom graph
        </Button>
        <XmHelp href="https://xormon.com/dashboard.php#dashboard-builder" />
      </div>
      <ValidationFailedContext.Provider value={handleValidationFailed}>
        <DirtyChangeContext.Provider value={handleDirtyChange}>
          <Form.Provider onFormFinish={handleSave}>
            <tscope.XmTable
              loading={isLoadingDelete}
              className="xm-graph-builder-table"
              columns={columns}
              dataSource={graphs}
              rowKey={(g: IndexedGraph) => g.rowKey}
              fillHeight
              onRow={() => ({ 'aria-disabled': true })}
              expandable={{
                expandedRowRender: g => <GraphBuilderRowDetail cls={g.class ?? cls} seed={g.__seed} />,
                expandedRowKeys: activeRows,
                onExpand: (isOpen, g) => setActiveRows(isOpen ? [g.rowKey] : []),
              }}
              components={{ body: { wrapper: BodyWrapper } }}
            />
          </Form.Provider>
        </DirtyChangeContext.Provider>
      </ValidationFailedContext.Provider>
    </div>
  );
}

type Children = ReactElement<BodyRowProps<IndexedGraph>> & Attributes;

function BodyWrapper(props: Readonly<PropsWithChildren>) {
  const result = { ...props };
  if (props.children && Array.isArray(props.children) && props.children.length > 1 && Array.isArray(props.children[1])) {
    result.children = [...props.children];
    result.children[1] = (props.children[1] as Children[]).map(c => (
      <FormRow key={c.key} formData={c.props.record}>
        {c}
      </FormRow>
    ));
  }
  return <tbody {...result} />;
}

function FormRow({ children, formData }: PropsWithChildren<{ formData: IndexedGraph; }>) {
  // react compiler cannot track form.isFieldsTouched()
  'use no memo';
  const [form] = Form.useForm<FormGraph>();
  const [isFormTouched, setIsFormTouched] = useState(form.isFieldsTouched());
  const onValidationFailed = useContext(ValidationFailedContext);
  const onDirtyChange = useContext(DirtyChangeContext);

  if (!form.isFieldsTouched() && isFormTouched) setIsFormTouched(false);

  useEffect(() => { onDirtyChange?.(formData.rowKey, isFormTouched); }, [isFormTouched, formData.rowKey, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(formData.rowKey, false), [formData.rowKey, onDirtyChange]);

  return (
    <Form
      form={form}
      name={formData.rowKey}
      onValuesChange={() => setIsFormTouched(true)}
      onFinishFailed={() => onValidationFailed?.(formData.rowKey)}
      component={false}
      initialValues={formData.__seed
        ? { ...emptyFormValues, ...formData.__seed, __hydrated: true }
        : {
          ...emptyFormValues,
          label: formData.label,
          dashboard_group_id: formData.dashboard_group_id,
          class: formData.class,
          hw_type: formData.hw_type,
          subsystem: formData.subsystem,
          dashboard_custom_graph_id: formData.dashboard_custom_graph_id,
        }}
    >
      {children}
    </Form>
  );
}
