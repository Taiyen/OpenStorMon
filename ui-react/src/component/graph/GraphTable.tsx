import { GraphTableProperty } from "@dto/pageResponse.dto";
import { TimeseriesMetadata } from "@dto/timeseriesResponse.dto";
import getPathValue from '@rc-component/util/es/utils/get';
import { TablePaginationConfig, Tooltip } from "antd";
import { CompareFn, FilterValue, SortOrder, SorterResult, TableCurrentDataSource } from "antd/es/table/interface";
import { get } from "lodash-es";
import { PlotData } from "plotly.js";
import { FC, useCallback, useContext, useEffect, useRef, useState } from "react";
import { GLOB } from "src/util/Glob";
import { TextUtil } from "src/util/TextUtil";
import { UnitHelper } from "src/util/UnitHelper";
import { nameof } from 'ts-simple-nameof';
import { GridScope } from "../grid/Grid";
import { ColGroupProps, ColProps, GridColumnsType, IGridEntry, Plain } from "../grid/gridTypes";
import { XmLink } from "../link/XmLink";
import { GraphPlotUtil } from "./GraphPlotUtil";
import { CommonGraphProps, GraphProps, GraphState, KTM, PlotCmp, RegroupContext, RegroupProps } from "./GraphTypes";

const DBL_CLICK_DELAY = 400;

const cols = [
  {
    key: 'avg',
    title: 'Avg',
  },
  {
    key: 'max',
    title: 'Max',
  },
];

function sortCommon(l: KTM, r: KTM, gpu: GraphPlotUtil, sortOrder?: SortOrder) {
  if (l.isLast() || r.isFirst()) {
    return sortOrder === 'ascend' ? 1 : -1;
  }
  if (r.isLast() || l.isFirst()) {
    return sortOrder === 'ascend' ? -1 : 1;
  }

  const mCmp = gpu.cmpKtmIfMetric(l, r);
  if (mCmp != null) return 0;
}

function numericSort(metric: string, col: string, gpu: GraphPlotUtil): CompareFn<KTM> {
  return (l: KTM, r: KTM, sortOrder?: SortOrder) => {
    const common = sortCommon(l, r, gpu, sortOrder);
    if (common != null) return common;

    const left = l.data[metric][col];
    const right = r.data[metric][col];
    if (left == null) {
      return sortOrder === 'ascend' ? 1 : -1;
    }
    if (right == null) {
      return sortOrder === 'ascend' ? -1 : 1;
    }
    return left - right;
  };
};

function stringSort(selector: (props: KTM) => unknown, gpu: GraphPlotUtil): CompareFn<KTM> {
  return (l: KTM, r: KTM, sortOrder?: SortOrder) => {
    const common = sortCommon(l, r, gpu, sortOrder);
    if (common != null) return common;

    const path = nameof(selector);
    const a = get(l, path) as string;
    if (a == null) return sortOrder === 'ascend' ? 1 : -1;
    const b = get(r, path) as string;
    if (b == null) return sortOrder === 'ascend' ? -1 : 1;
    return GLOB.naturalSort(a, b);
  };
}

interface GraphTableBaseProps {
  data: Partial<PlotData>[];
  tableData: KTM[];

  refreshPlots?: () => void;
  setPlotVisible: (visible: boolean) => void;
  setData: React.Dispatch<React.SetStateAction<Partial<PlotData>[]>>;
  setTableData: (tableData: KTM[]) => void;
  assignTickFormat: (tblData: KTM[], plotData?: Partial<PlotData>[]) => void;
}

interface GraphTableProps extends GraphTableBaseProps {
  graphPlotData: GraphPlotUtil;
  state: GraphState;
  //box: GraphBase;
  graphProps: GraphProps;
}

const legendClickHolder: LegendClickHolder = { mouseDownTime: 0, numClicks: 0, timeout: 0 };

export interface ColorSquareParams extends GraphTableBaseProps {
  plotlyRef: PlotCmp;
  tblState: { updateTimeout: number; };
  metricsCount: number;
  regroupedProps?: RegroupProps;
  assignFixedUIDs?: () => void;
}

function onSquareInRow(record: Plain<KTM>, metricsCount: number) {
  if (record.updated) return false;
  record.updateCount++;
  if (record.updateCount >= metricsCount)
    record.updated = true;
  return true;
}
/**
 * Create clickable color square to control plot visibility
 * @param ktm
 * @param metricName
 * @param params
 * @returns element
 */
