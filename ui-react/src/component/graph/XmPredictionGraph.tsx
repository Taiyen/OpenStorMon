import { Metric, PredictionGraphBox } from '@dto/pageResponse.dto';
import { PredictionDTO, PredictionModel, TimeseriesItem } from '@dto/timeseriesResponse.dto';
import { DateUtil } from '@dto/util/DateUtil';
import { UnitUtil } from '@dto/util/UnitUtil';
import { ColorMap } from '@parts/graph/AbstractGraphPart';
import { MenuProps, Modal } from 'antd';
import { ItemType } from 'antd/es/menu/interface';
import { CompareFn } from 'antd/es/table/interface';
import { Config, Layout, ModeBarButton, PlotData, PlotRelayoutEvent } from 'plotly.js';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FaExpand } from 'react-icons/fa';
import Plot from 'react-plotly.js';
import { useResizeDetector } from 'react-resize-detector';
import { MenuNode } from 'src/model/MenuNode';
import { ColorUtil } from 'src/util/ColorUtil';
import { GLOB } from 'src/util/Glob';
import { TextUtil } from 'src/util/TextUtil';
import { GridScope } from '../grid/Grid';
import { XmHelp } from '../help/XmHelp';
import { XmSpinner } from '../spinner/XmSpinner';
import './graph.less';
import { GraphBtns } from './GraphBtns';
import { GraphPlotUtil } from './GraphPlotUtil';
import { colorSquare } from './GraphTable';
import { GraphType, KTM, LayoutProps, PlotCmp, PropsKTM, createPlotlyLayout } from './GraphTypes';

function getFullScreenTitle(props: XmPredictionGraphProps, graphName: string) {
  if (props.type === GraphType.dashboard)
    return graphName;

  const path = MenuNode.getParentNodes(GLOB.selectedItem).map(mn => mn.titleText);
  path.shift();
  path.push(props.tabName, graphName);
  return path.join(' : ');
}

interface XmPredictionGraphProps extends PredictionDTO {
  box: PredictionGraphBox;
  type: GraphType;
  tabName: string;
}

interface PredKTMProps extends PropsKTM {
  real: boolean;
  visible: boolean | "legendonly";
  meta: Record<string, unknown>;
}

function predSorter(key: string): CompareFn<KTM<PredKTMProps>> {
  return function ktmCompare(a, b) {
    if (a.props.real || b.props.real) return 0;
    return GLOB.naturalSort(a.props.meta[key], b.props.meta[key]);
  };
};

