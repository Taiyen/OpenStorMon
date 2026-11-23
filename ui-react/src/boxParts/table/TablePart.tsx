import { TableBase } from "@dto/pageResponse.dto";
import { FC, useMemo } from "react";
import { useReloadPage } from 'src/hook/useReloadPage';
import { BoxPart } from "../BoxPart";
import BoxTable, { baseTable } from "./BoxTable";

const TablePart: FC<BoxPart<TableBase>> = ({ box }) => {
  const [columns, data] = useMemo(() => baseTable(box), [box]);
  useReloadPage(box.reload);
  return <BoxTable {...box} columns={columns} data={data} fillHeight />;
};

export default TablePart;