export function colorSquare(ktm: Plain<KTM>, metricName: string, params: ColorSquareParams) {

  if (!params.plotlyRef?.el || KTM.isTotal(ktm)) return;

  function reloadPlot() {
    // Workaround for plotly missing trace on restore visibility
    params.setPlotVisible(false);
    setTimeout(() => {
      params.setPlotVisible(true);
      setTimeout(() => {
        params.setTableData([...params.tableData]);
      });
    });
  }

  const matchTrace = GraphPlotUtil.traceMatcher(ktm.uid, metricName);

  const fullData = params.plotlyRef.el._fullData;
  if (fullData) {
    const pd = fullData.find(matchTrace);
    if (pd?.line?.color) {
      const color = pd.line.color as string;
      const dat = params.data.find(matchTrace);
      if (!dat) return;
      const regroupedProps = params.regroupedProps;
      const square = <Tooltip mouseLeaveDelay={0} mouseEnterDelay={0.2} title={<span>Click to show/hide this trace<br />Double-click to show/hide other traces.</span>}>
        <div onMouseDown={event => {
          const newMouseDownTime = Date.now();
          if (newMouseDownTime - legendClickHolder.mouseDownTime < DBL_CLICK_DELAY) {
            legendClickHolder.numClicks += 1;
          } else {
            legendClickHolder.numClicks = 1;
            legendClickHolder.mouseDownTime = newMouseDownTime;
          }
        }} onMouseUp={event => {
          if (Date.now() - legendClickHolder.mouseDownTime > DBL_CLICK_DELAY) {
            legendClickHolder.numClicks = Math.max(legendClickHolder.numClicks - 1, 1);
          }
          if (legendClickHolder.numClicks === 1) {
            window.clearTimeout(legendClickHolder.timeout);
            legendClickHolder.timeout = window.setTimeout(() => {
              if (dat.visible === 'legendonly') {
                dat.visible = true;
                if (params.data.some(pd => pd.fill || pd.stackgroup))
                  reloadPlot();
                regroupedProps?.setHiddenItems(regroupedProps?.hiddenItems.filter(um => um !== ktm.uid));
              } else {
                dat.visible = 'legendonly';
                regroupedProps?.setHiddenItems([...(regroupedProps?.hiddenItems || []), ktm.uid]);
              }
              params.assignFixedUIDs?.();
              params.assignTickFormat(params.tableData, params.data);
              params.setData([...params.data]);
              params.setTableData([...params.tableData]);
              params.refreshPlots?.();

            }, DBL_CLICK_DELAY);
          } else if (legendClickHolder.numClicks === 2) {
            window.clearTimeout(legendClickHolder.timeout);
            if (dat.visible === true && !params.data.some(ppd => ppd.visible === 'legendonly')) {
              params.data.filter(pd => pd.visible).forEach(ppd => ppd.visible = 'legendonly');
              dat.visible = true;
              regroupedProps?.setHiddenItems(params.data.filter(pd => pd !== dat).map(pd => pd.meta?.uid as string));
            } else {
              params.data.filter(ppd => ppd.visible).forEach(ppd => ppd.visible = true);
              if (params.data.some(pd => pd.fill || pd.stackgroup))
                reloadPlot();
              regroupedProps?.setHiddenItems([]);
            }
            params.assignFixedUIDs?.();
            const resettedTbl = GraphPlotUtil.resetUpdates(params.tableData);
            params.assignTickFormat(resettedTbl);
            params.setTableData(resettedTbl);
            params.setData([...params.data]);
            params.refreshPlots?.();
          }
        }}
          onClick={event => event.stopPropagation()}
          style={{
            width: '9px', height: '9px', backgroundColor: color,
            border: '1px solid black',
            opacity: dat.visible === true ? 1 : 0.4,
            cursor: 'pointer',
            margin: '0 auto'
          }}></div></Tooltip>;
      onSquareInRow(ktm, params.metricsCount);
      return square;
    } else if (ktm.name?.includes(KTM.ITEM_DELETED)) {
      return;
    }
  }
  // update trick
  ktm.updated = false;
  window.clearTimeout(params.tblState.updateTimeout);
  params.tblState.updateTimeout = window.setTimeout(() => {
    params.setTableData([...params.tableData]);
    params.setData([...params.data]);
    //params.refreshPlots?.();
  }, 200);
}

interface LegendClickHolder {
  timeout: number;
  mouseDownTime: number;
  numClicks: number;
}

