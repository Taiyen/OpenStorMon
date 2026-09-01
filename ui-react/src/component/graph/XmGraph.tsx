import { GRAPH_INTERVAL } from '@const/pageResponse.constants';
import { TIMESERIES_TOP_ORDER } from '@const/timeseriesRequest.contants';
import { IMetric } from '@dto/architecture.dto';
import { ExportTimeseriesRequestDTO } from '@dto/exporter.dto';
import { Metric } from '@dto/pageResponse.dto';
import { DeletedItems, TimeseriesRequestDTO, TimeseriesRequestParams, TimeseriesTopOrder } from '@dto/timeseriesRequest.dto';
import { TimeseriesResponseDTO } from '@dto/timeseriesResponse.dto';
import { DateUtil } from '@dto/util/DateUtil';
import { MenuProps, Modal, Spin } from 'antd';
import { ItemType } from "antd/es/menu/interface";
import axios, { AxiosError, AxiosResponse } from 'axios';
import dayjs from 'dayjs';
import { Config, Fx, Icon, ModeBarButton, PlotData, PlotHoverEvent, PlotMouseEvent, PlotRelayoutEvent } from 'plotly.js';
import React, { ReactElement, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconType } from 'react-icons';
import { FaAngleDoubleDown, FaExpand, FaRegTrashAlt, FaStar } from 'react-icons/fa';
import { FaChartLine } from 'react-icons/fa6';
import { MdLineAxis } from 'react-icons/md';
import Plot from 'react-plotly.js';
import { useResizeDetector } from 'react-resize-detector';
import { useSearchParams } from 'react-router-dom';
import { IsRegroupActive } from 'src/content/basePage/BasePage';
import { API_URL } from 'src/data/Api';
import { MenuNode } from 'src/model/MenuNode';
import { Log } from 'src/service/log.service';
import { postApi } from 'src/util/apiCalls';
import { GLOB } from 'src/util/Glob';
import { ThemeUtil } from 'src/util/ThemeUtil';
import { v4 } from 'uuid';
import { useAppGlobStore } from "../../appGlobalStore";
import { saveBlobToFile } from '../apiDownloader/XmApiDownloader';
import { XmSpinner } from '../spinner/XmSpinner';
import './graph.less';
import { GraphBtns } from './GraphBtns';
import { GraphPlotUtil } from './GraphPlotUtil';
import { GraphTable } from './GraphTable';
import { GraphProps, GraphState, GraphType, KTM, PlotCmp, RegroupContext, createPlotlyLayout, createYaxis } from './GraphTypes';
import { DeletedItemsModal } from './modal/DeletedItemsModal';
import GraphDashboardSelect from './modal/GraphDashboardSelect';
import { TopItemsModal } from './modal/TopItemsModal';
import { YaxisModal } from './modal/YaxisModal';

interface IconProps {
  attr?: {
    viewBox?: string;
  };
  children?: {
    props?: {
      d?: string;
    };
  }[];
}

const X_FORMAT = `${DateUtil.DATETIME_FORMAT}:ss.SSS`;

const minZoomNotified: Record<number, boolean> = {};

/**
 * Default minimum zoom interval in ms is 1 hour
 */
const MIN_ZOOM_INTERVAL = 1000 * 60 * 60;
/**
 * Minimum zoom interval for yearly in ms is 2 days
 */
const MIN_ZOOM_INTERVAL_YEAR = 1000 * 60 * 60 * 24 * 2;

const BTN_NAME_LOAD_ALL = 'loadAll';

function getTopItems(): number {
  return GLOB.userInfo.configuration.top ?? GLOB.graphTopItems;
}

function convertIconToPlotly(iconType: IconType): Icon {
  const iconProps = (iconType(null) as ReactElement<IconProps>).props;

  const iconViewBox = iconProps.attr.viewBox.split(' ');
  return {
    name: iconType.name,
    height: parseFloat(iconViewBox[3]),
    width: parseFloat(iconViewBox[2]),
    path: iconProps.children.at(-1).props.d
  };
}

