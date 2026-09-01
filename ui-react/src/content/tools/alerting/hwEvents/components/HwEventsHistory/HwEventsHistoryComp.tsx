import { HwEventsHistory, HwEventsHistoryDTO } from "@dto/healthStatus.dto";
import { Tabs } from "antd";
import axios from "axios";
import dayjs, { Dayjs } from "dayjs";
import { useEffect, useState } from "react";
import { Log } from "src/service/log.service";
import { HwEventsHistoryAPI } from "./HwEventsHistoryAPI";
import HwEventsHistoryTable from "./HwEventsHistoryTable";


export interface Tab {
  label: string;
  key: string;
  items: HwEventsHistory[];
}

const HwEventsHistoryComp = () => {

  const [items, setItems] = useState<HwEventsHistory[]>([]);
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  //const [selectedTab, setSelectedTab] = useState<string>('all');


  const [range, setRange] = useState<[Dayjs, Dayjs]>([
    dayjs().subtract(7, 'days'),
    dayjs()
  ]);

  const getHwEventsHistory = async () => {
    if (range[0] && range[1]) {
      setIsLoading(true);
      try {
        const response = await axios.get<HwEventsHistoryDTO>(`${HwEventsHistoryAPI.GET}?from=${range[0].toISOString()}&to=${range[1].toISOString()}`, {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
          }
        });

        const data = response.data.data;

        const hwTypeSet = new Set<string>();
        const allTab = {
          key: 'all',
          label: 'All',
          items: data,
        };
        const dataMap = {};
        for (const item of data) {
          const hwType = item.hw_type_label;
          if (!hwTypeSet.has(hwType)) {
            hwTypeSet.add(hwType);
            dataMap[hwType] = [];
          }
          dataMap[hwType].push(item);
        }

        const tabs = Object.keys(dataMap).map((key) => ({
          key,
          label: key,
          items: dataMap[key],
        }));
        setTabs([allTab, ...tabs]);
        setItems(data);

      } catch (error) {
        Log.error("Error fetching HW Events history", error);
      } finally {
        setIsLoading(false);
      }
    }
  };

  useEffect(() => {
    void getHwEventsHistory();
  }, [range]);

  return (
    <Tabs
      defaultActiveKey='all'
      className='xm-cfg-tracker-left-menu'
      tabPlacement="start"
      items={tabs.map(tab => ({
        key: tab.key,
        label: tab.label,
        children: <HwEventsHistoryTable
          items={tab.items}
          isLoading={isLoading}
          range={range}
          onRangeChange={(newRange) => {
            setRange(newRange);
          }}
        />
      }))}
    />
  );
};

export default HwEventsHistoryComp;