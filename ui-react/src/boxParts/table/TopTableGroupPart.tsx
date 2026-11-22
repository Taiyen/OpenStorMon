import { TopBox, TopBoxTable } from "@dto/pageResponse.dto";
import { FC } from "react";
import { BoxPart } from "../BoxPart";
import BoxTable, { baseTable, ExpandColsType } from "./BoxTable";
import './table.less';

const TopTableGroupPart: FC<BoxPart<TopBox>> = props => {
  return <div className="xm-table-top-group">
    {props.box.tables.map((tbt, idx) => <TableExport key={tbt.label ?? idx} box={tbt} url={props.url} expandCols={props.box.tables.length === 1 ? ExpandColsType.FULL : ExpandColsType.NONE} />)}
  </div>;
};

const TableExport: FC<BoxPart<TopBoxTable> & { expandCols: ExpandColsType; }> = ({ box, expandCols }) => {
  const newBox = { ...box, headerNoUnit: box.headerNoUnit ?? true };
  const [columns, data] = baseTable(newBox);
  return <div className="xm-table-export">
    <BoxTable
      columns={columns}
      data={data}
      tableProps={{ pagination: false, bordered: true }}
      headerNoWrap={newBox.headerNoWrap ?? true}
      orientation={newBox.orientation}
      export={newBox.export}
      iconsSize={"small"}
      label={newBox.label}
      fillHeight
      expandCols={expandCols}
    />
  </div>;
};

export default TopTableGroupPart;