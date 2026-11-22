import { HeatmapBox, IHeatmap } from "@dto/pageResponse.dto";
import type { Layout, HeatmapData, PlotMouseEvent } from "plotly.js";
import { FC, useState } from "react";
import { NavigateFunction, useNavigate } from "react-router";
import useSharedInterval from "src/hook/useSharedInterval";
import { ColorUtil } from "src/util/ColorUtil";
import { reloadPage } from "src/util/reloadPage";
import { TextUtil } from "src/util/TextUtil";
import { ThemeUtil } from "src/util/ThemeUtil";
import { Log } from '../../service/log.service';
import { GLOB } from "../../util/Glob";
import { BoxPart } from "../BoxPart";

import Plot from "../../PlotlyFactory";

const X_MAX_CELLS = 50;
const Y_PX_CELL = 20;
const OPTIMAL_WIDTH = 1900;

interface HeatmapProps extends IHeatmap {
  tabName: string;
}

interface HeatmapItem {
  value: number;
  label: string;
  url: string;
}

class HeatmapUtil {

  readonly itemsInRow: number;
  readonly height: number;
  readonly z: number[][] = [];
  readonly text = [];
  private readonly items: HeatmapItem[];

  constructor(allItems: HeatmapItem[], minHeigh = 200) {
    this.items = allItems;
    if (!allItems?.length) return;
    // document width is just approx, should use element width?
    this.itemsInRow = Math.ceil(allItems.length < X_MAX_CELLS * 2 ? Math.sqrt(allItems.length) : Math.min(X_MAX_CELLS, X_MAX_CELLS / OPTIMAL_WIDTH * document.body.offsetWidth));
    this.height = Math.max(minHeigh, Math.ceil(allItems.length / this.itemsInRow) * Y_PX_CELL + 150);

    for (let i = 0; i < allItems.length; i += this.itemsInRow) {
      const items = allItems.slice(i, i + this.itemsInRow);
      this.z.push(items.map(item => item.value ?? NaN));
      this.text.push(items.map(item => item.label));
    }
  }

  navClick(event: Readonly<PlotMouseEvent>, navigate: NavigateFunction) {
    if (!event?.points?.length) {
      Log.warn(TextUtil.formatJSON(event));
      return;
    }
    const point = event.points[0];
    const item = this.items[(point.y as number) * this.itemsInRow + (point.x as number)];
    if (!item?.url) {
      Log.warn(TextUtil.formatJSON(event));
      return;
    }
    navigate(GLOB.menuService.getRouteLink(item.url));
  }
}

const HeatmapSingle: FC<HeatmapProps> = (props) => {

  const [heatUtil] = useState(() => new HeatmapUtil(props.items.map(i => ({ value: i.percent, label: i.label, url: i.url }))));

  const [layout] = useState<Partial<Layout>>({
    autosize: true,
    font: { color: ThemeUtil.getColor() },
    height: heatUtil.height,
    margin: { t: 40, b: 40 },
    paper_bgcolor: '#0000',
    plot_bgcolor: '#0000',
    title: {
      text: props.label,
    },
    yaxis: {
      visible: false,
      scaleanchor: 'x',
      fixedrange: true,
      autorange: 'reversed'
    },
    xaxis: {
      visible: false,
      fixedrange: true,
    },
  });

  const [data] = useState<Partial<HeatmapData>[]>(() => {
    return [{
      type: 'heatmap',
      colorscale: ColorUtil.getColorScale(),
      xgap: 1, ygap: 1,
      zmax: 100, zmin: 0, z: heatUtil.z,
      text: heatUtil.text,
      hovertemplate: '%{text} : %{z:.1f}% <extra></extra>',
      hoverongaps: false,
      colorbar: {
        len: Math.min(1, (document.body.offsetHeight - 110) / heatUtil.height),
        yanchor: "top",
        y: 1
      }
    }, {
      type: 'heatmap',
      colorscale: [[0, ColorUtil.NO_DATA_COLOR]],
      xgap: 1, ygap: 1,
      zmax: 0, zmin: 0, z: heatUtil.z.map(row => row.map(n => isNaN(n) ? 0 : NaN)),
      text: heatUtil.text,
      hovertemplate: '%{text} : no data <extra></extra>',
      hoverongaps: false,
      showscale: false
    }];
  });

  const navigate = useNavigate();

  return <Plot data={data} layout={layout} config={{
    displaylogo: false,
    showSendToCloud: false,
    modeBarButtonsToRemove: ['resetScale2d', 'autoScale2d', 'zoom2d', 'zoomIn2d', 'zoomOut2d', 'pan2d', 'toImage'],
    toImageButtonOptions: { filename: `${GLOB.selectedType}_${GLOB.selectedItem.titleText}_${props.tabName}_${props.metric}`.replaceAll(' ', '-').replaceAll('/', '') }
  }} onClick={e => heatUtil.navClick(e, navigate)} style={{ width: '90%', height: heatUtil.height }} useResizeHandler={true}
  />;
};

const HeatmapPart: FC<BoxPart<HeatmapBox>> = (props) => {

  useSharedInterval(reloadPage);

  return <div className="xm-heatmap-box text-center">
    {props.box?.metrics?.map(m => <HeatmapSingle key={m.metric} tabName={props.tabName} {...m}></HeatmapSingle>)}
  </div>;
};

export default HeatmapPart;