import { HwEventsHistory, HwEventsHistoryDTO } from "@dto/healthStatus.dto";
import { Export } from "@dto/pageResponse.dto";
import { DateUtil } from "@dto/util/DateUtil";
import { Tabs } from "antd";
import { RangePickerProps } from "antd/es/date-picker";
import axios from "axios";
import { Dayjs } from "dayjs";
import { useEffect, useState } from "react";
import XmRangeDatePicker from "src/component/dataTimePicker/XmRangeDatePicker";
import XmTableUtil from "src/component/tableUtil/XmTableUtil";
import { Const } from "src/data/Const";
import { Log } from "src/service/log.service";
import { HwEventsHistoryAPI } from "./HwEventsHistoryAPI";
import HwEventsHistoryTable from "./HwEventsHistoryTable";

const ALL_KEY = 'all';

const EXPORT_HEADERS = ["Status", "Item", "Type", "Start Triggers", "End Triggers", "Created", "Ended", "Duration (hours)", "Status reason"];

function mapValues(values: HwEventsHistory[]) {
  return values.map(cfg => [
    cfg.status, cfg.label, cfg.type,
    cfg.startTriggers.map(i => i.label).join(", "),
    cfg.endTriggers.map(i => i.label).join(", "),
    cfg.createdAt, cfg.endedAt, cfg.duration, cfg.reason
  ]);
}

function buildExport(values: HwEventsHistory[]): Export {
  return { ...Const.DEFAULT_EXPORT, fileName: "hwevents_history", body: { headers: EXPORT_HEADERS, values: mapValues(values) } };
}

interface Tab {
  label: string;
  key: string;
  items: HwEventsHistory[];
}

function groupByHwType(data: HwEventsHistory[]): Tab[] {
  const byType = new Map<string, HwEventsHistory[]>();
  for (const item of data) {
    const bucket = byType.get(item.hw_type_label);
    if (bucket) bucket.push(item);
    else byType.set(item.hw_type_label, [item]);
  }
  return [...byType].map(([key, items]) => ({ key, label: key, items }));
}

const HwEventsHistoryComp = () => {

  const [items, setItems] = useState<HwEventsHistory[]>([]);
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [range, setRange] = useState<[Dayjs, Dayjs]>([
    DateUtil.now().subtract(7, 'days'),
    DateUtil.now()
  ]);

  const [activeKey, setActiveKey] = useState(ALL_KEY);
  const [tableKey, setTableKey] = useState(() => Math.random().toString());
  const [useReset, setUseReset] = useState(false);
  const [exportProp, setExport] = useState<Export>(() => buildExport([]));

  const getHwEventsHistory = async (signal: AbortSignal) => {
    setIsLoading(true);
    try {
      const url = `${HwEventsHistoryAPI.GET}?from=${range[0].toISOString()}&to=${range[1].toISOString()}`;
      const data = (await axios.get<HwEventsHistoryDTO>(url, { signal })).data.data;
      const allTab: Tab = { key: ALL_KEY, label: 'All', items: data };
      const hwTypeTabs = groupByHwType(data);
      setTabs([allTab, ...hwTypeTabs]);
      // resolved from the fetched data, not from state — the setters above land next render
      const nextActiveKey = activeKey === ALL_KEY || hwTypeTabs.some(t => t.key === activeKey) ? activeKey : ALL_KEY;
      setActiveKey(nextActiveKey);
      setItems(data);
      const activeTab = nextActiveKey === ALL_KEY ? allTab : hwTypeTabs.find(t => t.key === nextActiveKey);
      setExport(buildExport(activeTab?.items ?? data));
      setUseReset(false);
    } catch (error) {
      if (axios.isCancel(error)) return;
      Log.error("Error fetching HW Events history", error);
    } finally {
      // An aborted request was superseded by a newer range — its successor owns the loading flag.
      if (!signal.aborted) setIsLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void getHwEventsHistory(controller.signal);
    return () => controller.abort();
  }, [range]);

  const activeItems = tabs.find(tab => tab.key === activeKey)?.items ?? items;

  const resetFilters = (key: string) => {
    setTableKey(key);
    setExport(buildExport(activeItems));
    setUseReset(false);
  };

  const onFilteredChange = (values: HwEventsHistory[], hasFilters: boolean) => {
    setUseReset(hasFilters);
    setExport(buildExport(values));
  };

  const onRangeChange: RangePickerProps['onChange'] = values => {
    if (values?.[0] && values[1]) setRange([values[0], values[1]]);
  };

  const onTabChange = (key: string) => {
    setActiveKey(key);
    setExport(buildExport(tabs.find(tab => tab.key === key)?.items ?? items));
    setUseReset(false);
  };

  return (
    <div className='xm-hwevents-history'>
      <div className='xm-alerting-buttons-header'>
        <XmRangeDatePicker
          value={range}
          showTime
          allowClear={false}
          onChange={onRangeChange}
          aria-label="Event time range"
        />
        <XmTableUtil
          useReset={true}
          useExport={true}
          exportableTypes={{ PDF: false }}
          export={exportProp}
          setTableKey={resetFilters}
          size={"medium"}
          activeReset={useReset}
        />
      </div>
      <div className='xm-alerting-panel'>
        <Tabs
          activeKey={activeKey}
          onChange={onTabChange}
          className='xm-alerting-cfg'
          tabPlacement="start"
          items={tabs.map(tab => ({
            key: tab.key,
            label: tab.label,
            children: <HwEventsHistoryTable
              items={tab.items}
              isLoading={isLoading}
              tableKey={tableKey}
              onFilteredChange={onFilteredChange}
            />
          }))}
        />
      </div>
    </div>
  );
};

export default HwEventsHistoryComp;
