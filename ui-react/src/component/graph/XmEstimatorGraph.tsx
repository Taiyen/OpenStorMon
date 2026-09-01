import { EstimatorGraph as EsGra, EstimatorGraphBox, EstimatorMultipliedMetric, Metric } from '@dto/pageResponse.dto';
import { UnitUtil } from '@dto/util/UnitUtil';
import { ColorMap } from '@parts/graph/AbstractGraphPart';
import { MenuProps, Modal } from 'antd';
import { ItemType } from "antd/es/menu/interface";
import { Config, Datum, PlotData, PlotRelayoutEvent } from 'plotly.js';
import React, { FC, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FaExpand } from 'react-icons/fa';
import Plot from 'react-plotly.js';
import { useResizeDetector } from 'react-resize-detector';
import { ColorUtil } from 'src/util/ColorUtil';
import { ThemeUtil } from 'src/util/ThemeUtil';
import { GridScope } from '../grid/Grid';
import { XmSpinner } from '../spinner/XmSpinner';
import './graph.less';
import { GraphBtns } from './GraphBtns';
import { GraphPlotUtil } from './GraphPlotUtil';
import { colorSquare, ColorSquareParams } from './GraphTable';
import { createPlotlyLayout, GraphType, KTM, LayoutProps, PlotCmp, PropsKTM } from './GraphTypes';

interface EstimatorGraphProps {
  box: EstimatorGraphBox;
  type: GraphType;
  tabName: string;
}

interface EstimatorKTMProps extends PropsKTM, EstimatorMultipliedMetric {
}

