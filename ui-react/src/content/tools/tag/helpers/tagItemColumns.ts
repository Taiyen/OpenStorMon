import { IHwTypeBase, Item, Subsystem } from '@dto/architecture.dto';
import { ColProps, IGridEntry } from "src/component/grid/gridTypes";
import { GLOB } from 'src/util/Glob';

export type NormalizedItem = Item & {
  _classLabel: string;
  _hwTypeLabel: string;
  _subsystemLabel: string;
};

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
  }));
}

export function getTagItemColumns(): ColProps<IGridEntry & NormalizedItem>[] {
  return [
    {
      title: 'Item',
      dataIndex: 'label',
      className: 'xm-col',
      defaultSortOrder: 'ascend',
      minWidth: 120,
      sorter(a, b) {
        return GLOB.naturalSort(a.label, b.label);
      },
      filter: { field: ['label'] },
    },
    {
      title: 'Parent Device',
      minWidth: 119,
      dataIndex: ['root_parent', 'label'],
      className: 'xm-col',
      sorter(a, b) {
        return GLOB.naturalSort(a.root_parent?.label ?? '', b.root_parent?.label ?? '');
      },
      filter: { field: ['root_parent', 'label'] },
    },
    {
      title: 'Class',
      dataIndex: '_classLabel',
      className: 'xm-col',
      minWidth: 119,
      sorter(a, b) {
        return GLOB.naturalSort(a._classLabel, b._classLabel);
      },
      filter: { field: ['_classLabel'] },
    },
    {
      title: 'HW Type',
      dataIndex: '_hwTypeLabel',
      className: 'xm-col',
      minWidth: 119,
      sorter(a, b) {
        return GLOB.naturalSort(a._hwTypeLabel, b._hwTypeLabel);
      },
      filter: { field: ['_hwTypeLabel'] },
    },
    {
      title: 'Subsystem',
      dataIndex: '_subsystemLabel',
      className: 'xm-col',
      minWidth: 119,
      sorter(a, b) {
        return GLOB.naturalSort(a._subsystemLabel, b._subsystemLabel);
      },
      filter: { field: ['_subsystemLabel'] },
    },
  ];
}
