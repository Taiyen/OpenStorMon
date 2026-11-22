import { DashboardTable, DashboardTableData, DashboardTableDataRequest } from "@dto/dashboard.dto";
import { CapacityTableBox } from "@dto/pageResponse.dto";
import TableCapacityPart from "@parts/table/TableCapacityPart";
import TablePart from "@parts/table/TablePart";
import { FC, useEffect, useState } from "react";
import { XmSpinner } from "src/component/spinner/XmSpinner";
import { API_URL } from "src/data/Api";
import { Log } from "src/service/log.service";
import { postApi } from "src/util/apiCalls";

function isCapacityTableBox(box: DashboardTableData['data']): box is CapacityTableBox {
  return (box as CapacityTableBox).id !== undefined;
}

export const DashboardItemTable: FC<DashboardTable> = ({ dashboard_item_id }) => {
  const [box, setBox] = useState<DashboardTableData['data']>();

  useEffect(() => {
    const ac = new AbortController();
    postApi<DashboardTableData, DashboardTableDataRequest>(API_URL.DASHBOARD + '/table/data', { dashboard_item_id }, { signal: ac.signal }).then(resp => {
      setBox(resp.data.data);
    }, reason => Log.error('Failed to get table data!', reason));
    return () => {
      ac.abort();
    };
  }, []);

  return box ? (isCapacityTableBox(box) ? <TableCapacityPart box={box} url={null} />
    : <TablePart box={box} url={null} />)
    : <XmSpinner />;
};