export const XmPredictionGraph: React.FC<XmPredictionGraphProps> = (props) => {
  const [gs] = useState(() => new GridScope<KTM<PredKTMProps>>());
  const [state] = useState<{ updateTimeout: number; colorMap: Record<string, string>; }>({ updateTimeout: 0, colorMap: {} });
  const [modalFullscreenVisible, setModalFullscreenVisible] = useState(false);
  const [data, setData] = useState<Partial<PlotData>[]>([]);
  const [tableData, setTableData] = useState<KTM<PredKTMProps>[]>([]);
  const [plotVisible, setPlotVisible] = useState(true);
  const maxVal = useRef(0);
  const plotlyRef = useRef<PlotCmp>();

  const [onClick] = useState(() => {
    let handler: React.MouseEventHandler<HTMLDivElement>;
    if (props.type === GraphType.dashboard) {
      handler = (event) => {
        setModalFullscreenVisible(true);
      };
    }
    return handler;
  });

  const [dropdownItems] = useState<MenuProps>(() => {
    const items: ItemType[] = [];

    if (props.type === GraphType.regular) {
      items.push({
        key: 'fullscreen',
        icon: <FaExpand />,
        title: 'Fullscreen',
        onClick: e => setModalFullscreenVisible(true)
      });
    };

    return { items };
  });

  const [config] = useState(() => {
    const modeBarButtonsToAdd: ModeBarButton[] = [];

    const cfg: Partial<Config> = {
      displaylogo: false, autosizable: true, responsive: true, displayModeBar: true,
      modeBarButtons: [['resetScale2d'], modeBarButtonsToAdd],
    };
    if (props.type === GraphType.dashboard) {
      cfg.displayModeBar = false;
    }
    return cfg;
  });

  const [layoutProps] = useState<LayoutProps>(() => ({ ...props, box: { ...props.box, metrics: [props.box.metric] } }));

  const [layout] = useState<Partial<Layout>>(() => {
    const l = createPlotlyLayout(layoutProps);
    l.xaxis.fixedrange = true;
    l.height = 300;
    l.yaxis.rangemode = 'nonnegative';
    return l;
  });

  const onResize = useCallback(() => {
    if (!plotlyRef.current?.el?._fullData?.length)
      return;
    if (!plotlyRef.current?.resizeHandler) return;
    plotlyRef.current?.resizeHandler();
  }, [plotlyRef.current]);
  const { ref } = useResizeDetector<HTMLDivElement>({ onResize, skipOnMount: true });

  useEffect(() => {
    if (Object.keys(props.real).length || Object.keys(props.models).length)
      updateData();
    return () => {
      window.clearTimeout(state.updateTimeout);
    };
  }, []);

  function createPlotData(item: TimeseriesItem | PredictionModel, metric: string, tableData: Record<string, KTM<PredKTMProps>>) {
    const pd: Partial<PlotData> = {};
    const y: number[] = [];
    const x: number[] = [];

    if (item) {
      for (const key in item.timeseries) {
        y.push(item.timeseries[key]);
      }
    }

    const meta = item.metadata;
    const datumEnd = meta.end * 1000 + DateUtil.OFFSET;
    const datumStart = meta.start * 1000 + DateUtil.OFFSET;
    const datumIncrement = meta.interval * 1000 * 60;
    for (let datum = datumStart; datum <= datumEnd; datum += datumIncrement) {
      x.push(datum);
    }
    pd.x = x;
    pd.y = y;
    pd.type = 'scatter';

    pd.line = {};

    let name: string;

    const metricObj = [props.box.metric, ...props.box.other_metrics].find(m => m.metric === metric);
    const uid: string = name = meta['label'] || metricObj?.label || metric;
    const otherName = GraphPlotUtil.SINGLE_ITEM;

    pd.name = name;

    if (metricObj?.color) {
      pd.line.color = metricObj.color;
    }
    else if (state.colorMap) {
      pd.line.color = state.colorMap[metric];
    }

    pd.meta = { uid, itemName: item?.metadata?.['name'] || meta['label'], metric: metricObj?.label || metric };
    GraphPlotUtil.assignHoverTemplate(pd, layout.hovermode);

    pd.visible = meta['display'] !== false || 'legendonly';

    pd.line.width = 1;

    const metro = metricObj || props.box.metric;
    const isBi = UnitUtil.isBiUnit(metro?.unit);
    pd.customdata = pd.y.map(y => y == null ? null : UnitUtil.formatSI(Math.abs(y as number), 2, isBi, metro));

    let ktm = tableData[uid];
    if (!ktm) {
      ktm = new KTM();
      tableData[uid] = ktm;
      ktm.key = metric;
      ktm.name = name;
      ktm.metric = metric;
      ktm.uid = uid;
      ktm.props = {
        visible: pd.visible,
        meta: {}
      };
      for (const pm of props.box.metadata) {
        ktm.props.meta[pm.key] = meta[pm.key];
      }
    }

    // compute metadata
    const rendered: Record<string, string | number> = {};
    if (item) {
      ktm.data[otherName] = { ...item.metadata, name: meta['name'] || meta['label'] };
    }

    ktm.rendered[otherName] = rendered;

    return pd;
  }

  function isUniqueColor(color: string, colorMap: ColorMap) {
    if (colorMap.colorIndex >= ColorUtil.colorPalette.length) return true;
    return !Object.values(colorMap.colorPalette).includes(color);
  }

  function assignColors(metricKeys: string[], colorMap: ColorMap) {
    for (const metric of metricKeys) {
      if (colorMap.colorPalette[metric]) continue;
      let color: string;
      do {
        color = ColorUtil.colorPalette[colorMap.colorIndex++];
      } while (!isUniqueColor(color, colorMap));

      colorMap.colorPalette[metric] = color;
    }
  }

  function updateData() {

    const colorMap = new ColorMap();

    for (const metric of [props.box.metric, ...props.box.other_metrics]) {
      if (metric.color) {
        colorMap.colorPalette[metric.metric] = metric.color;
      }
    }
    assignColors(Object.keys(props.real), colorMap);
    assignColors(Object.keys(props.models), colorMap);
    state.colorMap = colorMap.colorPalette;

    const plotData: Partial<PlotData>[] = [];
    const tableData: Record<string, KTM<PredKTMProps>> = {};

    for (const key in props.real) {
      if (Object.hasOwn(props.real, key)) {
        const tsi = props.real[key];
        plotData.push(createPlotData(tsi, key, tableData));
      }
    }

    const modelTable: Record<string, KTM<PredKTMProps>> = {};
    const sortedModels = Object.entries(props.models).sort((a, b) => a[0].includes('trend') ? 1 : -1);
    for (const model of sortedModels) {
      plotData.push(createPlotData(model[1], model[0], modelTable));
    }

    const x0 = plotData.map(pd => pd.x[0] as number).reduce((prev, current) => Math.min(prev, current), Number.MAX_SAFE_INTEGER);
    const x1 = plotData.map(pd => pd.x.slice(-1)[0] as number).reduce((prev, current) => Math.max(prev, current), 0);
    const totalTable: Record<string, KTM<PredKTMProps>> = {};
    const tsi = Object.values(props.real)[0];
    if (props.box.max && tsi) {
      const label = 'Total available';
      const metric: Metric = { ...props.box.metric, metric: 'totalcapacity', label, order: 0, stacked: false, type: 'line', color: 'black' };
      props.box.other_metrics.push(metric);
      layout.yaxis.range = [0, props.box.max * 1.3];
      const start = x0 / 1000;
      const end = x1 / 1000;
      const pd = createPlotData({
        metadata: { ...tsi.metadata, display: true, label, name: 'Max value', interval: (end - start) / 60 / 2 - 1, metric: metric.metric, start, end, description: null },
        timeseries: [props.box.max, props.box.max, props.box.max]
      }, metric.metric, totalTable);
      pd.mode = 'lines';
      plotData.push(pd);
    }

    const realTable = [...Object.values(tableData), ...Object.values(totalTable)];
    for (const row of realTable) {
      row.props.real = true;
    }
    const tdKtm = realTable.slice(-1);
    if (tdKtm.length)
      tdKtm[0].props.separator = true;

    layout.shapes = [];
    if (props.box.lowerMax)
      layout.shapes.push({
        type: 'line',
        y0: props.box.lowerMax,
        y1: props.box.lowerMax,
        x0, x1,
        line: {
          width: 1, dash: 'dash'
        },
      });

    const sortedTable = [...realTable, ...Object.values(modelTable).sort((a, b) => a.props.visible ? 1 : -1)];

    maxVal.current = Math.max(props.box.max, plotData.map(pd => (pd.y as number[]).reduce((prev, cur) => Math.max(prev, cur), 0)).reduce((prev, cur) => Math.max(prev, cur), 0));
    GraphPlotUtil.assignTickFormat(sortedTable, plotData, layoutProps, layout, maxVal.current);
    setData(plotData);
    setTableData(sortedTable);
  }

  function onRelayout(event: Readonly<PlotRelayoutEvent>) {
    if (event.autosize) return;

    if (event.hovermode) {
      const mode = event.hovermode;
      layout.hovermode = mode;
      data.forEach(pd => GraphPlotUtil.assignHoverTemplate(pd, layout.hovermode));
      setData([...data]);
    }
  }

  return (
    <>
      <div ref={ref} className="xm-graph xm-prediction-graph" onClick={onClick}>

        {props.box.help && <XmHelp href={props.box.help.url} title={props.box.help.text} />}

        {props.type !== GraphType.dashboard &&
          <GraphBtns dropdownItems={dropdownItems} layout={layout} refresh={() => setData(prev => [...prev])} modebarBtns={config.modeBarButtons as [][]} />}

        {plotVisible ? <Plot ref={r => plotlyRef.current = r as PlotCmp}
          className={`xm-plotly js-plotly-plot`}
          data={data} layout={{ ...layout }} onRelayout={onRelayout}
          useResizeHandler={true} config={config} />
          : <div style={{ height: layout.height }}><XmSpinner /></div>}

        {props.type === GraphType.dashboard ? null
          : <gs.Grid
            key='graph-grid'
            dataSource={tableData}
            rowClassName={(record) => record.props.separator ? 'xm-tr-separator' : ''}
            scroll={{ y: '140px' }}
            pagination={false}
            bordered={true}
          >
            {[
              <gs.Col key={'metriColor'} className='square-td' render={(value, record) => {
                return colorSquare(record, undefined, {
                  data, tableData, setData, setTableData, plotlyRef: plotlyRef.current, tblState: state, metricsCount: tableData.length, setPlotVisible,
                  assignTickFormat: (tblData, plotData?) => GraphPlotUtil.assignTickFormat(tblData, plotData || data, layoutProps, layout, maxVal.current)
                });
              }} />,

              <gs.Col
                key={'name'}
                className="xm-td-ellipsis"
                title="Name"
                dataIndex="name"
                render={(value, record) => {
                  return <div className='xm-ellipsis'><div>{value}</div></div>;
                }}
              />,

              ...props.box.metadata.map(pm => <gs.Col key={pm.key}
                //className={pm.number ? '' : "xm-td-ellipsis"}
                title={pm.label}
                dataIndex={['props', 'meta', pm.key]}
                align={pm.number ? 'right' : undefined}
                sorter={predSorter(pm.key)}
                minWidth={TextUtil.measureText(pm.label, 'max-content', ref.current?.querySelector('th') || ref.current) * 0.9 + GridScope.TH_PADDING_WIDTH}
              />),

            ].filter(c => c)}
          </gs.Grid>
        }

      </div>

      {props.type !== GraphType.modal &&
        <Modal centered open={modalFullscreenVisible} onCancel={() => setModalFullscreenVisible(false)} destroyOnHidden={true}
          closable={false} footer={null} width="90%">
          <XmPredictionGraph {...{
            ...props,
            box: { ...props.box, graphLabel: getFullScreenTitle(props, props.box.graphLabel) },
          }}
            type={GraphType.modal} />
        </Modal>}
    </>
  );
};
