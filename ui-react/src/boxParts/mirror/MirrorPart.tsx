import { ColumnHeightOutlined } from "@ant-design/icons";
import { MIRROR_COLORS, RelDirectionEnum, SeverityValues } from "@const/healthStatusMirror.constants";
import { HealthStatusMirrorDTO, HealthStatusMirrorsDTOResponse } from "@dto/healthStatusMirror.dto";
import { FilterValue } from "antd/es/table/interface";
import { groupBy, map, pick, uniq } from "lodash-es";
import { useEffect, useMemo, useRef, useState } from "react";
import { ImArrowLeft, ImArrowRight } from "react-icons/im";
import { XmLink } from "src/component/link/XmLink";
import { ColProps, XmTableEntry } from "src/component/table/tableTypes";
import { XmTableScope } from "src/component/table/XmTable";
import { useAbortController } from "src/hook/useAbortController";
import { getApi } from "src/util/apiCalls";
import { DomUtil } from "src/util/DomUtil";
import { GLOB } from "src/util/Glob";
import "./MirrorPart.less";

const mirrorApiURL = "/api/health_status_mirror/v1/mirrors";
const CONSISTENCY_GROUP_LABEL = 'consistency_group_label';
/** Space (px) kept free below the table body inside the scrollable page container. */
const SCROLL_HEIGHT_RESERVE = 100;

type MirrorField = keyof HealthStatusMirrorDTO;
type MirrorRow = HealthStatusMirrorDTO & XmTableEntry;
type SortOrder = "ascend" | "descend";

interface SortInfo {
  type?: string;
  order?: SortOrder;
}

interface Filter {
  key: string;
  value: FilterValue;
}

interface FilterInfo {
  filterColumns: Filter[];
}

interface HealthStatusMirrorProps {
  box?: {
    mirrors?: HealthStatusMirrorDTO[];
  };
}

const rowKey = (m: HealthStatusMirrorDTO) => m.consistency_group_label + m.source_vol_id + m.target_vol_id;

// Ordering is done manually on the flat data — antd sorters are stable no-ops
const noopSorter = () => 0;

/** Natural order on one field; rows without a value come first. */
const compareField = (field: string) => (a: HealthStatusMirrorDTO, b: HealthStatusMirrorDTO) => {
  const av = a[field];
  const bv = b[field];
  if (av == null || bv == null) return (av == null ? 0 : 1) - (bv == null ? 0 : 1);
  return GLOB.naturalSort(av, bv);
};

const groupLabels = (data: HealthStatusMirrorDTO[]) => uniq(data.map(m => m.consistency_group_label));

function groupData(data: HealthStatusMirrorDTO[], fields: MirrorField[]) {
  const groups = groupBy(data, d => JSON.stringify(pick(d, fields)));

  return map(groups, (children, key) => {
    const parent = JSON.parse(key);
    return { ...parent, key: parent.consistency_group_label, children: children.map(c => ({ ...c, key: rowKey(c) })) };
  });
}

const TypeStateCell = ({ record }: { record: HealthStatusMirrorDTO; }) => {
  if (!record.type_state) return null;
  const Arrow = record.direction === RelDirectionEnum.LEFT ? ImArrowLeft : ImArrowRight;
  return (
    <span className="xm-mirror-state">
      <Arrow className="xm-hs" style={{ color: MIRROR_COLORS[record.severity] }} />
      {record.type_state}
    </span>
  );
};

