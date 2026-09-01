import { HsTableBox } from "@dto/pageResponse.dto";
import LegendPart from "@parts/legend/LegendPart";
import StateTimelinePart from "@parts/stateTimeline/StateTimelinePart";
import TablePart from "@parts/table/TablePart";
import { Button } from "antd";
import { FC, useState } from "react";
import { BoxPart } from "../BoxPart";
import "./HsTable.less";

const HsTablePart: FC<BoxPart<HsTableBox>> = ({ box, url }) => {
  const { legendBox, stateTimelineBox } = box;
  const [showTimeline, setShowTimeline] = useState(false);

  return (
    <div className="hs-table-part">
      {(legendBox || stateTimelineBox) && (
        <div className="hs-table-toolbar">
          {stateTimelineBox && (
            <Button onClick={() => setShowTimeline(prev => !prev)}>
              {showTimeline ? "Table" : "Timeline"}
            </Button>
          )}
          {legendBox && !showTimeline && <LegendPart box={legendBox} tabName="" />}
        </div>
      )}
      {showTimeline && stateTimelineBox
        ? <StateTimelinePart box={stateTimelineBox} />
        : <TablePart box={box} url={url} />
      }
    </div>
  );
};

export default HsTablePart;
