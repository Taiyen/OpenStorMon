import { CopyOutlined, DeleteOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import { IHwTypeBase, Subsystem } from '@dto/architecture.dto';
import { ButtonProps, Divider, Form, Input, Popconfirm, TreeSelect } from 'antd';
import { AxiosError } from 'axios';
import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { FaRegFolder } from 'react-icons/fa';
import { RxDashboard, RxGroup } from 'react-icons/rx';
import { XmButton } from 'src/component/button/XmButton';
import { TreeMenuConfig, withContextMenu } from 'src/component/dashboardTree/TreeContextMenu';
import { hierarchySome } from 'src/component/dashboardTree/hierarchyMutations';
import XmSaveButton from 'src/component/saveButton/XmSaveButton';
import { XmHwTypeSelect } from 'src/component/select/XmHwTypeSelect';
import { XmSelect } from 'src/component/select/XmSelect';
import { isLegacyLanSelection } from 'src/data/Class';
import { DomUtil } from 'src/util/DomUtil';
import { defaultRule } from 'src/component/selectItems/XmRule';
import { Log } from 'src/service/log.service';
import { GLOB } from 'src/util/Glob';
import { FormGraph, GROUPS_DIVIDER_KEY, SubsPromise, subTypes, type GbTreeNode as TreeNode } from './graphBuilderTypes';

const LIST_HEIGHT_MAX = 600;
const LIST_HEIGHT_MIN = 100;
const LIST_HEIGHT_RESERVE = 50;

const fitListHeight = () =>
  Math.min(LIST_HEIGHT_MAX, Math.max(LIST_HEIGHT_MIN, window.innerHeight - LIST_HEIGHT_RESERVE));

export function NameCell() {
  const { readonly } = GLOB.userInfo;
  return (
    <Form.Item name="label" rules={[GLOB.TitleCharactersValidatorRule, { required: true, whitespace: true }]}>
      <Input
        disabled={readonly}
        placeholder="Graph name"
        className="xm-borderless xm-graph-builder-name-input"
      />
    </Form.Item>
  );
}

interface GroupCellProps {
  treeData: TreeNode[];
  ancestorsByGroupId: Map<string, string[]>;
  /** False when some folder fetches failed — the tree renders but is not authoritative. */
  treeComplete: boolean;
  treeMenu?: TreeMenuConfig<TreeNode>;
  fallbackLabel?: string;
}

function getNodeIcon(node: TreeNode): ReactNode {
  if (node.selectable && node.isLeaf) return <RxGroup title="Group" />;
  if (String(node.key).startsWith('dash:')) return <RxDashboard title="Dashboard" />;
  return <FaRegFolder title="Folder" />;
}

const nodeText = (n: TreeNode) => typeof n.label === 'string' ? n.label : '';

const resetRuleAndMetrics = () => ({ rule: { ...defaultRule }, metrics: [] });

/** Whether the row is a LAN graph saved before LAN HW types, i.e. class-wide. */
function useLegacyLanRow(cls: string) {
  const form = Form.useFormInstance<FormGraph>();
  const hwType = Form.useWatch('hw_type', form);
  const subsystem = Form.useWatch('subsystem', form);
  return { hwType, legacy: isLegacyLanSelection({ class: cls, hw_type: hwType, subsystem }) };
}

function decorateNodes(nodes: TreeNode[], cfg: TreeMenuConfig<TreeNode> | undefined, readonly: boolean): TreeNode[] {
  return nodes.map(n => {
    if (String(n.key) === GROUPS_DIVIDER_KEY) return n;
    const content = (
      <span className="xm-graph-builder-tree-node" title={nodeText(n) || undefined}>
        {getNodeIcon(n)}
        <span>{n.title}</span>
      </span>
    );
    const title = cfg && !readonly
      ? withContextMenu(n, content, cfg)
      : content;
    return {
      ...n,
      title,
      children: n.children ? decorateNodes(n.children, cfg, readonly) : n.children,
    };
  });
}

function highlightTitles(nodes: TreeNode[], search: string): TreeNode[] {
  const needle = search.toLowerCase();
  return nodes.map(n => {
    const text = nodeText(n);
    const idx = text.toLowerCase().indexOf(needle);
    const title = idx >= 0 ? (
      <>
        {text.slice(0, idx)}
        <span className="xm-graph-builder-tree-match">{text.slice(idx, idx + search.length)}</span>
        {text.slice(idx + search.length)}
      </>
    ) : n.title;
    return n.children
      ? { ...n, title, children: highlightTitles(n.children, search) }
      : { ...n, title };
  });
}

const filterByLabel = (input: string, node?: TreeNode) =>
  (node ? nodeText(node) : '').toLowerCase().includes(input.toLowerCase());

export function DashboardGroupCell({ treeData, ancestorsByGroupId, treeComplete, treeMenu, fallbackLabel }: Readonly<GroupCellProps>) {
  const { readonly } = GLOB.userInfo;
  const form = Form.useFormInstance<FormGraph>();
  const currentValue = Form.useWatch('dashboard_group_id', form);
  const defaultExpandedKeys = currentValue ? ancestorsByGroupId.get(currentValue) ?? [] : [];

  const [searchValue, setSearchValue] = useState('');
  const [open, setOpen] = useState(false);
  const [listHeight, setListHeight] = useState(fitListHeight);
  const dialogOpen = useRef(false);
  const cellMenu = useMemo(() => treeMenu ? {
    ...treeMenu,
    onModalOpen: () => { dialogOpen.current = true; },
    onModalClose: () => { dialogOpen.current = false; },
  } : undefined, [treeMenu]);
  const loadedTree = useMemo<TreeNode[]>(() => {
    if (treeData.length || !currentValue || !fallbackLabel) return treeData;
    return [{ key: currentValue, value: currentValue, title: fallbackLabel, label: fallbackLabel, isLeaf: true, selectable: true }];
  }, [treeData, currentValue, fallbackLabel]);
  const displayedTree = useMemo(() => {
    const base = searchValue ? highlightTitles(loadedTree, searchValue) : loadedTree;
    return decorateNodes(base, cellMenu, readonly);
  }, [loadedTree, searchValue, cellMenu, readonly]);

  // A deleted group (or its parent dashboard/folder) must not linger as a raw id —
  // clear the field so the placeholder + required rule take over (same guard as FolderSelect).
  // Skipped on a partial tree: a transient folder-fetch failure would otherwise wipe
  // the saved selection of every row whose group lives under the failed folder.
  useEffect(() => {
    if (!currentValue || !treeData.length || !treeComplete) return;
    const exists = hierarchySome(treeData,
      n => Boolean(n.selectable && n.isLeaf) && String(n.key) === currentValue,
      n => n.children);
    if (!exists)
      form.setFields([{ name: 'dashboard_group_id', value: undefined, touched: true }]);
  }, [treeData, treeComplete, currentValue, form]);

  return (
    <Form.Item name="dashboard_group_id" rules={[{ required: true, message: 'Select dashboard group' }]}>
      <TreeSelect
        showSearch={{ searchValue, onSearch: setSearchValue, filterTreeNode: filterByLabel }}
        treeNodeLabelProp="label"
        virtual={false}
        listHeight={listHeight}
        open={open}
        onOpenChange={next => {
          if (!next && dialogOpen.current) return;
          if (next) setListHeight(fitListHeight());
          setOpen(next);
        }}
        popupRender={cellMenu && !readonly ? menu => (
          <div>
            {menu}
            <Divider style={{ margin: '12px 0' }} />
            <div style={{ margin: '0 0.5em' }}>Right click to create folder, dashboard or group.</div>
          </div>
        ) : undefined}
        treeDefaultExpandedKeys={defaultExpandedKeys}
        treeData={displayedTree}
        disabled={readonly}
        placeholder="Select dashboard group"
        className="xm-borderless xm-graph-builder-group-select"
        popupMatchSelectWidth={false}
        classNames={{ popup: { root: 'xm-graph-builder-tree-popup' } }}
        styles={{ popup: { root: { width: 'max-content', maxWidth: 290 } } }}
        getPopupContainer={DomUtil.popupToBody}
      />
    </Form.Item>
  );
}


export function SubsystemCell({ cls }: Readonly<{ cls: string; }>) {
  const { readonly } = GLOB.userInfo;
  const form = Form.useFormInstance<FormGraph>();

  const entries = subTypes[cls] ?? [];
  const options = entries.map(s => ({ value: s.subsystem, label: s.label }));

  const handleChange = (value: string) => {
    const entry = entries.find(s => s.subsystem === value);
    form.setFieldsValue({
      class: cls,
      hw_type: entry?.hw_type,
      ...resetRuleAndMetrics(),
    });
  };

  return (
    <Form.Item name="subsystem" rules={[{ required: true, message: 'Select subsystem' }]}>
      <XmSelect
        showSearch
        disabled={readonly}
        className="xm-borderless"
        placeholder="Select subsystem"
        getPopupContainer={DomUtil.popupToBody}
        options={options}
        onChange={handleChange}
      />
    </Form.Item>
  );
}

interface HwTypeCellProps {
  cls: string;
  hwTypes: IHwTypeBase[] | undefined;
  loading: boolean;
}

export function HwTypeCell({ cls, hwTypes, loading }: Readonly<HwTypeCellProps>) {
  const { readonly } = GLOB.userInfo;
  const form = Form.useFormInstance<FormGraph>();
  const { legacy } = useLegacyLanRow(cls);

  const handleChange = () => {
    form.setFieldsValue({
      subsystem: undefined,
      ...resetRuleAndMetrics(),
    });
  };

  const options = (hwTypes ?? []).map(({ label, hw_type }) => ({ value: hw_type, label }));

  return (
    <Form.Item name="hw_type" rules={[{ required: !legacy, message: 'Select type' }]}>
      <XmHwTypeSelect
        showSearch
        disabled={readonly}
        loading={loading}
        className="xm-borderless"
        placeholder="Select type"
        getPopupContainer={DomUtil.popupToBody}
        options={options}
        legacyCls={legacy ? cls : undefined}
        labelRender={o => hwTypes ? o.label : null}
        onChange={handleChange}
      />
    </Form.Item>
  );
}

interface SubsystemLparCellProps {
  cls: string;
  getSubsPromise: (hwType: string) => SubsPromise | undefined;
  onSubsystemsLoaded?: (subs: Subsystem[]) => void;
}

export function SubsystemLparCell({ cls, getSubsPromise, onSubsystemsLoaded }: Readonly<SubsystemLparCellProps>) {
  const { readonly } = GLOB.userInfo;
  const form = Form.useFormInstance<FormGraph>();
  const { hwType, legacy } = useLegacyLanRow(cls);
  const [subsystems, setSubsystems] = useState<Subsystem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);

  useEffect(() => {
    if (!hwType) { setSubsystems([]); return; }
    const promise = getSubsPromise(hwType);
    if (promise === undefined) { setSubsystems([]); return; }
    // The promise is cached per hw_type and not abortable here — a slow response
    // for a previously selected type must not overwrite the current type's list.
    let stale = false;
    setLoading(true);
    promise.then(
      ({ data: { data } }) => {
        if (stale) return;
        setSubsystems(data);
        onSubsystemsLoaded?.(data);
      },
      (reason: AxiosError) => { if (!stale) Log.error(`Failed to load subsystems for hw_type ${hwType}`, reason); },
    ).finally(() => { if (!stale) setLoading(false); });
    return () => { stale = true; };
  }, [hwType, getSubsPromise, onSubsystemsLoaded]);

  const handleChange = () => {
    form.setFieldsValue(resetRuleAndMetrics());
  };

  // A legacy row keeps the class-wide list.
  const entries: readonly Pick<Subsystem, 'subsystem' | 'label'>[] = legacy ? subTypes[cls] ?? [] : subsystems;

  return (
    <Form.Item name="subsystem" rules={[{ required: true, message: 'Select subsystem' }]}>
      <XmSelect
        showSearch
        disabled={readonly || !hwType && !legacy}
        loading={loading}
        className="xm-borderless"
        placeholder="Select subsystem"
        getPopupContainer={DomUtil.popupToBody}
        options={entries.map(({ label, subsystem: value }) => ({ value, label }))}
        labelRender={o => entries.length ? o.label : null}
        onChange={handleChange}
      />
    </Form.Item>
  );
}

