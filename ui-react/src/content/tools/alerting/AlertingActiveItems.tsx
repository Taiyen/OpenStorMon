import { getAlertLevelIndex } from "@const/alerting.constants";
import "@parts/table/table.less";
import axios from "axios";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { AlertActivity, AlertActivityDTO } from "src/common/alerting.dto";
import { Export, Metric } from "src/common/pageResponse.dto";
import { DateUtil } from "src/common/util/DateUtil";
import { UnitUtil } from "src/common/util/UnitUtil";
import { XmTableScope } from "src/component/table/XmTable";
import { ColProps, XmTableEntry, XmTableProps } from "src/component/table/tableTypes";
import XmTableUtil from "src/component/tableUtil/XmTableUtil";
import { Const } from "src/data/Const";
import { useAbortController } from "src/hook/useAbortController";
import { Log } from "src/service/log.service";
import { getApi } from "src/util/apiCalls";
import { GLOB } from "src/util/Glob";
const AlertingActiveItems = () => {

  const mapExportValues = (data: AlertActivity[], columns: ColProps<AlertActivity & XmTableEntry>[]) => {
    return data.map((item: AlertActivity) => {
      return columns.map((col) => {
        const value = item[col.dataIndex as keyof AlertActivity];
        if (col.dataIndex === 'triggered') {
          return DateUtil.getDateISO(value as number);
        }
        if (col.dataIndex === 'metric') {
          return `${(value as Metric).label}`;
        }
        if (col.dataIndex === 'trigger_value') {
          //convert value
          const final = UnitUtil.convertSI(Number(value), item.metric.defaultPrefix, item.metric.unit);
          return `${item.metric.defaultPrecision ? final.toFixed(item.metric.defaultPrecision) : final.toString().includes('.') ? final.toFixed(2) : final} ${(item.metric.defaultPrefix ? item.metric.defaultPrefix : "") + item.metric.shortcut}`;
        }
        return value;
      });
    });
  };

  const onChange: XmTableProps<AlertActivity>['onChange'] = (pagination, filters, sorter, extra) => {
    if (filters) {
      for (const key in filters) {
        if (filters[key]?.length !== null) {
          setUseReset(true);
          break;
        }
      }
    }
    setFilteredDS(extra.currentDataSource);
  };

  const [data, setData] = useState<AlertActivity[]>([]);
  const [isLoadingData, setIsLoading] = useState(false);
  const [tscope] = useState(() => new XmTableScope<AlertActivity>());
  const [filteredDS, setFilteredDS] = useState<AlertActivity[]>(null);
  const { signal } = useAbortController();

  const columns: ColProps<AlertActivity & XmTableEntry>[] = [
    {
      title: 'Alert Time',
      dataIndex: 'triggered',
      key: 'triggered',
      minWidth: 100,
      sorter: (a, b) => GLOB.naturalSort(a.triggered, b.triggered),
      render: (time: number) => DateUtil.getDateISO(time)
    },
    {
      title: 'Item',
      dataIndex: 'item_label',
      key: 'item_label',
      minWidth: 200,
      filter: { field: ["item_label"], type: "string" },
      sorter: (a, b) => GLOB.naturalSort(a.item_label, b.item_label),
      render: (text: string, record: AlertActivity) => record.item_url ? <Link to={GLOB.menuService.getRouteLink(record.item_url)}>{text}</Link> : text
    },
    {
      title: 'Parent',
      dataIndex: 'parent_label',
      key: 'parent_label',
      minWidth: 200,
      filter: { field: ["parent_label"], type: "string" },
      sorter: (a, b) => GLOB.naturalSort(a.parent_label, b.parent_label),
      render: (text: string, record: AlertActivity) => record.parent_url ? <Link to={GLOB.menuService.getRouteLink(record.parent_url)}>{text}</Link> : text
    },
    {
      title: 'Item Type',
      dataIndex: 'hw_type_label',
      key: 'hw_type_label',
      minWidth: 150,
      filter: { field: ["hw_type_label"], type: "string" },
      sorter: (a, b) => GLOB.naturalSort(a.hw_type_label, b.hw_type_label)
    },
    {
      title: 'Alerting Group',
      dataIndex: 'alerting_group_label',
      key: 'alerting_group_label',
      minWidth: 120,
      filter: { field: ["alerting_group_label"], type: "string" },
      sorter: (a, b) => GLOB.naturalSort(a.alerting_group_label, b.alerting_group_label)
    },
    {
      title: 'Severity',
      dataIndex: 'level',
      key: 'level',
      minWidth: 100,
      filter: { field: ["level"], type: "string" },
      sorter: (a, b) => getAlertLevelIndex(a.level) - getAlertLevelIndex(b.level)
    },
    {
      title: 'Alert Metric',
      dataIndex: 'metric',
      key: 'metric',
      minWidth: 100,
      sorter: (a, b) => GLOB.naturalSort(a.metric.metric, b.metric.metric),
      render: (metric: Metric) => `${metric.longLabel ?? metric.label}`
    },
    {
      title: 'Triggered Value',
      dataIndex: 'trigger_value',
      key: 'trigger_value',
      minWidth: 150,
      filter: { field: ["trigger_value"], type: "number" },
      sorter: (a, b) => GLOB.naturalSort(a.trigger_value, b.trigger_value),
      render: (value: number, record: AlertActivity) => {
        const final = UnitUtil.convertSI(value, record.metric.defaultPrefix, record.metric.unit);
        return `${record.metric.defaultPrecision ? final.toFixed(record.metric.defaultPrecision) : final.toString().includes('.') ? final.toFixed(2) : final} ${(record.metric.defaultPrefix ? record.metric.defaultPrefix : "") + record.metric.shortcut}`;
      }
    }
  ];

  const [useReset, setUseReset] = useState(false);
  const [key, setKey] = useState<string>(Math.random().toString());

  const [exportData, setExportData] = useState<Export>({
    ...Const.DEFAULT_EXPORT,
    body: {
      headers: [],
      values: []
    }
  });

  const resetFilters = (key: string) => {
    setKey(key);
    setFilteredDS(data);
    setUseReset(false);
  };

  useEffect(() => {
    if (filteredDS) {
      const values = mapExportValues(filteredDS, columns);
      const headers = columns.map(c => c.title);
      setExportData({
        ...Const.DEFAULT_EXPORT,
        body: {
          headers,
          values
        }
      });
    }
  }, [filteredDS]);

  if (filteredDS === null) setFilteredDS(data);

  useEffect(() => {
    void loadData();
  }, []);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const response = await getApi<AlertActivityDTO>('/api/alerting/v1/activity', signal);
      setData(response.data.data.sort((a, b) => b.triggered - a.triggered));
      setFilteredDS(response.data.data.sort((a, b) => b.triggered - a.triggered));
    } catch (error) {
      if (axios.isCancel(error)) return;
      console.error(error);
      Log.error("Failed to load alerting active items", error);
    }
    finally {
      setIsLoading(false);
    }
  };

  return (
    /*  alert time
        name/parent/hw_type
        alerting group
        metrika + trignutá hodnota
    */
    <>
      <div className='xm-table-with-toolbar' style={{ marginTop: 8 }}>
        <XmTableUtil
          useReset={true}
          useExport={true}
          exportableTypes={{ PDF: false }}
          export={exportData}
          setTableKey={resetFilters}
          size={"medium"}
          activeReset={useReset}
        />
        <tscope.XmTable
          dataSource={data}
          rowKey={(record: AlertActivity) => record.item_id + record.alerting_group_label + record.alerting_group_id + record.level + record.metric.metric + record.trigger_value}
          loading={isLoadingData}
          columns={columns}
          key={key}
          onChange={onChange}
          fillHeight
        />
      </div>
    </>
  );
};

export default AlertingActiveItems;