export const XmEstimatorGraph: React.FC<EstimatorGraphProps> = (props) => {
  const { box, type } = props;
  const graph = box.graph;
  const [gs] = useState(() => new GridScope<KTM<EstimatorKTMProps>>());
  const [state] = useState<{ updateTimeout: number; colorMap: Record<string, string>; }>({ updateTimeout: 0, colorMap: {} });
  const [modalFullscreenVisible, setModalFullscreenVisible] = useState(false);
  const [data, setData] = useState<Partial<PlotData>[]>([]);
  const [tableDataSource, setTableDataSource] = useState<KTM[]>([]);
  const [tableDataTarget, setTableDataTarget] = useState<KTM[]>([]);
  const [tableDataLimit, setTableDataLimit] = useState<KTM[]>([]);
  const [plotVisible, setPlotVisible] = useState(true);
  const initialized = useRef(false);
  const plotlyRef = useRef<PlotCmp>();
  const maxVal = useRef(0);

  const [propsFS, setPropsFS] = useState(props);

  const [dropdownItems] = useState<MenuProps>(() => {
    const items: ItemType[] = [];

    if (type === GraphType.regular) {
      items.push({
        key: 'fullscreen',
        icon: <FaExpand />,
        title: 'Fullscreen',
        onClick: () => openFullscreen()
      });
    };

    return { items };
  });

  const [config] = useState(() => {

    const cfg: Partial<Config> = {
      displaylogo: false, autosizable: true, responsive: true, displayModeBar: true,
      modeBarButtons: [[]],
    };

    return cfg;
  });

  const [metricLimit] = useState<Metric>(() => ({ ...graph.sourceLoad.metrics[0].metric, metric: 'cpuLimit', label: 'Limit', color: ThemeUtil.getColor('black'), type: 'line', stacked: false }));

  const layoutProps = useMemo<LayoutProps>(() => ({
    ...props, box: {
      ...props.box,
      metrics: getMetrics()
    }
  }), [props]);

  const layout = useMemo(() => {
    const pl = createPlotlyLayout(layoutProps);
    pl.xaxis.fixedrange = true;
    pl.yaxis.fixedrange = true;
    pl.yaxis.title = { text: graph.targetMetricName };

    return pl;
  }, [props]);

  const onResize = useCallback(() => {
    if (!plotlyRef.current?.el?._fullData?.length)
      return;
    if (!plotlyRef.current?.resizeHandler) return;
    plotlyRef.current?.resizeHandler();
  }, []);
  const { ref } = useResizeDetector<HTMLDivElement>({ onResize, skipOnMount: true, refreshMode: 'debounce' });

  useEffect(() => {
    updateData();
  }, [props]);

  function getMetrics() {
    return [...[graph.sourceLoad, graph.targetLoad].filter(e => e).flatMap(egg => egg.metrics.flatMap(emm => emm.metric)), metricLimit];
  }

  function openFullscreen() {
    setPropsFS({
      ...props,
      box: { ...box, },
      type: GraphType.modal,
    });
    setModalFullscreenVisible(true);
  }

  function createPlotData(emm: EstimatorMultipliedMetric, tableData: Record<string, KTM<EstimatorKTMProps>>) {
    const pd: Partial<PlotData> = {};
    const y: number[] = [];
    const x: string[] = [];

    for (const key in emm.timeseries) {
      y.push(emm.timeseries[key]);
      x.push(key);
    }

    pd.x = x;
    pd.y = y;
    pd.type = 'scatter';

    pd.line = {};

    const name = emm.label;
    const metricObj = emm.metric;
    const uid: string = emm.item_id;

    pd.name = name;

    if (metricObj?.color) {
      pd.line.color = metricObj.color;
    }
    else if (state.colorMap) {
      pd.line.color = state.colorMap[uid];
    }

    pd.meta = { uid, name, itemName: emm.label, metric: metricObj?.label };
    GraphPlotUtil.assignHoverTemplate(pd, layout.hovermode);

    pd.visible = pd.meta['display'] !== false || 'legendonly';

    pd.line.width = 1;

    if (metricObj.stacked) {
      //pd.fill = 'tonexty';
      pd.stackgroup = metricObj.metric;
    }

    if (metricObj.type === 'area' && !metricObj.stacked) {
      const gapsY: Datum[] = [];
      const gapsX: Datum[] = [];
      pd.y.forEach((value, index) => {
        if (value === null) {
          // start gap
          if (index > 0 && pd.y[index - 1] !== null) {
            gapsY.push(0);
            gapsX.push(pd.x[index - 1] as number + 1);
          }
          // end gap
          if (index < pd.y.length - 1 && pd.y[index + 1] !== null) {
            gapsY.push(value);
            gapsX.push(pd.x[index] as Datum);

            // area gap must be surrounded by 0 otherwise it continues to next value
            // single value spikes in stacked graph should not have this
            gapsY.push(0);
            gapsX.push(pd.x[index + 1] as number - 1);
            return;
          }
        }
        gapsY.push(value);
        gapsX.push(pd.x[index] as Datum);
      });
      pd.y = gapsY;
      pd.x = gapsX;
    }

    const isBi = UnitUtil.isBiUnit(metricObj?.unit);
    pd.customdata = pd.y.map(y => y == null ? null : UnitUtil.formatSI(Math.abs(y as number), 2, isBi, metricObj));

    let ktm = tableData[uid];
    if (!ktm) {
      ktm = new KTM();
      tableData[uid] = ktm;
      ktm.key = uid;
      ktm.name = name;
      ktm.metric = metricObj.metric;
      ktm.uid = uid;
      ktm.props = emm;
    }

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

    assignColors([...graph.sourceLoad.metrics, ...(graph.targetLoad?.metrics || [])].map(emm => emm.item_id), colorMap);
    state.colorMap = colorMap.colorPalette;

    const plotData: Partial<PlotData>[] = [];
    const tableDataSource: Record<string, KTM<EstimatorKTMProps>> = {};

    for (const emm of graph.sourceLoad.metrics) {
      const pd = createPlotData(emm, tableDataSource);
      plotData.push(pd);
    }

    const tableDataTarget: Record<string, KTM<EstimatorKTMProps>> = {};

    if (graph.targetLoad)
      for (const emm of graph.targetLoad.metrics) {
        const pd = createPlotData(emm, tableDataTarget);
        plotData.push(pd);
      }

    const tableDataLimit: Record<string, KTM<EstimatorKTMProps>> = {};
    if (graph.extraProps) {
      for (const ep of graph.extraProps) {

        const pd = createPlotData({
          fix: null, max: null, metric: metricLimit,
          avg: ep.value, smt: ep.smt,
          item_id: ep.label, label: ep.label,
          //TODO: timezone not matching with timeseries vs. dataRange
          timeseries: {
            [new Date(graph.dateRange.start * 1000).toISOString()]: ep.value,
            [new Date((graph.dateRange.start + graph.dateRange.end) / 2 * 1000).toISOString()]: ep.value,
            [new Date(graph.dateRange.end * 1000).toISOString()]: ep.value
          }
        }, tableDataLimit);

        pd.mode = 'lines';
        plotData.push(pd);
      }
    }

    const sourceTbl = Object.values(tableDataSource);
    const targetTbl = Object.values(tableDataTarget);
    const limitTbl = Object.values(tableDataLimit);

    maxVal.current = plotData.map(pd => (pd.y as number[]).reduce((prev, cur) => Math.max(prev, cur), 0)).reduce((prev, cur) => Math.max(prev, cur), 0);
    GraphPlotUtil.assignTickFormat([...sourceTbl, ...targetTbl, ...limitTbl], plotData, layoutProps, layout, maxVal.current);
    setData(plotData);
    setTableDataSource(sourceTbl);
    setTableDataTarget(targetTbl);
    setTableDataLimit(limitTbl);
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

  function refreshHoverMode() {
    data.forEach(pd => GraphPlotUtil.assignHoverTemplate(pd, layout.hovermode));
    setData(prev => [...prev]);
  }

  const svgContainerEl = ref.current?.querySelector('.svg-container');

  return (
    <>
      <div ref={ref} className="xm-graph">

        {plotVisible ? <>
          {
            type !== GraphType.dashboard && svgContainerEl &&
            // for tooltip z-index
            createPortal(<GraphBtns dropdownItems={dropdownItems} layout={layout} refresh={refreshHoverMode}
              modebarBtns={config.modeBarButtons as [][]} />, svgContainerEl)
          }
          <Plot ref={r => plotlyRef.current = r as PlotCmp}
            onInitialized={() => initialized.current = true}
            className={`xm-plotly js-plotly-plot`}
            data={data} layout={{ ...layout }} onRelayout={onRelayout}
            useResizeHandler={true} config={config} />
        </>
          : <div style={{ height: layout.height }}><XmSpinner /></div>}

        <LoadGrid key='graph-grid-source'
          tableData={tableDataSource}
          title={graph.sourceLoad.headerLabel}
          graph={graph}
          colorParams={{
            data, tableData: tableDataSource, setData, setTableData: setTableDataSource, plotlyRef: plotlyRef.current, tblState: state, metricsCount: tableDataSource.length, setPlotVisible,
            assignTickFormat: (tblData, plotData?) => GraphPlotUtil.assignTickFormat(tblData, plotData || data, layoutProps, layout, maxVal.current)
          }} />;


        {graph.targetLoad && <LoadGrid key='graph-grid-target'
          tableData={tableDataTarget}
          title={graph.targetLoad.headerLabel}
          graph={graph}
          colorParams={{
            data, tableData: tableDataTarget, setData, setTableData: setTableDataTarget, plotlyRef: plotlyRef.current, tblState: state, metricsCount: tableDataTarget.length, setPlotVisible,
            assignTickFormat: (tblData, plotData?) => GraphPlotUtil.assignTickFormat(tblData, plotData || data, layoutProps, layout, maxVal.current)
          }} />}


        <gs.Grid
          key='graph-grid-limit'
          dataSource={tableDataLimit}
          scroll={{ y: '140px' }}
          pagination={false}
          bordered={true}
          title={() => <strong>Target Server CPU limit</strong>}
        >
          {[
            <gs.Col key={'metriColor'} className='square-td' render={(value, record) => {
              return colorSquare(record, undefined, {
                data, tableData: tableDataLimit, setData, setTableData: setTableDataLimit, plotlyRef: plotlyRef.current, tblState: state, metricsCount: tableDataLimit.length, setPlotVisible,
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

            <gs.Col
              key='met'
              title={graph.targetMetricName}
              width="12em"
              dataIndex={['props', 'avg']}
            />,

            <gs.Col
              key='smt'
              title="SMT"
              width="12em"
              dataIndex={['props', 'smt']}
            />,


          ].filter(c => c)}
        </gs.Grid>

      </div>

      {type !== GraphType.modal &&
        <Modal centered open={modalFullscreenVisible} onCancel={() => setModalFullscreenVisible(false)} title="CPU Workload Estimator"
          destroyOnHidden={true} closable={false} footer={null} width="90%">
          <XmEstimatorGraph {...propsFS} />
        </Modal>}
    </>
  );
};

interface LoadGridProps {
  tableData: KTM<EstimatorKTMProps>[];
  title: string;
  colorParams: ColorSquareParams;
  graph: EsGra;
}

const LoadGrid: FC<LoadGridProps> = ({ tableData, title, colorParams, graph: { targetMetricName, ...graph }, ...props }) => {
  const [gs] = useState(() => new GridScope<KTM<EstimatorKTMProps>>());

  return <gs.Grid
    key='graph-grid'
    dataSource={tableData}
    scroll={{ y: '140px' }}
    pagination={false}
    bordered={true}
    title={() => <strong>{title}</strong>}
  >
    {[
      <gs.Col key={'metriColor'} className='square-td' render={(value, record) => {
        return colorSquare(record, undefined, colorParams);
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

      <gs.Col
        key="parent"
        className="xm-td-ellipsis"
        title="Server"
        dataIndex={['props', 'parentLabel']}
        width="25em"
        render={(value, record) => {
          return <div className='xm-ellipsis'><div>{value}</div></div>;
        }}
      />,

      <gs.Col
        key='avg'
        title={`Avg [${targetMetricName}]`}
        width="6em"
        dataIndex={['props', 'avg']}
        render={(value: number, record) => value?.toFixed(graph.sourceLoad.metrics[0].metric.defaultPrecision || 2)}
      />,

      <gs.Col
        key='max'
        title={`Max [${targetMetricName}]`}
        width="6em"
        dataIndex={['props', 'max']}
        render={(value: number, record) => value?.toFixed(graph.sourceLoad.metrics[0].metric.defaultPrecision || 2)}
      />,

      <gs.Col
        key='smt'
        title="SMT"
        width="6em"
        dataIndex={['props', 'smt']}
      />,

    ].filter(c => c)}
  </gs.Grid>;
};