export function ActionsCell(props: Readonly<ButtonProps & { onClone?: (live: FormGraph) => void; }>) {
  // react compiler cannot track form.isFieldsTouched()
  'use no memo';
  const { readonly } = GLOB.userInfo;
  const form = Form.useFormInstance<FormGraph>();

  const label = Form.useWatch('label', form);
  // Form.useWatch('subsystem', form);
  // Form.useWatch('dashboard_group_id', form);
  // Form.useWatch('metrics', form);
  // Form.useWatch('hw_type', form);
  // Form.useWatch('dashboard_custom_graph_id', form);
  const graphId = (form.getFieldsValue(true) as FormGraph).dashboard_custom_graph_id;

  return (
    <>
      <XmSaveButton
        type="text"
        htmlType="submit"
        title="Save custom graph"
        className={!readonly && 'hover-info'}
        isTouched={form.isFieldsTouched() || !graphId}
        onClick={form.submit}
      />
      {props.onClone && (
        <XmButton
          type="text"
          className={!readonly && 'hover-info'}
          title="Clone custom graph"
          icon={<CopyOutlined />}
          disabled={readonly}
          onClick={() => props.onClone?.(form.getFieldsValue(true) as FormGraph)}
        />
      )}
      <Popconfirm
        title={`Delete ${label}`}
        icon={<QuestionCircleOutlined />}
        onConfirm={props.onClick}
        disabled={readonly}
      >
        <XmButton type="text" className={!readonly && 'hover-danger'} title="Delete" icon={<DeleteOutlined />} />
      </Popconfirm>
    </>
  );
}
