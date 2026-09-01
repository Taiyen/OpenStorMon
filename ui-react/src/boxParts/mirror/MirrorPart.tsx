import { MIRROR_COLORS, SeverityValues } from "@const/healthStatusMirror.constants";
import { HealthStatusMirrorDTO, HealthStatusMirrorsDTOResponse } from "@dto/healthStatusMirror.dto";
import { groupBy, map, pick } from "lodash-es";
import { ReactNode, useEffect, useState } from "react";
import { HiArrowNarrowLeft, HiArrowNarrowRight } from "react-icons/hi";
import { ImArrowLeft, ImArrowRight } from "react-icons/im";
import { GridScope } from "src/component/grid/Grid";
import { ColProps, IGridEntry } from "src/component/grid/gridTypes";
import { XmLink } from "src/component/link/XmLink";
import { useAbortController } from "src/hook/useAbortController";
import { getApi } from "src/util/apiCalls";
import { GLOB } from "src/util/Glob";
import { TextUtil } from "src/util/TextUtil";
import "./MirrorPart.less";

const mirrorApiURL = "/api/health_status_mirror/v1/mirrors";

function getMinWidth(data: HealthStatusMirrorDTO[]) {

  let largestText = "";
  for (const val of data) {
    if (val.consistency_group_label && val.consistency_group_label.length > largestText.length) {
      largestText = val.consistency_group_label;
    }
  }
  return TextUtil.measureText(largestText as ReactNode, 'min-content') + GridScope.TH_PADDING_WIDTH * 8;
}

