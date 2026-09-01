import { FaShare } from "react-icons/fa";
import { Link } from "react-router-dom";
import { GraphRangeState } from "../../../component/graph/GraphPlotUtil";
import { GraphType } from "../../../component/graph/GraphTypes";
import { XmGraph } from "../../../component/graph/XmGraph";
import { GLOB } from "../../../util/Glob";
import { DashboardItemTable } from "../DashboardItemTable";
import { getStart, GraphRef, GroupRef, ItemRef, TableRef } from "../dashboardTypes";
import "./DashboardPartMobile.less";

interface DashboardPartMobileProps {
  groups: GroupRef[];
  durations: GraphRangeState;
}

const DashboardItemHeader = ({ item }: { item: ItemRef; }) => {
  return <div className="header">
    <span>{ItemRef.isGraph(item) || ItemRef.isMultiGraph(item) ? item.graphLabel || item.label : item.label}</span>
    {item.url && (
      <Link className="link" title="Jump to related page" to={GLOB.menuService.getRouteLink(item.url, item.tab, item.subtab)}><FaShare /></Link>
    )}
  </div>;
};

const DashboardGraphItem = ({ item, durations }: { item: GraphRef, durations: GraphRangeState; }) => {
  return <div className="graph">
    <DashboardItemHeader item={item} />
    <XmGraph box={item} end={item.interval === 'day' ? durations.endShort : durations.endLong} start={getStart(item.interval, durations)}
      type={GraphType.dashboard} filename={item.graphLabel} interval={item.interval} title={item.graphLabel} />
  </div>;
};

const DashboardMultiGraphItem = ({ item, durations }: { item: GraphRef, durations: GraphRangeState; }) => {
  return <div className="graph">
    <DashboardItemHeader item={item} />
    {item.uuids.map(uid =>
      <XmGraph key={uid} box={{ ...item, uuids: [uid] }} end={item.interval === 'day' ? durations.endShort : durations.endLong}
        start={getStart(item.interval, durations)} type={GraphType.dashboard} interval={item.interval} />
    )}
  </div>;
};

const DashboardTableItem = ({ item }: { item: TableRef; }) => {
  return <div className="table">
    <DashboardItemHeader item={item} />
    <DashboardItemTable {...item} />
  </div>;
};

const DashboardPartMobile = ({ groups, durations }: DashboardPartMobileProps) => {
  return (
    <div className="dashboard-part-mobile">
      {groups.map((group, groupIndex) =>
        <div className="group" key={groupIndex}>
          <span className="label">{group.label}</span>
          <div className="items">
            {group.items.map((item, index) =>
              ItemRef.isGraph(item)
                ? <DashboardGraphItem key={index} item={item} durations={durations} />
                : ItemRef.isMultiGraph(item) ? <DashboardMultiGraphItem key={index} item={item} durations={durations} />
                  : <DashboardTableItem key={index} item={item as TableRef} />
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default DashboardPartMobile;