const MirrorPart = ({ box: { mirrors } = {} }: HealthStatusMirrorProps) => {

  const [mirrorData, setMirrorData] = useState<HealthStatusMirrorDTO[]>([]);
  const [oldMirrorData, setOldMirrorData] = useState<HealthStatusMirrorDTO[]>([]);
  const { signal } = useAbortController();
  const [tscope] = useState(() => new XmTableScope<HealthStatusMirrorDTO>());
  const [consistencyGroupSorted, setConsistencyGroupSorted] = useState(true);
  const [sortInfo, setSortInfo] = useState<SortInfo>({});
  const [filtersInfo, setFiltersInfo] = useState<FilterInfo>({ filterColumns: [] });
  const [expandedRowKeys, setExpandedRowKeys] = useState<string[]>([]);

  const mirrorDataRef = useRef<HealthStatusMirrorDTO[]>([]);
  useEffect(() => { mirrorDataRef.current = mirrorData; }, [mirrorData]);

  const expandAllGroups = (data: HealthStatusMirrorDTO[]) => setExpandedRowKeys(groupLabels(data));

  const consistencyGroupTitle = (
    <span>
      <ColumnHeightOutlined title="Expand/collapse all" style={{ marginRight: 8, cursor: "pointer" }}
        onClick={e => {
          e.stopPropagation();
          setExpandedRowKeys(prev => prev.length ? [] : groupLabels(mirrorDataRef.current));
        }} />
      Consistency Group
    </span>
  );

  const sortOrderOf = (key: string) => sortInfo.type === key ? sortInfo.order : undefined;

  const linkColumn = (title: string, dataIndex: MirrorField, urlField: MirrorField): ColProps<MirrorRow> => ({
    title,
    dataIndex,
    key: dataIndex,
    minWidth: 120,
    filter: { field: [dataIndex], type: "string" },
    sorter: noopSorter,
    sortOrder: sortOrderOf(dataIndex),
    render: (val, record) => record[urlField]
      ? <XmLink to={GLOB.menuService.getRouteLink(record[urlField] as string)}>{val}</XmLink>
      : <span>{val}</span>
  });

  const columns: ColProps<MirrorRow>[] = [
    {
      title: consistencyGroupTitle,
      dataIndex: CONSISTENCY_GROUP_LABEL,
      key: CONSISTENCY_GROUP_LABEL,
      filter: { field: [CONSISTENCY_GROUP_LABEL], type: "string" },
      minWidth: 150,
      sorter: noopSorter,
      sortOrder: sortOrderOf(CONSISTENCY_GROUP_LABEL)
    },
    linkColumn('Source Storage', 'system_name', 's_device_url'),
    linkColumn('Source Volume', 'source_item_label', 's_item_url'),
    {
      title: 'Type / State',
      dataIndex: 'type_state',
      key: 'type_state',
      minWidth: 200,
      filter: { field: ["type_state"], type: "string" },
      sorter: (a, b) => SeverityValues[a.severity] - SeverityValues[b.severity],
      render: (_val, record) => <TypeStateCell record={record} />,
      sortOrder: sortOrderOf('type_state')
    },
    linkColumn('Target Storage', 'remote_system_name', 't_device_url'),
    linkColumn('Target Volume', 'target_item_label', 't_item_url'),
    {
      title: 'Progress',
      dataIndex: 'progress',
      key: 'progress',
      minWidth: 80,
      filter: { field: ["progress"], type: "string" },
      render: val => val
        ? <meter value={val} min="0" max="100" optimum={0} low={80} high={95} style={{ width: '100%' }} title={val + '% progress'}>{val}</meter>
        : "",
      sorter: noopSorter,
      sortOrder: sortOrderOf('progress')
    },
    {
      title: 'Freeze Time',
      dataIndex: 'freeze_time',
      key: 'freeze_time',
      minWidth: 150,
      sorter: noopSorter,
      sortOrder: sortOrderOf('freeze_time')
    },
  ];

  // we do manual filtering on flat data, don't hide group parent and children
  columns.forEach(c => { if (c.filter) c.onFilter = () => true; });

  const toggleGroup = (record: HealthStatusMirrorDTO) => {
    const key = record.consistency_group_label;
    setExpandedRowKeys(prev => prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]);
  };

  const handleChange = (pagination, filters: Record<string, FilterValue | null>, sorter) => {
    setConsistencyGroupSorted(!(sorter.column && sorter.columnKey !== CONSISTENCY_GROUP_LABEL));

    const filterCols: Filter[] = Object.entries(filters)
      .filter(([, value]) => value)
      .map(([key, value]) => ({ key, value }));
    // Detect added, removed and changed filters
    const filterChanges = filterCols.length !== filtersInfo.filterColumns.length
      || filterCols.some(f => {
        const current = filtersInfo.filterColumns.find(c => c.key === f.key);
        return !current || "" + current.value !== "" + f.value;
      });
    if (filterChanges) setFiltersInfo({ filterColumns: filterCols });
    setSortInfo({ type: sorter.columnKey, order: sorter.order });
  };

  const sortData = (data: HealthStatusMirrorDTO[]) => {
    if (!sortInfo.order) return data;
    const sorted = [...data].sort(compareField(sortInfo.type));
    return sortInfo.order === "descend" ? sorted.reverse() : sorted;
  };

  const applyFilters = (data: HealthStatusMirrorDTO[]) => {
    if (!filtersInfo.filterColumns.length) return [...data];

    return data.filter(mirror => filtersInfo.filterColumns.every(({ key, value }) =>
      ("" + mirror[key]).toLowerCase().includes(("" + value).toLowerCase())));
  };

  const fetchData = async () => {
    const { data } = await getApi<HealthStatusMirrorsDTOResponse>(mirrorApiURL, signal);
    setMirrorData([...(data?.data ?? [])].sort(compareField(CONSISTENCY_GROUP_LABEL)));
  };

  useEffect(() => {
    if (!oldMirrorData.length) return;

    const newData = sortData(applyFilters(oldMirrorData));
    setMirrorData(newData);
    if (sortInfo.type !== CONSISTENCY_GROUP_LABEL) expandAllGroups(newData);
  }, [sortInfo]);

  useEffect(() => {
    if (!oldMirrorData.length) return;

    const newData = sortData(applyFilters(oldMirrorData));
    setMirrorData(newData);
    if (filtersInfo.filterColumns.some(f => f.key !== CONSISTENCY_GROUP_LABEL)) expandAllGroups(newData);
  }, [filtersInfo]);

  useEffect(() => {
    if (mirrorData.length && !oldMirrorData.length) setOldMirrorData([...mirrorData]);
  }, [mirrorData]);

  useEffect(() => {
    if (mirrors) setMirrorData([...mirrors].sort(compareField(CONSISTENCY_GROUP_LABEL)));
    else void fetchData();
  }, []);

  const dataSource = useMemo(() => consistencyGroupSorted
    ? groupData(mirrorData, [CONSISTENCY_GROUP_LABEL])
    : mirrorData.map(m => ({ ...m, key: rowKey(m) })),
    [mirrorData, consistencyGroupSorted]);

  const divRef = useRef<HTMLDivElement>(null);

  return (<div ref={divRef}>
    {(mirrorData.length || oldMirrorData.length) ?
      <tscope.XmTable
        forceVirtual
        onChange={handleChange}
        expandable={{
          expandedRowKeys,
          onExpand: (_expanded, record) => toggleGroup(record)
        }}
        style={{ minWidth: "200px" }}
        className='xm-mirror'
        dataSource={dataSource}
        columns={columns}
        scroll={{ y: DomUtil.closestScrollable(divRef.current)?.clientHeight - SCROLL_HEIGHT_RESERVE }}
      />
      :
      <div>No mirroring relationships found.<br /><a href="https://xormon.com/copyservices-monitoring.php" target="_blank" rel="noopener noreferrer">Supported Technology</a></div>
    }</div>
  );
};

export default MirrorPart;
