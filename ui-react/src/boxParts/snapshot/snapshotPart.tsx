import { MIRROR_COLORS, SeverityValues } from "@const/healthStatusMirror.constants";
import { SnapshotDTO, SnapshotResponseDTO } from "@dto/snapshot.dto";
import { groupBy, map, pick } from "lodash-es";
import { ReactNode, useEffect, useState } from "react";
import { ImArrowRight } from "react-icons/im";
import { GridScope } from "src/component/grid/Grid";
import { ColProps, IGridEntry } from "src/component/grid/gridTypes";
import { XmLink } from "src/component/link/XmLink";
import { useAbortController } from "src/hook/useAbortController";
import { getApi } from "src/util/apiCalls";
import { GLOB } from "src/util/Glob";
import { TextUtil } from "src/util/TextUtil";
import "../mirror/MirrorPart.less";

const snapshotApiURL = "/api/health_status_mirror/v1/snapshots";

function getMinWidth(data: SnapshotDTO[]) {

  let largestText = "";
  for (const val of data) {
    if (val.storage_name && val.storage_name.length > largestText.length) {
      largestText = val.storage_name;
    }
  }
  return TextUtil.measureText(largestText as ReactNode, 'min-content') + GridScope.TH_PADDING_WIDTH * 8;
}

function groupData(data: SnapshotDTO[], fields: string[]) {
  const d = groupBy(data, d => JSON.stringify(pick(d, fields)));

  return map(d, (children, key) => {
    const parsed = JSON.parse(key);
    return { ...parsed, key: parsed.storage_name, children: children.map(c => { return { ...c, key: c.source_vol_name + c.target_vol_name }; }) };
  });
}

class SortInfo {
  type: string;
  order: "ascend" | "descend";
}

class Filter {
  key: string;
  value: string;
}

class FilterInfo {
  filterColumns: Filter[];
}

interface SnapshotProps {
  box?: {
    snapshots?: SnapshotDTO[];
  };
}

const filterFunction = (value: string, childVal: string, isCaseSensitive?: boolean, isRegex?: boolean) => {
  if (isRegex) {
    try {
      const flags = isCaseSensitive ? '' : 'i';
      const regex = new RegExp(value, flags);
      return regex.test(childVal);
    } catch (e) {
      return false;
    }
  } else {
    if (isCaseSensitive) {
      return childVal.includes(value);
    } else {
      return childVal.toLowerCase().includes(value.toLowerCase());
    }
  }
};

const onFilter = (key: string) => {
  return (value: string, record: any, isCaseSensitive?: boolean, isRegex?: boolean) => {
    const val = record[key];
    if (val == null) {
      if (record.children && record.children.length > 0) {
        return record.children.some(child => {
          const childVal = child[key];
          if (childVal == null) return false;
          return filterFunction(value, childVal, isCaseSensitive, isRegex);
        });
      }
      return false;
    }
    return filterFunction(value, val, isCaseSensitive, isRegex);
  };
};

