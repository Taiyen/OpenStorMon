import { IHwTypeBase, Item, Subsystem } from '@dto/architecture.dto';
import { ColProps, XmTableEntry } from "src/component/table/tableTypes";
import { GLOB } from 'src/util/Glob';
import { isStaticItem } from './functions';

export type NormalizedItem = Item & {
  _classLabel: string;
  _hwTypeLabel: string;
  _subsystemLabel: string;
  _sourceLabel: 'Static' | 'Rule';
  readonly?: boolean;
};

export const ITEM_COL_MIN_WIDTH = 120;

export const COL_MIN_WIDTH = 119;

const SOURCE_ORDER: Record<NormalizedItem['_sourceLabel'], number> = { Static: 0, Rule: 1 };

interface TagItemColumnsOptions {
  /** Item and Parent Device share the extra width when the card stretches, as RegEx and Parents do in the rules card */
  fillWidth?: boolean;
  withScope?: boolean;
  withSource?: boolean;
}

export function normalizeItems(
  items: Item[],
  hwTypes: IHwTypeBase[] | undefined,
  subsystems: Subsystem[] | undefined,
): NormalizedItem[] {
  return items.map(item => ({
    ...item,
    _classLabel: item._class?.label ?? item.class ?? '',
    _hwTypeLabel: item._hw_type?.label ?? hwTypes?.find(o => o.hw_type === item.hw_type)?.label ?? item.hw_type ?? '',
    _subsystemLabel: item.hw_type
      ? subsystems?.filter(o => o.hw_type === item.hw_type)?.find(o => o.subsystem === item.subsystem)?.label ?? item.subsystem ?? ''
      : item.subsystem ?? '',
    _sourceLabel: isStaticItem(item) ? 'Static' : 'Rule',
  }));
}

const getScopeColumns = (): ColProps<XmTableEntry & NormalizedItem>[] => [
  {
    title: 'Class',
    dataIndex: '_classLabel',
    className: 'xm-col',
    minWidth: COL_MIN_WIDTH,
    sorter(a, b) {
      return GLOB.naturalSort(a._classLabel, b._classLabel);
    },
    filter: { field: ['_classLabel'] },
  },
  {
    title: 'HW Type',
    dataIndex: '_hwTypeLabel',
    className: 'xm-col',
    minWidth: COL_MIN_WIDTH,
    sorter(a, b) {
      return GLOB.naturalSort(a._hwTypeLabel, b._hwTypeLabel);
    },
    filter: { field: ['_hwTypeLabel'] },
  },
  {
    title: 'Subsystem',
    dataIndex: '_subsystemLabel',
    className: 'xm-col',
    minWidth: COL_MIN_WIDTH,
    sorter(a, b) {
      return GLOB.naturalSort(a._subsystemLabel, b._subsystemLabel);
    },
    filter: { field: ['_subsystemLabel'] },
  },
];

const getSourceColumn = (): ColProps<XmTableEntry & NormalizedItem> => ({
  title: 'Source',
  dataIndex: '_sourceLabel',
  className: 'xm-col',
  minWidth: COL_MIN_WIDTH,
  defaultSortOrder: 'ascend',
  sorter: (a, b) => SOURCE_ORDER[a._sourceLabel] - SOURCE_ORDER[b._sourceLabel] || GLOB.naturalSort(a.label, b.label),
  filter: { field: ['_sourceLabel'] },
});

export function getTagItemColumns(
  { fillWidth = false, withScope = true, withSource = false }: TagItemColumnsOptions = {},
): ColProps<XmTableEntry & NormalizedItem>[] {
  return [
    {
      title: 'Item',
      dataIndex: 'label',
      className: 'xm-col',
      ...(!withSource && { defaultSortOrder: 'ascend' }),
      minWidth: ITEM_COL_MIN_WIDTH,
      ...(fillWidth && { width: 'auto' }),
      sorter(a, b) {
        return GLOB.naturalSort(a.label, b.label);
      },
      filter: { field: ['label'] },
    },
    {
      title: 'Parent Device',
      minWidth: COL_MIN_WIDTH,
      ...(fillWidth && { width: 'auto' }),
      dataIndex: ['root_parent', 'label'],
      className: 'xm-col',
      sorter(a, b) {
        return GLOB.naturalSort(a.root_parent?.label ?? '', b.root_parent?.label ?? '');
      },
      filter: { field: ['root_parent', 'label'] },
    },
    ...(withScope ? getScopeColumns() : []),
    ...(withSource ? [getSourceColumn()] : []),
  ];
}
