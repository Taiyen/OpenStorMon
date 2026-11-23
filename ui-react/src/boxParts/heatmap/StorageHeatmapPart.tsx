import { StorageHeatmapBox, StorageHeatmapItem, StorageHeatmapItemMetric, StorageHeatmapTier } from "@dto/pageResponse.dto";
import { Button, Drawer, Tooltip, Typography } from "antd";
import { FC, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import useSharedInterval from "src/hook/useSharedInterval";
import { reloadPage } from "src/util/reloadPage";
import { ColorUtil } from "src/util/ColorUtil";
import HeatmapTableChildren from '../../content/configuration/heatmapTiers/components/HeatmapTierTableChildren/HeatmapTierTableChildren';
import { GLOB } from "../../util/Glob";
import { BoxPart } from "../BoxPart";
import './storageHeatmap.less';

const { Text } = Typography;

class StorageHeatmapProps extends StorageHeatmapTier {
  title: string;
}

const MAX_ITEMS_IN_ROW = 30;

const StorageHeatmapSingle: FC<StorageHeatmapProps> = props => {

  const navigate = useNavigate();

  const tbl = useMemo(() => {

    const items = props.items;
    const matrix: StorageHeatmapItem[][] = [];
    for (let i = 0; i < items.length; i += MAX_ITEMS_IN_ROW) {
      const row = items.slice(i, i + MAX_ITEMS_IN_ROW);
      matrix.push(row);
    }

    return matrix;
  }, []);

  return <div className="xm-storage-heatmap-single">
    <div style={{ minWidth: 400 }}>
      <h4>{props.title}</h4>
      <table style={{ margin: 'auto' }}>
        <tbody>
          {tbl.map((row, index) => <tr key={index}>
            {row.map((cell, idx) => <Tooltip key={cell.item_id} classNames={{ root: "xm-heatmap-tip" }}
              mouseLeaveDelay={0}
              title={<div>
                {tipLine(cell.write)}
                {tipLine(cell.read)}
                {tipLine(cell.total)}
              </div>}>
              <td key={cell.item_id}
                style={{
                  background: cell.write && cell.read ?
                    `linear-gradient(45deg, ${cell.read.color ?? ColorUtil.NO_DATA_COLOR} 0 50%, ${cell.write.color ?? ColorUtil.NO_DATA_COLOR} 50% 100%)`
                    : cell.total?.color || cell.read?.color || cell.write?.color
                }}
                onClick={e => navigate(GLOB.menuService.getRouteLink(cell.url))}
              />
            </Tooltip>)}
          </tr>)}
        </tbody>
      </table>
    </div>
  </div>;
};

function tipLine(metric: StorageHeatmapItemMetric) {
  return metric ? <div className="xm-heatmap-tip-line">
    <span className="xm-heatmap-tip-text">{metric.line ?? 'No data'}</span>
    <span className="xm-heatmap-tip-square" style={{ background: metric.color ?? ColorUtil.NO_DATA_COLOR }} />
  </div>
    : null;
}

const StorageHeatmapPart: FC<BoxPart<StorageHeatmapBox>> = (props) => {

  const { tabName } = props;

  const textFromTab = tabName === 'Pool' ? 'Pools' : 'Volumes';

  const [drawerOpen, setDrawerOpen] = useState(false);

  useSharedInterval(reloadPage);

  return <div className="xm-storage-heatmap-box text-center">
    <Drawer title="Mapped colors legend" open={drawerOpen} onClose={e => setDrawerOpen(false)}>
      {Object.entries(props.box.tiers).map(([key, tier]) => <div key={key} className="xm-storage-heatmap-legend">
        <h4 className="text-center">{key}</h4>
        <HeatmapTableChildren record={tier} />
      </div>)}
    </Drawer>
    <Text type="secondary">{`Note: ${textFromTab} below the Tier IOPS limit are not considered`}</Text>
    <br />
    <Text type="secondary">Check Settings &#10145; Storage Tier &#10145; Tiers.</Text>
    <br />
    <Button style={{ position: 'absolute', top: 5, right: 5 }} onClick={e => setDrawerOpen(true)}>Color map</Button>
    {Object.entries(props.box.tiers).map(([key, tier]) => <StorageHeatmapSingle key={key} title={key} {...tier}></StorageHeatmapSingle>)
    }
  </div>;
};

export default StorageHeatmapPart;