function groupData(data: HealthStatusMirrorDTO[], fields: string[]) {
  const d = groupBy(data, d => JSON.stringify(pick(d, fields)));

  return map(d, (children, key) => {
    const parsed = JSON.parse(key);
    return { ...parsed, key: parsed.consistency_group_label, children: children.map(c => { return { ...c, key: c.source_vol_id + c.target_vol_id }; }) };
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

const relDirectionMap = {
  left: <HiArrowNarrowLeft />,
  right: <HiArrowNarrowRight />
};

interface HealthStatusMirrorProps {
  box?: {
    mirrors?: HealthStatusMirrorDTO[];
  };
}


const MirrorPart = ({ box: { mirrors } }: HealthStatusMirrorProps) => {

  const [mirrorData, setMirrorData] = useState<HealthStatusMirrorDTO[]>([]);
  const [oldMirrorData, setOldMirrorData] = useState<HealthStatusMirrorDTO[]>([]);
  const { signal } = useAbortController();
  const [gs] = useState(() => new GridScope<HealthStatusMirrorDTO>());
  const [consistencyGroupSorted, setConsistencyGroupSorted] = useState(true);
  const [sortInfo, setSortInfo] = useState({ type: undefined, order: undefined });
  const [oldSortInfo, setOldSortInfo] = useState<SortInfo>({ type: undefined, order: undefined });
  const [filtersInfo, setFiltersInfo] = useState<FilterInfo>({ filterColumns: [] });

  const [expandedRowKeys, setExpandedRowKeys] = useState(mirrorData.map(({ consistency_group_label }) => consistency_group_label));

  const columns: ColProps<HealthStatusMirrorDTO & IGridEntry>[] = [
    {
      title: 'Consistency Group',
      dataIndex: 'consistency_group_label',
      key: 'consistency_group_label',
      filter: { field: ["consistency_group_label"], type: "string" },
      sorter: (a, b) => {
        return (a.consistency_group_label.localeCompare(b.consistency_group_label, 'en') < b.consistency_group_label.localeCompare(a.consistency_group_label, 'en') ? -1 : 1);
      },
      sortOrder: sortInfo.type === "consistency_group_label" ? sortInfo.order : undefined
    },
    {
      title: 'Consistency Group ID',
      dataIndex: 'consistency_group_id',
      key: 'consistency_group_id',
      filter: { field: ["consistency_group_id"], type: "string" },
      sorter: (a, b) => {
        return 0;
      },
      sortOrder: sortInfo.type === "consistency_group_id" ? sortInfo.order : undefined
    },
    {
      title: 'Source Storage',
      dataIndex: 'system_name',
      key: 'system_name',
      minWidth: 120,
      filter: { field: ["system_name"], type: "string" },
      sorter: (a, b) => {
        return 0;
      },
      render: (val, record) => {
        return record.s_device_url ? <XmLink to={GLOB.menuService.getRouteLink(record.s_device_url)}>{val}</XmLink> : <span>{val}</span>;
      },
      sortOrder: sortInfo.type === "system_name" ? sortInfo.order : undefined

    },
    {
      title: 'Source Volume',
      dataIndex: 'source_item_label',
      key: 'source_item_label',
      minWidth: 120,
      filter: { field: ["source_item_label"], type: "string" },
      sorter: (a, b) => {
        return 0;
      },
      render: (val, record) => {
        return record.s_item_url ? <XmLink to={GLOB.menuService.getRouteLink(record.s_item_url)}>{val}</XmLink> : <span>{val}</span>;
      },
      sortOrder: sortInfo.type === "source_item_label" ? sortInfo.order : undefined
    },
    {
      title: 'Type / State',
      dataIndex: 'type_state',
      key: 'type_state',
      minWidth: 250,
      filter: { field: ["type_state"], type: "string" },
      sorter: (a, b) => {
        return SeverityValues[a.severity] - SeverityValues[b.severity];
      },
      render: (val, record) => val ? record.direction === "left" ? <span style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "100%" }}><ImArrowLeft className={`xm-hs`} style={{ color: `${MIRROR_COLORS[record.severity]}`, marginRight: "4px" }} />{record.type_state}</span> : <span style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "100%" }}><ImArrowRight className={`xm-hs`} style={{ color: `${MIRROR_COLORS[record.severity]}`, marginRight: "4px", width: "40%" }} />{record.type_state}</span> : "",
      sortOrder: sortInfo.type === "type_state" ? sortInfo.order : undefined

    },
    {
      title: 'Target Storage',
      dataIndex: 'remote_system_name',
      key: 'remote_system_name',
      minWidth: 120,
      filter: { field: ["remote_system_name"], type: "string" },
      sorter: (a, b) => {
        return 0;
      },
      render: (val, record) => {
        return record.t_device_url ? <XmLink to={GLOB.menuService.getRouteLink(record.t_device_url)}>{val}</XmLink> : <span>{val}</span>;
      },
      sortOrder: sortInfo.type === "remote_system_name" ? sortInfo.order : undefined

    },
    {
      title: 'Target Volume',
      dataIndex: 'target_item_label',
      key: 'target_item_label',
      minWidth: 120,
      filter: { field: ["target_item_label"], type: "string" },
      sorter: (a, b) => {
        return 0;
      },
      render: (val, record) => {
        return record.t_item_url ? <XmLink to={GLOB.menuService.getRouteLink(record.t_item_url)}>{val}</XmLink> : <span>{val}</span>;
      },
      sortOrder: sortInfo.type === "target_item_label" ? sortInfo.order : undefined

    },
    {
      title: 'Progress',
      dataIndex: 'progress',
      key: 'progress',
      minWidth: 80,
      filter: { field: ["progress"], type: "string" },
      render: (val, record) => {
        return val ? <meter value={val} min="0" max="100" optimum={0} low={80} high={95} style={{ width: '100%' }}
          title={val + '% progress'}>{val}</meter> : "";
      },
      sorter: (a, b) => {
        return 0;
      },
      sortOrder: sortInfo.type === "progress" ? sortInfo.order : undefined
    },
    {
      title: 'Freeze Time',
      dataIndex: 'freeze_time',
      key: 'freeze_time',
      minWidth: 150,
      sorter: (a, b) => {
        return 0;
      },
      sortOrder: sortInfo.type === "freeze_time" ? sortInfo.order : undefined
    },

  ];

  const [cols, setCols] = useState(columns);

  const updateExpandedRowKeys = ({ record }) => {
    const rowKey = record.consistency_group_label;
    const isExpanded = expandedRowKeys.some(key => key === rowKey);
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
    if (sorter.columnKey !== "consistency_group_label" && sorter.column) setConsistencyGroupSorted(false);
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
    const { data } = await getApi<HealthStatusMirrorsDTOResponse>(mirrorApiURL, signal);
    setMirrorData(data?.data.sort((a, b) => {
      return (a.consistency_group_label?.localeCompare(b.consistency_group_label, 'en') < b.consistency_group_label?.localeCompare(a.consistency_group_label, 'en') ? -1 : 1);
    }));
  };

  useEffect(() => {
    if (sortInfo.type !== undefined) {

      const columns: ColProps<HealthStatusMirrorDTO & IGridEntry>[] = [
        {
          title: 'Consistency Group',
          dataIndex: 'consistency_group_label',
          key: 'consistency_group_label',
          filter: { field: ["consistency_group_label"], type: "string" },
          minWidth: consistencyGroupSorted ? getMinWidth(oldMirrorData) : 150,
          sorter: (a, b) => {
            return 0;
          },
          sortOrder: sortInfo.type === "consistency_group_label" ? sortInfo.order : undefined
        },
        {
          title: 'Consistency Group ID',
          dataIndex: 'consistency_group_id',
          key: 'consistency_group_id',
          filter: { field: ["consistency_group_id"], type: "string" },
          sorter: (a, b) => {
            return 0;
          },
          sortOrder: sortInfo.type === "consistency_group_id" ? sortInfo.order : undefined
        },
        {
          title: 'Source Storage',
          dataIndex: 'system_name',
          key: 'system_name',
          minWidth: 120,
          filter: { field: ["system_name"], type: "string" },
          sorter: (a, b) => {
            return 0;
          },
          render: (val, record) => {
            return record.s_device_url ? <XmLink to={GLOB.menuService.getRouteLink(record.s_device_url)}>{val}</XmLink> : <span>{val}</span>;
          },
          sortOrder: sortInfo.type === "system_name" ? sortInfo.order : undefined

        },
        {
          title: 'Source Volume',
          dataIndex: 'source_item_label',
          key: 'source_item_label',
          minWidth: 120,
          filter: { field: ["source_item_label"], type: "string" },
          sorter: (a, b) => {
            return 0;
          },
          render: (val, record) => {
            return record.s_item_url ? <XmLink to={GLOB.menuService.getRouteLink(record.s_item_url)}>{val}</XmLink> : <span>{val}</span>;
          },
          sortOrder: sortInfo.type === "source_item_label" ? sortInfo.order : undefined
        },
        {
          title: 'Type / State',
          dataIndex: 'type_state',
          key: 'type_state',
          minWidth: 250,
          filter: { field: ["type_state"], type: "string" },
          sorter: (a, b) => {
            return SeverityValues[a.severity] - SeverityValues[b.severity];
          },
          render: (val, record) => val ? record.direction === "left" ? <span style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "100%" }}><ImArrowLeft className={`xm-hs`} style={{ color: `${MIRROR_COLORS[record.severity]}`, marginRight: "4px" }} />{record.type_state}</span> : <span style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "100%" }}><ImArrowRight className={`xm-hs`} style={{ color: `${MIRROR_COLORS[record.severity]}`, marginRight: "4px" }} />{record.type_state}</span> : "",
          sortOrder: sortInfo.type === "type_state" ? sortInfo.order : undefined

        },
        {
          title: 'Target Storage',
          dataIndex: 'remote_system_name',
          key: 'remote_system_name',
          minWidth: 120,
          filter: { field: ["remote_system_name"], type: "string" },
          sorter: (a, b) => {
            return 0;
          },
          render: (val, record) => {
            return record.t_device_url ? <XmLink to={GLOB.menuService.getRouteLink(record.t_device_url)}>{val}</XmLink> : <span>{val}</span>;
          },
          sortOrder: sortInfo.type === "remote_system_name" ? sortInfo.order : undefined

        },
        {
          title: 'Target Volume',
          dataIndex: 'target_item_label',
          key: 'target_item_label',
          minWidth: 120,
          filter: { field: ["target_item_label"], type: "string" },
          sorter: (a, b) => {
            return 0;
          },
          render: (val, record) => {
            return record.t_item_url ? <XmLink to={GLOB.menuService.getRouteLink(record.t_item_url)}>{val}</XmLink> : <span>{val}</span>;
          },
          sortOrder: sortInfo.type === "target_item_label" ? sortInfo.order : undefined

        },
        {
          title: 'Progress',
          dataIndex: 'progress',
          key: 'progress',
          minWidth: 80,
          filter: { field: ["progress"], type: "string" },
          render: (val, record) => {
            return val ? <meter value={val} min="0" max="100" optimum={0} low={80} high={95} style={{ width: '100%' }}
              title={val + '% progress'}>{val}</meter> : "";
          },
          sorter: (a, b) => {
            return 0;
          },
          sortOrder: sortInfo.type === "progress" ? sortInfo.order : undefined
        },
        {
          title: 'Freeze Time',
          dataIndex: 'freeze_time',
          key: 'freeze_time',
          minWidth: 150,
          sorter: (a, b) => {
            return 0;
          },
          sortOrder: sortInfo.type === "freeze_time" ? sortInfo.order : undefined
        },

      ];

      if (sortInfo.order === undefined) {
        setMirrorData(oldMirrorData);
      } else if (oldSortInfo.order === "ascend" && sortInfo.order === "descend" && oldSortInfo.type === sortInfo.type) {
        setMirrorData([...mirrorData.reverse()]);
      } else {
        setMirrorData([...mirrorData.sort((a, b) => {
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

      setMirrorData(oldMirrorData.filter((mirror) => {
        for (const key in filterMap) {
          if (!(("" + mirror[key]).toLowerCase().includes(("" + filterMap[key]).toLowerCase()))) {
            return false;
          }
        }
        return true;
      }));
    } else {
      const cols = columns;
      cols[0].minWidth = getMinWidth(oldMirrorData);
    }

  }, [filtersInfo]);

  useEffect(() => {
    if (mirrorData?.length && !oldMirrorData.length) {
      const cs = cols;
      //setExpandedRowKeys(mirrorData.map(({ consistency_group_label }) => consistency_group_label));
      cs[0].minWidth = getMinWidth(mirrorData);
      setCols([...cs]);
      setOldMirrorData(mirrorData);
    }
  }, [mirrorData]);

  useEffect(() => {
    if (!mirrors) {
      void fetchData();
    } else {
      setMirrorData(mirrors.sort((a, b) => GLOB.naturalSort(a?.consistency_group_label, b?.consistency_group_label)));
    }
  }, []);


  return (
    mirrorData?.length ?
      <gs.Grid
        onChange={handleChange}
        expandable={{
          expandedRowKeys: expandedRowKeys,
          onExpand: (expanded, record) => updateExpandedRowKeys({ record })
        }}
        style={{ minWidth: "200px" }}
        className='xm-mirror'
        dataSource={mirrorData ? consistencyGroupSorted ? groupData(mirrorData, ["consistency_group_label"]) : mirrorData : []}
        columns={cols}
      />
      :
      <div>No mirroring relationships found.<br></br><a href="https://xormon.com/copyservices-monitoring.php" target="_blank" rel="noopener noreferrer">Supported Technology</a></div>
  );
};

export default MirrorPart;