import { TableBase } from "@dto/pageResponse.dto";
import { FC, useMemo } from "react";
import { useReloadPage } from 'src/hook/useReloadPage';
import { BoxPart } from "../BoxPart";
import Table, { baseTable } from "./Table";

const TablePart: FC<BoxPart<TableBase>> = ({ box }) => {
  const [columns, data] = useMemo(() => baseTable(box), [box]);
  useReloadPage(box.reload);
  return <Table {...box} columns={columns} data={data} topOffset={195} />;
};

export default TablePart;