import { DeleteOutlined, InfoCircleOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import { Class, ClassesResponseDTO, Item, ItemGroupPreview, ItemsResponseDTO, Labels } from '@dto/architecture.dto';
import { Card, Popconfirm, Spin, Tag, Typography } from 'antd';
import axios from 'axios';
import { FC, Fragment, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { XmButton } from 'src/component/button/XmButton';
import { regexApi } from 'src/component/selectItems/comp/preview/Preview';
import { ColProps, XmTableEntry } from 'src/component/table/tableTypes';
import { XmTableScope } from 'src/component/table/XmTable';
import { API_URL } from 'src/data/Api';
import { useLatestRequest } from 'src/hook/useLatestRequest';
import { usePrompt } from 'src/hook/usePrompt';
import { Log } from 'src/service/log.service';
import { getApi } from 'src/util/apiCalls';
import { getErrorMessage } from 'src/util/axiosError';
import { GLOB } from 'src/util/Glob';
import { getDataItemsByIdTagsApi, getItemLabelsApi, getRulesByTagIdApi, getRulesByTagValueIdApi } from '../api/TagsApi';
import { TagContext } from '../context/tagContext';
import {
  collectRuleItemIds, getRuleView, hideEmptyColumns, isStaticItem, newItemStyle, RuleView, toRulePreview, toRuleSummaryInput, truncateForConfirm,
  UNSAVED_TAG_MESSAGE,
} from '../helpers/functions';
import { COL_MIN_WIDTH, ITEM_COL_MIN_WIDTH } from '../helpers/tagItemColumns';
import { RuleSummaryInput, TagValueRule } from '../interfaces/interface';
import TagEditForm from './TagEditForm';
import TagEditTable from './TagEditTable';
import TagItemsTable from './TagItemsTable/TagItemsTable';
import TitleCount from './TitleCount';

const { Text } = Typography;

type RuleRow = XmTableEntry & RuleView & {
  key: string;
  regexText: string;
  parentsText: string;
  excludeText: string;
  pending: boolean;
  preview: ItemGroupPreview;
};

type RuleListField = 'regex' | 'parents' | 'exclude';

type RuleTextField = 'classLabel' | 'hwTypeLabel' | 'subsystemLabel' | `${RuleListField}Text`;

const DANGER_ICON_STYLE = { color: 'var(--xm-color-error)' } as const;

const DISABLED_ICON_STYLE = { color: 'var(--xm-border-color)', cursor: 'not-allowed' } as const;

interface BulkDeleteButtonProps {
  count: number;
  noun: 'rules' | 'items';
  onConfirm: () => void;
}

const BulkDeleteButton: FC<BulkDeleteButtonProps> = ({ count, noun, onConfirm }) => (
  <Popconfirm title={`Delete ${count} selected ${noun}?`} icon={<QuestionCircleOutlined style={DANGER_ICON_STYLE} />} onConfirm={onConfirm}>
    <XmButton size='small' danger icon={<DeleteOutlined />}>Delete selected ({count})</XmButton>
  </Popconfirm>
);

// Keeps tag rows as tall as the plain-text rows of the items table.
const COMPACT_TAG_STYLE = {
  lineHeight: '16px', marginInlineEnd: 4, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', verticalAlign: 'top',
} as const;

// 18px line + 1px padding centres the 18px tag in the 20px row; `middle` lands off by the baseline.
const LIST_CELL_STYLE = {
  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', lineHeight: '18px', paddingBlock: 1,
} as const;

const JOIN_STYLE = { marginInlineEnd: 4, lineHeight: 'inherit' } as const;

const textColumn = (title: string, field: RuleTextField, minWidth: number): ColProps<RuleRow> => ({
  title,
  dataIndex: field,
  className: 'xm-col',
  minWidth,
  sorter: (a, b) => GLOB.naturalSort(a[field], b[field]),
  filter: { field: [field] },
});

// Caps follow the viewport: a nowrap cell cannot shrink below its content, so they must fit the page.
const LIST_MAX_WIDTH: Record<RuleListField, string> = {
  regex: 'min(360px, 14vw)',
  exclude: 'min(320px, 10vw)',
  parents: 'min(640px, 24vw)',
};

// Without a px width the list columns size to their capped content and share the extra card width.
const listColumn = (title: string, listField: RuleListField, minWidth: number): ColProps<RuleRow> => ({
  ...textColumn(title, `${listField}Text`, minWidth),
  width: 'auto',
  render: (_, row) => (
    <div style={{ ...LIST_CELL_STYLE, maxWidth: LIST_MAX_WIDTH[listField] }}>
      {row[listField].map((value, index) => (
        <Fragment key={`${index}-${value}`}>
          {listField === 'parents' && index > 0 && <Text type='secondary' style={JOIN_STYLE}>{row.parentsJoin}</Text>}
          <Tag variant='outlined' styles={{ root: COMPACT_TAG_STYLE }}>{value}</Tag>
        </Fragment>
      ))}
    </div>
  ),
});

// Out-of-flow header actions, so a bulk-delete button never resizes the max-content cards.
const CARD_OVERLAY_EXTRA = {
  header: { position: 'relative' },
  extra: { position: 'absolute', insetInlineEnd: 12, top: '50%', transform: 'translateY(-50%)' },
} as const;

const CLASSES_URL = `${API_URL.ARCHITECTURE}/classes?active=true&skip_acl=true`;

interface RulesWithLabels {
  rules: TagValueRule[];
  ruleItemLabels: Labels;
}

interface TagData extends RulesWithLabels {
  items: Item[];
  classes: Class[];
}

// on a failed labels request the rule cells show raw item ids
const withItemLabels = async (rules: TagValueRule[], signal: AbortSignal): Promise<RulesWithLabels> => {
  const itemIds = collectRuleItemIds(rules);
  if (!itemIds.length) return { rules, ruleItemLabels: {} };
  const ruleItemLabels = await getItemLabelsApi(itemIds, { signal }).then((response) => response.data.data).catch((): Labels => ({}));
  return { rules, ruleItemLabels };
};

interface DynamicRulesCardProps {
  classes: Class[];
  ruleItemLabels: Labels;
  loading: boolean;
}

const DynamicRulesCard: FC<DynamicRulesCardProps> = ({ classes, ruleItemLabels, loading }) => {
  const { dynamicRules, pendingRules, setPendingRules, removedRuleIds, setRemovedRuleIds, setWasEditTag, isUserAdminGroup, subsystems } =
    useContext(TagContext);
  const [tscope] = useState(() => new XmTableScope<RuleRow>());
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewTitle, setPreviewTitle] = useState('');
  const [previewItems, setPreviewItems] = useState<Item[]>([]);
  const [requestPreview, isLoadingPreview] = useLatestRequest<Item[]>();

  const itemLabels = pendingRules.reduce<Labels>((acc, rule) => ({ ...acc, ...rule.itemLabels }), ruleItemLabels);
  const lookups = { classes, hwTypes: GLOB.menuService.hwTypes, subsystems, itemLabels };
  const toRow = (key: string, rule: RuleSummaryInput, pending: boolean): RuleRow => {
    const view = getRuleView(rule, lookups);
    return {
      key,
      ...view,
      regexText: view.regex.join(', '),
      parentsText: view.parents.join(` ${view.parentsJoin} `),
      excludeText: view.exclude.join(', '),
      pending,
      preview: toRulePreview(rule),
    };
  };
  const rows: RuleRow[] = [
    ...dynamicRules
      .filter((rule) => !removedRuleIds.includes(rule.tag_value_rule_id))
      .map((rule) => toRow(rule.tag_value_rule_id, rule, false)),
    ...pendingRules.map((rule) => toRow(rule.key, toRuleSummaryInput(rule), true)),
  ];
  if (!rows.length) return null;

  const selected = rows.filter((row) => selectedKeys.includes(row.key));
  const unsavedCount = pendingRules.length + removedRuleIds.length;

  const removeRows = (toRemove: RuleRow[]) => {
    const pendingKeys = toRemove.filter((row) => row.pending).map((row) => row.key);
    const savedKeys = toRemove.filter((row) => !row.pending).map((row) => row.key);
    if (pendingKeys.length) setPendingRules((prev) => prev.filter((rule) => !pendingKeys.includes(rule.key)));
    if (savedKeys.length) setRemovedRuleIds((prev) => [...prev, ...savedKeys]);
    setSelectedKeys([]);
    setWasEditTag(true);
  };

  const openPreview = (row: RuleRow) => {
    setPreviewTitle(`RegEx: ${row.regexText}`);
    setPreviewItems([]);
    setIsPreviewOpen(true);
    void requestPreview((signal) => regexApi(row.preview, { signal }).then((response) => response.data.data))
      .then((items) => items && setPreviewItems(items));
  };

  // column order mirrors the static items table: RegEx ~ Item, Parents ~ Parent Device
  const columns: ColProps<RuleRow>[] = [
    ...hideEmptyColumns<ColProps<RuleRow>>([
      { ...listColumn('RegEx', 'regex', ITEM_COL_MIN_WIDTH), defaultSortOrder: 'ascend' },
      listColumn('Exclude', 'exclude', COL_MIN_WIDTH),
      listColumn('Parents', 'parents', COL_MIN_WIDTH),
      textColumn('Class', 'classLabel', COL_MIN_WIDTH),
      textColumn('HW Type', 'hwTypeLabel', COL_MIN_WIDTH),
      textColumn('Subsystem', 'subsystemLabel', COL_MIN_WIDTH),
    ], rows),
    {
      title: 'View',
      dataIndex: 'view',
      maxWidth: 50,
      align: 'center',
      render: (_, row) => (
        <XmButton
          icon={<InfoCircleOutlined />}
          type='link'
          size='small'
          ignoreReadonly
          onClick={() => openPreview(row)}
        />
      ),
    },
    {
      title: 'Delete',
      dataIndex: 'delete',
      maxWidth: 50,
      align: 'center',
      render: (_, row) =>
        isUserAdminGroup && !selected.length ? (
          <Popconfirm
            title={<>Delete<span style={{ fontWeight: 'bold' }}>{truncateForConfirm(row.regexText)}</span>?</>}
            icon={<QuestionCircleOutlined style={DANGER_ICON_STYLE} />}
            onConfirm={() => removeRows([row])}
          >
            <a>
              <DeleteOutlined className='hover-danger xm-exporter-table-icon' />
            </a>
          </Popconfirm>
        ) : (
          <DeleteOutlined className='xm-exporter-table-icon' style={DISABLED_ICON_STYLE} />
        ),
    },
  ];

  return (
    <Card
      size='small'
      styles={CARD_OVERLAY_EXTRA}
      title={
        <>
          Dynamic rules ({rows.length})
          {unsavedCount > 0 && <TitleCount>{unsavedCount} unsaved</TitleCount>}
        </>
      }
      extra={selected.length > 0 && !loading && <BulkDeleteButton count={selected.length} noun='rules' onConfirm={() => removeRows(selected)} />}
    >
      <tscope.XmTable
        columns={columns}
        dataSource={rows}
        rowKey='key'
        rowSelection={{
          selectedRowKeys: selected.map((row) => row.key),
          onChange: (keys: React.Key[]) => setSelectedKeys(keys as string[]),
          getCheckboxProps: () => ({ disabled: !isUserAdminGroup }),
        }}
        pagination={false}
        showSorterTooltip={false}
        style={{ minWidth: '100%' }}
        onRow={(row) => ({ style: row.pending ? newItemStyle() : undefined })}
        loading={loading}
        noScrollY
      />
      <TagItemsTable
        dataItems={previewItems}
        setDataItems={setPreviewItems}
        isLoadingItemsData={isLoadingPreview}
        isModalTable={isPreviewOpen}
        setIsModalTable={setIsPreviewOpen}
        labelTag={previewTitle}
        variant='rule'
      />
    </Card>
  );
};

const TagEditBlock: FC = () => {
  const {
    itemsData, setItemsData, modalStatus, selectedItemKeys, setSelectedItemKeys, setDynamicRules, setRemovedRuleIds,
    wasEditTag, setWasEditTag,
  } = useContext(TagContext);
  const { tagId, name, tagValId } = modalStatus;
  usePrompt({ message: UNSAVED_TAG_MESSAGE }, wasEditTag);

  const [requestTagData, isLoadingTagData] = useLatestRequest<TagData>();
  const [classes, setClasses] = useState<Class[]>([]);
  const [ruleItemLabels, setRuleItemLabels] = useState<Labels>({});
  const [savedStaticIds, setSavedStaticIds] = useState<ReadonlySet<string>>(() => new Set());
  const [isSaving, setIsSaving] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const isRefreshing = isLoadingTagData || isSaving;
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);
  const staticItemIds = itemsData.filter(isStaticItem).map((item) => item.item_id);
  const keptCount = staticItemIds.filter((itemId) => savedStaticIds.has(itemId)).length;
  const unsavedItemsCount = (staticItemIds.length - keptCount) + (savedStaticIds.size - keptCount);

  const deleteSelectedItems = () => {
    setItemsData((prev) => prev.filter((item) => !selectedItemKeys.includes(item.item_id)));
    setSelectedItemKeys([]);
    setWasEditTag(true);
  };

  // onApplied runs in the same batch as the fresh data, so swapped rows never render twice or not at all
  const loadTagData = useCallback(async (onApplied?: () => void): Promise<boolean> => {
    const loadItems = name === 'Tag'
      ? (signal: AbortSignal) => getDataItemsByIdTagsApi(tagId, { signal })
      : name === 'Property'
        ? (signal: AbortSignal) => getApi<ItemsResponseDTO>(`/api/tag/v1/items/tag_value_id?tag_value_id=${tagValId}`, signal)
        : undefined;
    const loadRules = name === 'Tag'
      ? (signal: AbortSignal) => getRulesByTagIdApi(tagId, { signal })
      : name === 'Property'
        ? (signal: AbortSignal) => getRulesByTagValueIdApi(tagValId, { signal })
        : undefined;
    if (!loadItems || !loadRules) return false;
    // one render for all three, so the content (and the spinner centred on it) grows only once
    const data = await requestTagData(async (signal) => {
      const [itemsResponse, rulesData, classesData] = await Promise.all([
        loadItems(signal),
        // a failed rules list must not hide the items: an empty items table would be saved over the real one
        loadRules(signal).then((response) => withItemLabels(response.data.data ?? [], signal)).catch((reason: unknown): RulesWithLabels => {
          if (!axios.isCancel(reason)) Log.error(getErrorMessage(reason), reason as Error);
          return { rules: [], ruleItemLabels: {} };
        }),
        getApi<ClassesResponseDTO>(CLASSES_URL, signal).then((response) => response.data.data).catch((): Class[] => []),
      ]);
      return { items: itemsResponse.data.data, ...rulesData, classes: classesData };
    });
    // a save can outlive the editor; its late reload must not write the closed tag into context
    if (!data || !isMountedRef.current) return false;
    setItemsData(data.items);
    setSavedStaticIds(new Set(data.items.filter(isStaticItem).map((item) => item.item_id)));
    setDynamicRules(data.rules);
    setRuleItemLabels(data.ruleItemLabels);
    setRemovedRuleIds((prev) => prev.filter((ruleId) => data.rules.some((rule) => rule.tag_value_rule_id === ruleId)));
    setClasses(data.classes);
    setHasLoaded(true);
    onApplied?.();
    return true;
  }, [name, tagId, tagValId, requestTagData, setItemsData, setDynamicRules, setRemovedRuleIds]);

  useEffect(() => {
    setSelectedItemKeys([]);
    setHasLoaded(false);
    void loadTagData();
  }, [loadTagData, setSelectedItemKeys]);

  return (
    <Spin
      spinning={isLoadingTagData && !hasLoaded}
      style={{ display: 'flex', flexDirection: 'column', minWidth: 909, maxWidth: 1800 }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', width: 'max-content', maxWidth: '100%', gap: 12, marginTop: 10 }}>
        <TagEditForm isSaving={isSaving} onSavingChange={setIsSaving} onReload={loadTagData} />
        <DynamicRulesCard classes={classes} ruleItemLabels={ruleItemLabels} loading={isRefreshing} />
        {staticItemIds.length > 0 && (
          <Card
            size='small'
            title={
              <>
                Static items ({staticItemIds.length})
                {unsavedItemsCount > 0 && <TitleCount>{unsavedItemsCount} unsaved</TitleCount>}
              </>
            }
            styles={CARD_OVERLAY_EXTRA}
            extra={selectedItemKeys.length > 0 && !isRefreshing && (
              <BulkDeleteButton count={selectedItemKeys.length} noun='items' onConfirm={deleteSelectedItems} />
            )}
          >
            <TagEditTable savedItemIds={savedStaticIds} loading={isRefreshing} />
          </Card>
        )}
      </div>
    </Spin>
  );
};

export default TagEditBlock;
