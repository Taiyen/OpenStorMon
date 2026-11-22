import { TableGroupBox } from "@dto/pageResponse.dto";
import { BoxPart } from "@parts/BoxPart";
import { FC, useCallback, useEffect, useMemo, useState } from "react";
import { resolveBoxComponents } from "src/content/basePage/BoxPage";
import { ColWidthContext } from "./BoxTable";

const TableGroupPart: FC<BoxPart<TableGroupBox>> = ({ box: { tables }, tabName }) => {
  const [colWidths, setColWidths] = useState<number[]>([]);

  // The stacked tables share a column structure but each measures its columns
  // independently. Each reports its computed per-column widths here; we keep the
  // element-wise max and feed it back so every table widens to the group max and
  // the columns line up. Returning the SAME array when nothing grows stops the
  // report → merge → re-render → report loop from running forever.
  const reportWidths = useCallback((widths: number[]) => {
    setColWidths(prev => {
      const len = Math.max(prev.length, widths.length);
      let changed = prev.length !== len;
      const merged = new Array<number>(len);
      for (let i = 0; i < len; i++) {
        const max = Math.max(prev[i] ?? 0, widths[i] ?? 0);
        merged[i] = max;
        if (max !== (prev[i] ?? 0)) changed = true;
      }
      return changed ? merged : prev;
    });
  }, []);

  const context = useMemo(() => ({ colWidths, reportWidths }), [colWidths, reportWidths]);

  // Recompute from scratch when the group's tables change.
  useEffect(() => { setColWidths([]); }, [tables]);

  return <div className="xm-table-group">
    <ColWidthContext.Provider value={context}>
      {resolveBoxComponents(tables, tabName, null)}
    </ColWidthContext.Provider>
  </div>;
};

export default TableGroupPart;