import { TableGroupBox } from "@dto/pageResponse.dto";
import { BoxPart } from "@parts/BoxPart";
import { debounce } from "lodash-es";
import { FC, useCallback, useEffect, useMemo, useState } from "react";
import { resolveBoxComponents } from "src/content/basePage/BoxPage";
import { ColWidthContext } from "./Table";

const TableGroupPart: FC<BoxPart<TableGroupBox>> = ({ box: { tables }, tabName }) => {
  const [colWidths, setColWidths] = useState<number[]>([]);
  const debouncedSetColWidths = useCallback(debounce(setColWidths, 100), []);
  const context = useMemo(() => ({ colWidths, setColWidths: debouncedSetColWidths }), [colWidths, debouncedSetColWidths]);

  useEffect(() => {
    const widths: number[] = Array(tables[0].header.length).fill(0);
    setColWidths(widths);
  }, [tables]);

  return <div className="xm-table-group">
    <ColWidthContext.Provider value={context}>
      {resolveBoxComponents(tables, tabName, null)}
    </ColWidthContext.Provider>
  </div>;
}

export default TableGroupPart;