export const GraphTable: FC<GraphTableProps> = (props) => {
  const { graphPlotData, data, setData, refreshPlots, tableData, setTableData, state,
    graphProps: { box, common = {} }, assignTickFormat } = props;
  const [gs] = useState(() => new GridScope<KTM>("plain"));
  const [tblState] = useState({ updateTimeout: 0 });
  const regroupedProps = useContext(RegroupContext);
  const firstHide = useRef(true);

  useEffect(() => {
    return () => {
      window.clearTimeout(tblState.updateTimeout);
    };
  }, []);

  useEffect(() => {
    hideItems();
  }, [regroupedProps?.hiddenItems]);

  useEffect(() => {
    if (tableData?.length && firstHide.current) {
      firstHide.current = false;
      hideItems();
    }
  }, [tableData]);

  function hideItems() {
    const items = regroupedProps?.hiddenItems;
    if (items?.length) {
      for (const pd of data) {
        if (!pd.visible) continue;
        pd.visible = true;
        for (const mu of items) {
          const matcher = GraphPlotUtil.traceMatcher(mu);
          if (matcher(pd)) {
            pd.visible = 'legendonly';
            break;
          }
        }
      }
      assignFixedUIDs();
      assignTickFormat(tableData);
      setData([...data]);
      setTableData([...tableData]);
      refreshPlots?.();
    } else if (data.some(pd => pd.visible !== true)) {
      data.filter(pd => pd.visible).forEach(pd => pd.visible = true);
    }
  }

  const preRendered = (path: readonly (string | number)[]) => (value, record: TimeseriesMetadata & IGridEntry) =>
    getPathValue(record.rendered, path) ?? getPathValue(record.rendered, [GraphPlotUtil.SINGLE_ITEM, ...path.slice(1)]);

  const onGridChange = (pagination: TablePaginationConfig, filters: Record<string, FilterValue | null>,
    sorter: SorterResult<KTM>, extra: TableCurrentDataSource<KTM>) => {
    if (extra.action === 'filter') {
      for (const pd of data) {
        if (pd.name === KTM.ITEM_TOTAL) continue;// || pd.visible === 'legendonly') continue;
        pd.visible = false;
        for (const ktm of extra.currentDataSource) {
          if (ktm.name === pd.name) {
            pd.visible = true;
            break;
          }
        }
      }
      setData([...data]);
      refreshPlots?.();
    } else if (extra.action === 'sort') {
      graphPlotData.userSort.col = sorter.field as ColProps<KTM>['dataIndex'];
      graphPlotData.userSort.order = sorter.order;
    }
  };

  function isOthersActive() {
    return GraphPlotUtil.isOthersAllowed(box) && state.loadedItems && state.loadedItems < box.uuids.length;
  }

  function assignFixedUIDs() {
    if (isOthersActive() && data.some(pd => pd.visible !== true)) {
      state.uuids = data.filter(pd => pd.visible === true).map(pd => pd.meta.uid);
    } else {
      state.uuids = null;
    }
  }

  function tableSummaryData(currentData: (KTM & IGridEntry)[]) {
    // workaround to get sorted data
    if (!state.tableRowKeys.length) {
      state.tableRowKeys = currentData.map(ktm => ktm.key);
      return null;
    }
    let j = 0;
    for (const currentRow of currentData) {
      let found = false;
      for (; j < state.tableRowKeys.length; j++) {
        if (currentRow.key === state.tableRowKeys[j]) {
          found = true;
          break;
        }
      }
      if (!found) {
        state.tableRowKeys = currentData.map(ktm => ktm.key);
        graphPlotData.sortPlotByTable(data, currentData);
        setTimeout(() => {
          setData([...data]);
          //refreshPlots?.();
        });
        break;
      }
    }
    return null;
  }

  function tableFooter() {
    const loaded = Math.min(state.loadedItems, box.uuids.length);
    // footer is present if assigned a function even it returns undefined
    return box.uuids.length === loaded
      || box.skipNull
      || tableData.some(ktm => ktm.isOthers())
      || !GraphPlotUtil.isOthersAllowed(box) ? undefined
      : () => `Showing top ${graphPlotData.itemsCount.shown} items of ${box.uuids.length}`;
  }

  const propertyColumn = useCallback(propertyColumnMake(gs, common), [gs]);

  const colorParams: ColorSquareParams = {
    ...props, metricsCount: box.metrics.length, plotlyRef: state.plotlyRef, tblState, regroupedProps, assignFixedUIDs
  };

  const columns: GridColumnsType<KTM> = ([
    {
      key: 'name',
      className: "xm-td-ellipsis",
      title: `${graphPlotData.isMetricItems() ? UnitHelper.formatUnitColHeader('', state.unitSize)
        : graphPlotData.isMixedMetricItem() ? UnitHelper.formatUnitColHeader(box.label || "Name", state.unitSize) : (box.label || "Name")}`,
      dataIndex: "name",
      sorter: stringSort(t => t.name, graphPlotData),
      filter: { field: ['name'] },
      width: "auto",
      render: (value, record) => {
        const allMetrics = [...box.metrics, ...(common.availableMetrics || [])];
        if (state.peakMetric) allMetrics.push(box.peakMetric);
        const name = allMetrics.find(m => m.metric === value)?.label || value;
        const metricKey = graphPlotData.isSingleItem() ? GraphPlotUtil.SINGLE_ITEM : box.metrics[0].metric;
        const url = record.data[metricKey]?.url;
        if (!box.aggregated || !url)
          if (KTM.isOthers(record.name, record.uid))
            return <div className='xm-ellipsis' title={state.othersTooltip}>
              {`${name} (${state.othersCount} of ${graphPlotData.itemsCount.others + graphPlotData.itemsCount.shown})`}
            </div>;
          else
            return <div className='xm-ellipsis'><div>{name}</div></div>;

        return <div className='xm-ellipsis'><XmLink to={GLOB.menuService.getRouteLink(url, common?.tabName)}>{name}</XmLink></div>;
      }
    },

    box.parent && !graphPlotData.isMetricItems() && {
      key: "parent",
      className: 'xm-td-ellipsis',
      title: box.parent.label,
      dataIndex: ["parent", 'label'],
      sorter: stringSort(t => t.parent.label, graphPlotData),
      filter: { field: ['parent', 'label'] },
      render: (value, record) => {
        if (!record.parent) return null;
        const label = record.parent.label;
        const url = record.parent.url;
        if (url)
          return <div className='xm-ellipsis'><XmLink to={GLOB.menuService.getRouteLink(url, common.tabName)}>{label}</XmLink></div>;
        return <div className='xm-ellipsis'><div>{label}</div></div>;
      }
    },

    ...(box.properties?.map(propertyColumn) || []),

    ...(graphPlotData.isSingleItem() ?
      ([!graphPlotData.isMetricItems() && box.metrics.length > GraphPlotUtil.MAX_GROUP_METRICS && !graphPlotData.isMixedMetricItem() ?
        {
          key: "metric",
          className: "xm-td-ellipsis",
          title: UnitHelper.formatUnitColHeader('Metric', state.unitSize),
          dataIndex: "metric",
          sorter: stringSort(t => t.metric, graphPlotData),
          filter: { field: ['metric'] }
        }
        : null,
      {
        key: 'metricColor',
        className: 'square-td',
        width: 18,
        render: (value, record) => colorSquare(record, undefined, colorParams)
      }
      ] as ColProps<KTM>[]).concat(cols.map((c) => {
        const m = GraphPlotUtil.SINGLE_ITEM;
        return {
          ...c,
          key: c.key,
          width: 60,
          minWidth: '5em',
          dataIndex: ['data', m, c.key],
          sorter: numericSort(m, c.key, graphPlotData),
          sortDirections: ['descend', 'ascend'],
          filter: { field: ['rendered', m, c.key], type: 'number' },
          render: preRendered([m, c.key])
        };
      }))

      : box.metrics.filter(m => !graphPlotData.isMetricItems(m)).map<ColGroupProps<KTM>>((m) => ({
        key: m.metric,
        title: UnitHelper.formatUnitColHeader(m.label, state.unitSize),
        children: ([
          {
            key: m.metric + 'Color',
            className: 'square-td',
            render: (value, record) => {
              return colorSquare(record, record.rendered[GraphPlotUtil.SINGLE_ITEM] ? GraphPlotUtil.SINGLE_ITEM : m.metric, colorParams);
            }
          }] as ColProps<KTM>[]).concat(cols.map((c) => ({
            ...c,
            width: 60,
            minWidth: '5em',
            key: m.metric + c.key,
            dataIndex: ['data', m.metric, c.key],
            sorter: numericSort(m.metric, c.key, graphPlotData),
            sortDirections: ['descend', 'ascend'],
            filter: { field: ['rendered', m.metric, c.key], type: 'number' },
            render: preRendered([m.metric, c.key])
          })))
      }
      ))),
  ] as GridColumnsType<KTM>).filter(Boolean);

  return <gs.Grid
    key='graph-grid'
    className="xm-graph-table"
    dataSource={tableData}
    columns={columns}
    onChange={onGridChange}
    scroll={{ y: 90 }}
    pagination={false}
    bordered={true}
    summary={tableSummaryData}
    footer={tableFooter()}
    rowClassName={(record) => record.props?.separator ? 'xm-tr-separator' : ''}
  >
  </gs.Grid>;
};

function propertyColumnMake(gs: GridScope<KTM>, common: CommonGraphProps) {
  return function propertyColumn(gtp: GraphTableProperty): ColProps<KTM> {
    return {
      className: "xm-col-prop",
      key: gtp.label,
      dataIndex: ['props', 'itemProps', gtp.label, 'value'],
      title: gtp.label,
      sorter: (a, b) => gtp.values[a.uid].value.localeCompare(gtp.values[b.uid].value),
      filter: gtp.search ? { field: ['props', 'itemProps', gtp.label, 'value'] } : undefined,
      render: (value: string, record) => {
        if (!value) return;
        const item = record.props.itemProps[gtp.label];
        const text = TextUtil.trimMiddle(item.value, 24);
        return item.url ? <XmLink to={GLOB.menuService.getRouteLink(item.url, common?.tabName)}>{text}</XmLink> : text;
      }
    };
  };
}