function getFullScreenTitle(props: GraphProps, graphName: string, isMobile: boolean = false) {
  if (props.type === GraphType.dashboard || isMobile)
    return graphName;

  const path = MenuNode.getParentNodes(GLOB.selectedItem).map(mn => mn.titleText);
  path.shift();
  path.push(props.common?.tabName, graphName);
  return path.join(' : ');
}

function getMaxMinYrange(metrics: Metric[], dataMax: number) {
  if (!metrics?.length) return;
  const minY = metrics.flatMap(m => m.minY).filter(m => m != null).sort((a, b) => b - a);
  if (!minY?.length) return;

  let prev = dataMax;
  for (const min of minY) {
    if (dataMax > min) {
      break;
    }
    prev = min;
  }

  return [0, prev + 1];
}

const TOGGLED_BG = '#def';

function getMaxValue(plotData: Partial<PlotData>[]) {
  return plotData.flatMap(pd => pd.y as number[]).reduce((prev, cur) => prev < cur ? cur : prev, 0);
}

function getMinValue(plotData: Partial<PlotData>[]) {
  return plotData.flatMap(pd => pd.y as number[]).reduce((prev, cur) => prev > cur ? cur : prev, 0);
}

export const XmGraph: React.FC<GraphProps> = ({ ...props }) => {
  const { box, type, common } = props;
  const [modalFullscreenVisible, setModalFullscreenVisible] = useState(false);
  const [modalOtherOpen, setModalOtherOpen] = useState(false);
  const [modalAxisOpen, setModalAxisOpen] = useState(false);
  const [modalDeletedOpen, setModalDeletedOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<Partial<PlotData>[]>([]);
  const [tableData, setTableData] = useState<KTM[]>([]);
  const [zooming, setZooming] = useState(false);
  const [plotVisible, setPlotVisible] = useState(true);
  const [responses, setResponses] = useState<AxiosResponse<TimeseriesResponseDTO>[]>([]);
  const plotID = useMemo(() => v4(), []);
  const [searchParams] = useSearchParams();
  const { hover, ...regroupedProps } = useContext(RegroupContext);
  const aborter = useRef<AbortController>();
  const dataAborter = useRef<AbortController>();
  const initialized = useRef(false);
  const isRegroupActive = useContext(IsRegroupActive);
  const isDragging = useRef(false);
  const isMobile = useAppGlobStore(s => s.isMobile);

  const [state] = useState<GraphState>(() => props.state ||
    ({
      additionalYaxis: null,
      deletedItems: undefined,
      endSec: props.end,
      hoverMode: 'closest',
      //layout: null,
      loadedItems: GraphPlotUtil.isOthersAllowed(box) ? getTopItems() : 0,
      orderBy: box.sort?.order || GLOB?.userInfo?.configuration?.graphLegendOrderBy || TIMESERIES_TOP_ORDER.avg,
      othersCount: null,
      othersTooltip: null,
      plotlyRef: null,
      sortMetric: box.sort?.metric,
      stacked: true,
      startSec: props.start,
      status: 'none',
      tableRowKeys: [],
      unitSize: '',
      uuids: null,
    }));
  const [graphUtil] = useState(() => new GraphPlotUtil(box, common, props.data, state));

  const [dashSelectTimestamp, setDashSelectTimestamp] = useState(0);

  const [propsFS, setPropsFS] = useState(props);

  const [onClick] = useState(() => {
    let handler: React.MouseEventHandler<HTMLDivElement>;
    handler = (event) => {
      if ((!isDragging.current && isMobile) || (!isMobile && props.type === GraphType.dashboard)) {
        openFullscreen();
      };
    };
    return handler;
  });

  const dropdownItems = useMemo<MenuProps>(() => {
    const items: ItemType[] = [];
    items.push({
      key: 'csv',
      label: 'CSV',
      title: 'Download CSV',
      onClick: () => {
        if (!GLOB.isValidEnterprise()) {
          Log.warn(<div style={{ width: '38em' }}>Export to CSV is available in the <strong>Enterprise Edition</strong> of XorMon.
            <br />For more information, please visit our website <a href='https://xormon.com/support-ng.php' target="_blank" rel="noopener noreferrer">https://xormon.com/support-ng.php</a></div>);
          return;
        }
        axios.post<Blob, AxiosResponse<Blob>, ExportTimeseriesRequestDTO>('/api/exporter/v1/timeseries',
          {
            start: state.startSec,
            end: state.endSec,
            uuids: graphUtil.isMetricItems() ? box.uuids : data.filter(pd => pd.visible === true).map(pd => pd.meta.uid),
            metric: graphUtil.isMetricItems() ? data.filter(pd => pd.visible === true).map(pd => pd.meta.uid) : box.metrics.map(m => m.metric),
            graphProperties: box.properties
          },
          {
            responseType: 'blob', signal: aborter.current.signal,
            params: {
              format: 'csv'
            }
          }).then(response => {
            void saveBlobToFile(response.data, getFileName() + '.csv');
          }, (reason: AxiosError) => Log.error('Failed to export plot to CSV!', reason));
      }
    });

    if (isPeakMetricAllowed()) {
      const style: React.CSSProperties = { backgroundColor: undefined };
      items.push({
        key: 'max',
        label: 'MAX',
        title: 'Toggle peak metric',
        style: style,
        onClick: () => {
          state.peakMetric = !state.peakMetric;
          if (state.peakMetric) style.backgroundColor = ThemeUtil.getBgColor(TOGGLED_BG);
          else style.backgroundColor = undefined;
          void requestData(state.startSec, state.endSec);
        }
      });
    }

    if (type === GraphType.regular && props.interval) {
      items.push({
        key: 'fullscreen',
        icon: <FaExpand />,
        title: 'Fullscreen',
        onClick: () => openFullscreen()
      });
    };

    if (GraphPlotUtil.isOthersAllowed(box)) {
      items.push({
        key: BTN_NAME_LOAD_ALL,
        icon: <FaAngleDoubleDown />,
        title: 'Load top items',
        onClick: () => setModalOtherOpen(true)
      });
    }

    if (common?.availableMetrics?.length && graphUtil.isMetricItems()) {
      items.push({
        key: 'secondyaxis',
        title: 'Additional Y-Axis',
        icon: <MdLineAxis />,
        onClick: () => {
          setModalAxisOpen(true);
        }
      });
    }

    if (props.box?.metrics?.some(m => m.stacked)) {
      const style: React.CSSProperties = { backgroundColor: undefined };
      items.push({
        key: 'stacked',
        title: 'Toggle stacked',
        icon: <FaChartLine />,
        style: style,
        onClick: () => {
          state.stacked = !state.stacked;
          if (state.stacked) style.backgroundColor = undefined;
          else style.backgroundColor = ThemeUtil.getBgColor(TOGGLED_BG);
          void requestData(state.startSec, state.endSec);
        }
      });
    }

    if (!graphUtil.isMetricItems() && !props.box?.withoutDeleted) {
      items.push({
        key: 'deleted',
        icon: <FaRegTrashAlt />,
        title: 'Deleted items',
        onClick: () => setModalDeletedOpen(true)
      });
    }

    return { items };
  }, [data]);

  const [config] = useState(() => {
    const modeBarButtonsToAdd: ModeBarButton[] = [];

    if (!isRegroupActive && common?.dashUrl && type === GraphType.regular && props.interval && GLOB.selectedItem.titleText?.toLowerCase() !== 'view') {
      modeBarButtonsToAdd.push({
        name: 'favorite',
        attr: 'favorite',
        title: 'Manage in dashboards',
        icon: convertIconToPlotly(FaStar),
        click: (gd, ev) => setDashSelectTimestamp(Date.now())
      });
    }
    const cfg: Partial<Config> = {
      displaylogo: false, autosizable: true, responsive: true, displayModeBar: true,
      modeBarButtons: [['resetScale2d'], modeBarButtonsToAdd],
      scrollZoom: true, showAxisDragHandles: true,
      toImageButtonOptions: { filename: getFileName() }
    };
    if (type === GraphType.dashboard) {
      cfg.displayModeBar = false;
    }
    return cfg;
  });

  const [layout] = useState(() => {
    const pl = createPlotlyLayout(props);
    if (hover) state.hoverMode = pl.hovermode = 'x';
    else pl.hovermode = state.hoverMode;

    if (isMobile && type !== GraphType.modal) pl.dragmode = false;
    return pl;
  });

  const onResize = useCallback(() => {
    if (!state.plotlyRef?.el?._fullData?.length)
      return;
    if (type === GraphType.dashboard && props.interval === GRAPH_INTERVAL.day)
      if (state.plotlyRef.el._fullLayout.width < 250)
        layout.xaxis.tickformat = "%H";
      else
        layout.xaxis.tickformat = null;
    if (!state.plotlyRef?.resizeHandler) return;
    state.plotlyRef?.resizeHandler();
  }, [state.plotlyRef]);
  const { ref } = useResizeDetector<HTMLDivElement>({ onResize, skipOnMount: true, refreshMode: 'debounce' });

  const postTimeserie = (request: TimeseriesRequestDTO) => {
    request.path = searchParams.get("group_id");
    if (!request.path) {
      if (GLOB.location.pathname.includes("group") && !GLOB.location.pathname.includes("rgroup") && !GLOB.location.pathname.includes("_group") && !GLOB.selectedGroup) {
        request.path = searchParams.get("item_id");
      }
    }
    return postApi<TimeseriesResponseDTO, TimeseriesRequestDTO>(API_URL.METRICS + '/data/timeseries', request,
      {
        signal: dataAborter.current.signal, params: {
          parent: box.parent?.subsystem,
          top: state.loadedItems,
          order: state.orderBy,
          fixed: state.uuids,
          path: GLOB.location.pathname,
          deleted: (graphUtil.isMetricItems() || box.withoutDeleted) ? 'hide' : state.deletedItems,
          skipNull: box.skipNull,
          interval: box.overrideInterval
        } as TimeseriesRequestParams
      });
  };

  useEffect(() => {
    aborter.current = new AbortController();
    return () => {
      aborter.current.abort();
      dataAborter.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!zooming) {
      if (props.state?.additionalYaxis)
        void confirmAdditionalYaxisMetric(props.state.additionalYaxis, true);
      if (props.state?.startSec && props.start != props.state?.startSec || props.state?.endSec && props.end != props.state?.endSec)
        zoom(props.state.startSec * 1000, props.state.endSec * 1000);
      else if (props.data) {
        void requestData(props.state.startSec, props.state.endSec);
      } else {
        void init();
      }
    }
  }, [props.start, props.end, props.data]);

  useEffect(() => {
    if (props.interval && zooming) {
      clearZoom();
    }
  }, [props.interval]);

  useEffect(() => {
    if (regroupedProps?.zoomRange) {
      if (state.startSec === regroupedProps.zoomRange.start && state.endSec === regroupedProps.zoomRange.end) return;
      const start = regroupedProps.zoomRange.start * 1000;
      const end = regroupedProps.zoomRange.end * 1000;
      layout.xaxis.range = [dayjs.tz(start).format(X_FORMAT), dayjs.tz(end).format(X_FORMAT)];
      zoom(start, end);
    } else if (zooming) {
      clearZoom();
    }
  }, [regroupedProps?.zoomRange]);

  useEffect(() => {
    if (!initialized.current || !hover?.sourceID || hover?.sourceID === plotID) return;
    if (hover?.xval)
      Fx.hover(plotID, { xval: hover?.xval }, 'xy', true);
    else
      Fx.unhover(plotID);
  }, [hover?.xval]);

  useEffect(() => {
    if (!common?.minY) return;
    layout.yaxis.range = [0, common.minY + 1];
    layout.yaxis.autorangeoptions = { include: layout.yaxis.range[1] };
    setData(prev => [...prev]);
  }, [common?.minY]);

  function isPeakMetricAllowed() {
    return box.peakMetric && props.interval != 'day';
  }

  function openFullscreen() {
    setPropsFS({
      ...props,
      box: { ...box, graphLabel: getFullScreenTitle(props, box.graphLabel || props.title, isMobile) },
      type: GraphType.modal,
      title: props.title,
      data: {
        data: structuredClone(data), tableData: tableData, max: graphUtil.maxValue,
        zoomTitle: getFullScreenTitle(props, (layout.title as { text: string; })?.text, isMobile)
      },
      state: structuredClone({ ...state, plotlyRef: null })
    });
    setModalFullscreenVisible(true);
  }

  function getFileName() {
    return props.filename ? props.filename
      : `${GLOB.selectedType || GLOB.selectedClass}_${GLOB.selectedItem.titleText}_${common?.tabName}_${props.title}`.replaceAll(' ', '-').replaceAll('/', '');
  }

  function assignTickFormat(tblData: KTM[], plotData?: Partial<PlotData>[]) {
    return GraphPlotUtil.assignTickFormat(tblData, plotData || data, props, layout, graphUtil.maxValue);
  }

  function isYaxisAutorange(metrics: Metric[]) {
    return layout.yaxis.autorange || metrics.some(m => m.unit === 'percent' && m.maxY);
  }

  function updateData(responses: AxiosResponse<TimeseriesResponseDTO>[]) {

    let y2: ReturnType<typeof graphUtil.updatePlotData> = { unitSize: '', plotData: [], tableData: [] };
    if (state.additionalYaxis) {
      const metrics = [state.additionalYaxis as Metric];
      y2 = graphUtil.updatePlotData(responses.pop().data.data, data, metrics);
      y2.plotData[0].yaxis = 'y2';
      if (isYaxisAutorange(metrics)) {
        layout.yaxis2.range = getMaxMinYrange(metrics, getMaxValue(y2.plotData));
        layout.yaxis2.autorangeoptions = { include: layout.yaxis2.range?.[1] };
      } else {
        layout.yaxis2.autorangeoptions = undefined;
      }
    }

    const updated = graphUtil.updatePlotData(responses[0].data.data, data);

    if (isYaxisAutorange(box.metrics)) {
      const dataMax = getMaxValue(updated.plotData);
      if (common?.setMaxValue) {
        common.setMaxValue(dataMax, props.interval);
      } else {
        layout.yaxis.range = getMaxMinYrange(box.metrics, dataMax);
        layout.yaxis.autorangeoptions = { include: layout.yaxis.range?.[1] };
      }
    } else
      layout.yaxis.autorangeoptions = undefined;

    assignTickFormat(updated.tableData, updated.plotData);
    state.unitSize = updated.unitSize;
    setData([...updated.plotData, ...y2.plotData]);
    setTableData([...updated.tableData, ...y2.tableData]);
  }

  function refreshPlots() {
    GLOB.multiTimeout(() => {
      updateData(responses);
    });
  }

  async function init() {
    if (!props.start || !props.end) {
      return;
    }

    return requestData(props.start, props.end);
  }

  function requestData(startSec: number, endSec: number) {
    dataAborter.current?.abort();
    const ctrl = dataAborter.current = new AbortController();
    state.startSec = startSec;
    state.endSec = endSec;
    setLoading(true);
    const uuids = box.uuids;
    const requests: Promise<AxiosResponse<TimeseriesResponseDTO>>[] = [];

    const request = new TimeseriesRequestDTO();
    request.start = startSec;
    request.end = endSec;
    request.uuid = uuids;
    request.metrics = box.metrics.map(m => m.metric);
    if (state.peakMetric) request.metrics.push(box.peakMetric.metric);

    requests.push(postTimeserie(request));

    if (state.additionalYaxis) {
      const request = new TimeseriesRequestDTO();
      request.start = startSec;
      request.end = endSec;
      request.uuid = uuids;
      request.metrics = [state.additionalYaxis.metric];

      requests.push(postTimeserie(request));
    }

    if (!uuids || uuids.length < 1) {
      console.warn('No UUID to plot!');
    }

    return Promise.all(requests).then(
      (responses) => {
        setResponses(responses);
        return updateData(responses);
      },
      (reason: AxiosError) => {
        if (axios.isCancel(reason)) return;
        Log.error('Failed to get graph data!', reason);
      }
    ).finally(() => {
      if (dataAborter.current !== ctrl) return;
      setLoading(false);
      props.onLoadFinished?.();
    });
  }

  function onRelayout(event: Readonly<PlotRelayoutEvent>) {
    if (event.autosize) return;

    if (event.hovermode) {
      const mode = event.hovermode;
      layout.hovermode = state.hoverMode = mode;
      data.forEach(pd => graphUtil.assignHovertemplate(pd));
      //setData([...data]);
      refreshPlots();
    }
    else if (event['xaxis.range[0]'] && event['xaxis.range[1]']) {
      const start = Date.parse(event['xaxis.range[0]'] + '') - DateUtil.OFFSET;
      const end = Date.parse(event['xaxis.range[1]'] + '') - DateUtil.OFFSET;
      const y0 = event['yaxis.range[0]'];
      const y1 = event['yaxis.range[1]'];
      if (y0 && y1) {
        if (y0 > 0 && y1 > 0)
          layout.yaxis.range = [0, y1];
        else if (y0 < 0 && y1 < 0)
          layout.yaxis.range = [y0, 0];
        layout.yaxis.autorange = false;
      }
      zoom(start, end);
    } else if (!Object.keys(event).length || event['xaxis.autorange']) {
      clearZoom();
    }
  }

  function zoom(startMs: number, endMs: number) {
    setZooming(true);
    const minZoomIntervalMs = box.minInterval ? box.minInterval * 60 * 1000 : props.interval === 'year' ? MIN_ZOOM_INTERVAL_YEAR : MIN_ZOOM_INTERVAL;
    if (endMs - startMs <= minZoomIntervalMs) {
      startMs = endMs - minZoomIntervalMs;
      layout.xaxis.range = [dayjs.tz(startMs).format(X_FORMAT), dayjs.tz(endMs).format(X_FORMAT)];
      layout.dragmode = 'pan';
      if (!minZoomNotified[minZoomIntervalMs]) {
        minZoomNotified[minZoomIntervalMs] = true;
        Log.info(`Minimum zoom range for this graph is ${minZoomIntervalMs > MIN_ZOOM_INTERVAL ? dayjs.duration(minZoomIntervalMs).asHours() + ' hours'
          : dayjs.duration(minZoomIntervalMs).asMinutes() + ' minutes'}.`);
      }
    } else {
      layout.dragmode = 'zoom';
    }
    (layout.title as { text: string; }).text = `${box.graphLabel || props.title || ''}: ${DateUtil.getShortDateTime(startMs)} - ${DateUtil.getShortDateTime(endMs)}`;
    const startSec = startMs / 1000;
    const endSec = endMs / 1000;
    type !== GraphType.modal && regroupedProps.setZoomRange?.({ end: endSec, start: startSec });
    void requestData(startSec, endSec);
  }

  function clearZoom() {
    if (!GraphProps.isZoomAllowed(box) || !layout.title) return;
    if (layout.xaxis.fixedrange) {
      layout.xaxis.fixedrange = false;
    }
    layout.xaxis.autorange = true;
    layout.yaxis.autorange = true;
    layout.dragmode = isMobile && type !== GraphType.modal ? false : 'zoom';
    (layout.title as { text: string; }).text = box.graphLabel || props.title;
    setZooming(false);
    type !== GraphType.modal && regroupedProps.setZoomRange?.(null);
    void init();
  }

  async function loadOtherItems(itemCount: number, order: TimeseriesTopOrder) {
    data.filter(pd => pd.visible).forEach(pd => pd.visible = true);
    const max = getMaxTop();
    if (max === itemCount && itemCount < getTopItems())
      state.loadedItems = getTopItems();
    else
      state.loadedItems = itemCount;
    state.orderBy = order;
    return requestData(state.startSec, state.endSec).then(() => setModalOtherOpen(false));
  }

  async function changeDeleted(deleted: DeletedItems) {
    state.deletedItems = deleted;
    return requestData(state.startSec, state.endSec).then(() => setModalDeletedOpen(false));
  }

  function confirmAdditionalYaxisMetric(metric: IMetric, layoutOnly = false) {
    state.additionalYaxis = metric;
    if (metric) {
      const ya = createYaxis([metric as Metric]);
      ya.overlaying = 'y';
      ya.side = 'right';
      ya.griddash = 'dot';
      layout.yaxis2 = ya;
      layout.margin.r = 40;
    } else {
      delete layout.yaxis2;
      layout.margin.r = 10;
    }
    if (layoutOnly) return;
    return requestData(state.startSec, state.endSec).then(() => {
      setModalAxisOpen(false);
    });
  }

  const onPlotHover = (e: PlotHoverEvent) => {
    if (layout.hovermode === 'x')
      hover?.setVals?.(e.xvals[0], plotID);
  };

  const onPlotUnhover = (e: PlotMouseEvent) => {
    hover?.setVals?.(null, plotID);
  };

  function refreshHoverMode() {
    state.hoverMode = layout.hovermode;
    data.forEach(pd => graphUtil.assignHovertemplate(pd));
    //setData(prev => [...prev]);
    refreshPlots();
  }

  function getMaxTop() {
    return graphUtil.itemsCount.shown + graphUtil.itemsCount.others;
  }

  function setPlotlyRef(ref: PlotCmp) {
    state.plotlyRef = ref;

    // ** Stop scroll zoom over graph and X-axios
    // Compass directions -> class base for each resizer
    const plotlyResizeAreas = ['nsew', 'ew', 'e', 'w'];
    const selector = plotlyResizeAreas.map(direction => `rect.${direction}drag.drag`).join(', ');
    const elements = ref?.el.querySelectorAll<HTMLElement>(selector);
    if (!elements?.length)
      return;

    elements.forEach(resizer => {
      resizer.onwheel = e => { e.stopImmediatePropagation(); };
    });
  }

  const svgContainerEl = ref.current?.querySelector('.svg-container');

  return (
    <>
      {props.interval && type === GraphType.regular && common?.dashboardItems &&
        <GraphDashboardSelect timestamp={dashSelectTimestamp} common={common} interval={props.interval} />}

      <div ref={ref} className={`xm-graph ${isMobile && type !== GraphType.modal ? "xm-graph-mobile" : ""}`}
        onTouchStart={() => (isDragging.current = false)}
        onTouchMove={() => (isDragging.current = true)}
        onClick={onClick}
      >
        {loading ? (
          <div className="loading">
            <Spin />
          </div>
        ) : (
          null
        )}

        <TopItemsModal open={modalOtherOpen} order={state.orderBy} count={graphUtil.itemsCount.shown}
          maxCount={getMaxTop()} onConfirm={loadOtherItems} onCancel={() => setModalOtherOpen(false)} />

        <YaxisModal open={modalAxisOpen} availableMetrics={common?.availableMetrics} metric={state.additionalYaxis}
          onCancel={() => setModalAxisOpen(false)} onConfirm={confirmAdditionalYaxisMetric} />

        <DeletedItemsModal open={modalDeletedOpen} deleted={state.deletedItems} onCancel={() => setModalDeletedOpen(false)} onConfirm={changeDeleted} />

        {plotVisible ? <>
          {
            type !== GraphType.dashboard && svgContainerEl &&
            // for tooltip z-index
            createPortal(<GraphBtns dropdownItems={dropdownItems} layout={layout} refresh={refreshHoverMode}
              modebarBtns={config.modeBarButtons as [][]} />, svgContainerEl)
          }
          <Plot ref={setPlotlyRef}
            divId={plotID} onHover={onPlotHover} onUnhover={onPlotUnhover} onInitialized={() => initialized.current = true}
            className={`xm-plotly js-plotly-plot ${common?.dashboardItems?.some(fg => fg.interval === props.interval) ? 'xm-graph-in-dash' : ''}`}
            data={data} layout={{ ...layout }} onRelayout={onRelayout}
            useResizeHandler={true} config={config} />
        </>
          : <div style={{ height: layout.height }}><XmSpinner /></div>}

        {type === GraphType.dashboard || props.showLegend === false ? null
          : <GraphTable graphPlotData={graphUtil} state={state} graphProps={props} data={data} setData={setData} refreshPlots={refreshPlots}
            tableData={tableData} setTableData={setTableData} assignTickFormat={assignTickFormat} setPlotVisible={setPlotVisible} />}
      </div>

      {type !== GraphType.modal &&
        <Modal centered open={modalFullscreenVisible} onCancel={() => setModalFullscreenVisible(false)} destroyOnHidden={true} closable={false} footer={null} width="90%">
          <XmGraph {...propsFS} />
        </Modal>}
    </>
  );
};