const SnapshotPart = ({ box: { snapshots } }: SnapshotProps) => {

  const [snapshotData, setSnapshotData] = useState<SnapshotDTO[]>([]);
  const [oldSnapshotData, setOldSnapshotData] = useState<SnapshotDTO[]>([]);
  const { signal } = useAbortController();
  const [gs] = useState(() => new GridScope<SnapshotDTO>());
  const [consistencyGroupSorted, setConsistencyGroupSorted] = useState(true);
  const [sortInfo, setSortInfo] = useState({ type: undefined, order: undefined });
  const [oldSortInfo, setOldSortInfo] = useState<SortInfo>({ type: undefined, order: undefined });
  const [filtersInfo, setFiltersInfo] = useState<FilterInfo>({ filterColumns: [] });

  const [expandedRowKeys, setExpandedRowKeys] = useState(snapshotData.map(({ storage_name }) => storage_name));

  const columns: ColProps<SnapshotDTO & IGridEntry>[] = [
    {
      title: 'Storage',
      dataIndex: 'storage_name',
      key: 'storage_name',
      filter: { field: ["storage_name"], type: "string" },
      sorter: (a, b) => {
        return (a.storage_name.localeCompare(b.storage_name, 'en') < b.storage_name.localeCompare(a.storage_name, 'en') ? -1 : 1);
      },
      render: (val, record) => {
        return record.s_device_url ? <XmLink to={GLOB.menuService.getRouteLink(record.s_device_url)}>{val}</XmLink> : <span>{val}</span>;
      },
      sortOrder: sortInfo.type === "storage_name" ? sortInfo.order : undefined
    },
    {
      title: 'Name',
      dataIndex: 'name',
      key: 'name',
      minWidth: 120,
      filter: { field: ["name"], type: "string" },
      onFilter: onFilter("name"),
      sorter: (a, b) => {
        return GLOB.naturalSort(a?.name, b?.name);
      },
      sortOrder: sortInfo.type === "name" ? sortInfo.order : undefined
    },
    {
      title: 'Source Volume',
      dataIndex: 'source_vol_name',
      key: 'source_vol_name',
      minWidth: 120,
      filter: { field: ["source_vol_name"], type: "string" },
      onFilter: onFilter("source_vol_name"),
      sorter: (a, b) => {
        return GLOB.naturalSort(a?.source_vol_name, b?.source_vol_name);
      },
      render: (val, record) => {
        return record.s_item_url ? <XmLink to={GLOB.menuService.getRouteLink(record.s_item_url)}>{val}</XmLink> : <span>{val}</span>;
      },
      sortOrder: sortInfo.type === "source_vol_name" ? sortInfo.order : undefined
    },
    {
      title: 'Status',
      dataIndex: 'severity',
      key: 'severity',
      minWidth: 100,
      filter: { field: ["severity"], type: "string" },
      sorter: (a, b) => {
        return SeverityValues[a.severity] - SeverityValues[b.severity];
      },
      render: (val, record) => val ? <span style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "100%" }}><ImArrowRight className={`xm-hs`} style={{ color: `${MIRROR_COLORS[record.severity]}`, marginRight: "4px" }} /></span> : "",
      sortOrder: sortInfo.type === "severity" ? sortInfo.order : undefined

    },
    {
      title: 'Target Volume',
      dataIndex: 'target_vol_name',
      key: 'target_vol_name',
      minWidth: 120,
      filter: { field: ["target_vol_name"], type: "string" },
      onFilter: onFilter("target_vol_name"),
      sorter: (a, b) => {
        return GLOB.naturalSort(a?.target_vol_name, b?.target_vol_name);
      },
      render: (val, record) => {
        return record.t_item_url ? <XmLink to={GLOB.menuService.getRouteLink(record.t_item_url)}>{val}</XmLink> : <span>{val}</span>;
      },
      sortOrder: sortInfo.type === "target_vol_name" ? sortInfo.order : undefined

    },
    {
      title: 'Group',
      dataIndex: 'group',
      key: 'group',
      minWidth: 120,
      filter: { field: ["group"], type: "string" },
      onFilter: onFilter("group"),
      sorter: (a, b) => {
        return GLOB.naturalSort(a?.group, b?.group);
      },
      sortOrder: sortInfo.type === "group" ? sortInfo.order : undefined
    },
    {
      title: 'Progress (%)',
      dataIndex: 'progress',
      key: 'progress',
      minWidth: 100,
      render: (val, record) => {
        return val || val === 0 ? <meter value={val} min="0" max="100" optimum={0} low={80} high={95} style={{ width: '100%' }}
          title={val + '% progress'}>{val}</meter> : "";
      },
      sorter: (a, b) => {
        return 0;
      },
      sortOrder: sortInfo.type === "progress" ? sortInfo.order : undefined
    },
    {
      title: 'Start Time',
      dataIndex: 'start_time',
      key: 'start_time',
      minWidth: 150,
      sorter: (a, b) => {
        return GLOB.naturalSort(a?.start_time?.getTime(), b?.start_time?.getTime());
      },
      render: (val, record) => val ? new Date(val).toISOString() : record["children"] ? "" : "never",
      sortOrder: sortInfo.type === "start_time" ? sortInfo.order : undefined
    },

  ];

  const [cols, setCols] = useState(columns);

  const updateExpandedRowKeys = ({ record }) => {
    const rowKey = record.storage_name;
    const isExpanded = expandedRowKeys.find(key => key === rowKey);
    let newExpandedRowKeys = [];
    if (isExpanded) {
      newExpandedRowKeys = expandedRowKeys.reduce((acc, key) => {
        if (key !== rowKey) acc.push(key);
        return acc;
      }, []);
    } else {
      newExpandedRowKeys = expandedRowKeys;
      newExpandedRowKeys.push(rowKey);
    }
    setExpandedRowKeys(newExpandedRowKeys);
  };

  const handleChange = (pagination, filters, sorter) => {
    if (sorter.columnKey !== "storage_name" && sorter.column) setConsistencyGroupSorted(false);
    else setConsistencyGroupSorted(true);

    const currentFilterMap: Record<string, string> = {};
    for (const val of filtersInfo.filterColumns) {
      currentFilterMap[val.key] = val.key;
    }
    let filterChanges = false;

    const filterCols: Filter[] = [];
    for (const key in filters) {
      if (filters[key]) {
        filterCols.push({
          key: key,
          value: filters[key]
        });
      }
      if (!(key in currentFilterMap)) {
        filterChanges = true;
      }
    }
    if (filterChanges) {
      setFiltersInfo({
        filterColumns: filterCols
      });
    }
    setSortInfo({
      type: sorter.columnKey,
      order: sorter.order
    });
  };

  const fetchData = async () => {
    const { data } = await getApi<SnapshotResponseDTO>(snapshotApiURL, signal);
    setSnapshotData(data?.data?.snapshots.sort((a, b) => {
      return (a.storage_name?.localeCompare(b.storage_name, 'en') < b.storage_name?.localeCompare(a.storage_name, 'en') ? -1 : 1);
    }));
  };

  useEffect(() => {
    if (sortInfo.type !== undefined) {

      const columns: ColProps<SnapshotDTO & IGridEntry>[] = [
        {
          title: 'Storage',
          dataIndex: 'storage_name',
          key: 'storage_name',
          filter: { field: ["storage_name"], type: "string" },
          sorter: (a, b) => {
            return (a.storage_name.localeCompare(b.storage_name, 'en') < b.storage_name.localeCompare(a.storage_name, 'en') ? -1 : 1);
          },
          render: (val, record) => {
            return record.s_device_url ? <XmLink to={GLOB.menuService.getRouteLink(record.s_device_url)}>{val}</XmLink> : <span>{val}</span>;
          },
          sortOrder: sortInfo.type === "storage_name" ? sortInfo.order : undefined,
          minWidth: consistencyGroupSorted ? getMinWidth(oldSnapshotData) : 150,
        },

        {
          title: 'Name',
          dataIndex: 'name',
          key: 'name',
          minWidth: 120,
          filter: { field: ["name"], type: "string" },
          onFilter: onFilter("name"),
          sorter: (a, b) => {
            return GLOB.naturalSort(a?.name, b?.name);
          },
          sortOrder: sortInfo.type === "name" ? sortInfo.order : undefined
        },
        {
          title: 'Source Volume',
          dataIndex: 'source_vol_name',
          key: 'source_vol_name',
          minWidth: 120,
          filter: { field: ["source_vol_name"], type: "string" },
          onFilter: onFilter("source_vol_name"),
          sorter: (a, b) => {
            return GLOB.naturalSort(a?.source_vol_name, b?.source_vol_name);
          },
          render: (val, record) => {
            return record.s_item_url ? <XmLink to={GLOB.menuService.getRouteLink(record.s_item_url)}>{val}</XmLink> : <span>{val}</span>;
          },
          sortOrder: sortInfo.type === "source_vol_name" ? sortInfo.order : undefined
        },
        {
          title: 'Status',
          dataIndex: 'severity',
          key: 'severity',
          minWidth: 100,
          filter: { field: ["severity"], type: "string" },
          sorter: (a, b) => {
            return SeverityValues[a.severity] - SeverityValues[b.severity];
          },
          render: (val, record) => val ? <span style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "100%" }}><ImArrowRight className={`xm-hs`} style={{ color: `${MIRROR_COLORS[record.severity]}`, marginRight: "4px" }} /></span> : "",
          sortOrder: sortInfo.type === "severity" ? sortInfo.order : undefined

        },
        {
          title: 'Target Volume',
          dataIndex: 'target_vol_name',
          key: 'target_vol_name',
          minWidth: 120,
          filter: { field: ["target_vol_name"], type: "string" },
          onFilter: onFilter("target_vol_name"),
          sorter: (a, b) => {
            return GLOB.naturalSort(a?.target_vol_name, b?.target_vol_name);
          },
          render: (val, record) => {
            return record.t_item_url ? <XmLink to={GLOB.menuService.getRouteLink(record.t_item_url)}>{val}</XmLink> : <span>{val}</span>;
          },
          sortOrder: sortInfo.type === "target_vol_name" ? sortInfo.order : undefined

        },
        {
          title: 'Group',
          dataIndex: 'group',
          key: 'group',
          minWidth: 120,
          filter: { field: ["group"], type: "string" },
          onFilter: onFilter("group"),
          sorter: (a, b) => {
            return GLOB.naturalSort(a?.group, b?.group);
          },
          sortOrder: sortInfo.type === "group" ? sortInfo.order : undefined
        },
        {
          title: 'Progress (%)',
          dataIndex: 'progress',
          key: 'progress',
          minWidth: 100,
          render: (val, record) => {
            return val ? <meter value={val} min="0" max="100" optimum={0} low={80} high={95} style={{ width: '100%' }}
              title={val + '% progress'}>{val}</meter> : "";
          },
          sorter: (a, b) => {
            return a.progress - b.progress;
          },
          sortOrder: sortInfo.type === "progress" ? sortInfo.order : undefined
        },
        {
          title: 'Start Time',
          dataIndex: 'start_time',
          key: 'start_time',
          minWidth: 150,
          sorter: (a, b) => {
            return GLOB.naturalSort(a?.start_time?.getTime(), b?.start_time?.getTime());
          },
          render: (val, record) => val ? new Date(val).toISOString() : record["children"] ? "" : "never",
          sortOrder: sortInfo.type === "start_time" ? sortInfo.order : undefined
        },

      ];

      if (sortInfo.order === undefined) {
        setSnapshotData(oldSnapshotData);
      } else if (oldSortInfo.order === "ascend" && sortInfo.order === "descend" && oldSortInfo.type === sortInfo.type) {
        setSnapshotData([...snapshotData.reverse()]);
      } else {
        setSnapshotData([...snapshotData.sort((a, b) => {
          return (a[sortInfo.type] ? GLOB.naturalSort(a[sortInfo.type], b[sortInfo.type]) ? -1 : 1 : -1);
        })]);
      }

      setCols(columns);
      setOldSortInfo(sortInfo);
    }
  }, [sortInfo]);

  useEffect(() => {
    const filterMap: Record<string, string | number> = {};

    for (const val of filtersInfo.filterColumns) {
      filterMap[val.key] = val.value;
    }

    if (filtersInfo.filterColumns.length) {

      setSnapshotData(oldSnapshotData.filter((mirror) => {
        for (const key in filterMap) {
          if (!(("" + mirror[key]).toLowerCase().includes(("" + filterMap[key]).toLowerCase()))) {
            return false;
          }
        }
        return true;
      }));
    } else {
      const cols = columns;
      cols[0].minWidth = getMinWidth(oldSnapshotData);
    }

  }, [filtersInfo]);

  useEffect(() => {
    if (snapshotData?.length && !oldSnapshotData.length) {
      const cs = cols;
      //setExpandedRowKeys(mirrorData.map(({ consistency_group_label }) => consistency_group_label));
      cs[0].minWidth = getMinWidth(snapshotData);
      setCols([...cs]);
      setOldSnapshotData(snapshotData);
    }
  }, [snapshotData]);

  useEffect(() => {
    if (!snapshots) {
      void fetchData();
    } else {
      setSnapshotData(snapshots.sort((a, b) => GLOB.naturalSort(a?.storage_name, b?.storage_name)));
      updateExpandedRowKeys({ record: { storage_name: snapshots[0]?.storage_name } });
    }
  }, []);


  return (
    snapshotData?.length ?
      <gs.Grid
        onChange={handleChange}
        expandable={{
          expandedRowKeys: expandedRowKeys,
          onExpand: (expanded, record) => updateExpandedRowKeys({ record })
        }}
        style={{ minWidth: "200px" }}
        className='xm-mirror'
        dataSource={snapshotData ? consistencyGroupSorted ? groupData(snapshotData, ["storage_name"]) : snapshotData : []}
        columns={cols}
      />
      :
      <div>No snapshots found.<br></br><a href="https://xormon.com/copyservices-monitoring.php" target="_blank" rel="noopener noreferrer">Supported Technology</a></div>
  );
};

export default SnapshotPart;