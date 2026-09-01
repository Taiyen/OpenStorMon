import { DashboardTable, DashboardTableData, DashboardTableDataRequest } from "@dto/dashboard.dto";
import { CapacityTableBox } from "@dto/pageResponse.dto";
import TableCapacityPart from "@parts/table/TableCapacityPart";
import { FC, useEffect, useState } from "react";
import { XmSpinner } from "src/component/spinner/XmSpinner";
import { API_URL } from "src/data/Api";
import { Log } from "src/service/log.service";
import { postApi } from "src/util/apiCalls";

export const DashboardItemTable: FC<DashboardTable> = ({ tab, id, subtab, tabId, url, ...props }) => {
  const [box, setBox] = useState<CapacityTableBox>();

  useEffect(() => {
    const ac = new AbortController();
    postApi<DashboardTableData, DashboardTableDataRequest>(API_URL.DASHBOARD + '/table/data', { tab, id, subtab, tabId, url }, { signal: ac.signal }).then(resp => {
      setBox(resp.data.data);
    }, reason => Log.error('Failed to get table data!', reason));
    return () => {
      ac.abort();
    };
  }, []);

  return box ? <TableCapacityPart box={box} url={null} />
    : <XmSpinner />;
};