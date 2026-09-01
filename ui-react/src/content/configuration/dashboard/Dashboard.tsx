import XmTabsSticky from "src/component/stickyTab/XmTabsSticky";
import { GLOB } from "src/util/Glob";
import GraphBuilder from "./graphBuilder/GraphBuilder";
import Grafana from "./grafana/Grafana";
import DashboardManagement from "./management/DashboardManagement";


export default function Dashboard() {
  return <XmTabsSticky
    className="xm-cfg-dashboard"
    items={[
      {
        key: 'management',
        label: 'Management',
        children: <DashboardManagement />
      },
      {
        key: 'graph-builder',
        label: 'Graph Builder',
        children: <GraphBuilder />
      },
      GLOB.userInfo.isAdmin && {
        key: 'grafana',
        label: 'Grafana',
        children: <Grafana />
      },
    ]} />;
}