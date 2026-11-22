import { FourGraphBox, Metric, TableBox } from "@dto/pageResponse.dto";
import TablePart from "@parts/table/TablePart";
import Plotly from "plotly.js/lib/core";
import scatter from "plotly.js/lib/scatter";
import type { ScatterData } from "plotly.js";
import { FC, useEffect, useState } from "react";
import { XmTableScope } from "src/component/table/XmTable";
import { ColProps } from "src/component/table/tableTypes";
import { GLOB } from "src/util/Glob";

// Same partial plotly core as the app graphs; the demo only needs the scatter trace.
Plotly.register([scatter]);

const Plot: FC = () => {

  const [data] = useState<Partial<ScatterData>[]>([
    //   {

    //   x: [1, 2, 3, 4],

    //   y: [10, 15, 13, 17],

    //   type: 'scatter'

    // },
    {

      x: [new Date('2023-03-22T00:00').getTime(), new Date('2023-03-22T01:00').getTime(), new Date('2023-03-22T02:00').getTime(), new Date('2023-03-22T03:00').getTime()],

      //y: [16, 5, 11, 9],
      y: [-.30000000, -.45, -.2, -0.01],

      // po 1: 3, 4, 5, ... 29, 55, 56x ....  >=29 && <56
      // po 2: 1, 6, 7, 8, 9, .... 10, 11, 57 ....  >=10x && <=11 || >=57
      // po 5: 2, ... 12, 13, 14+1, 15, 16, 17, 18, 19+1, 20, 21, 22, 23, 24+1, 25, 26, 27, 28x ....  >11 && <=28



      type: 'scatter'

    },
    {
      type: 'scatter',
      x: [new Date('2023-03-22T00:00').getTime(), new Date('2023-03-22T01:00').getTime(), new Date('2023-03-22T02:00').getTime(), new Date('2023-03-22T03:00').getTime()],
      y: [null, null, 0.01, 0.001]
    }]);

  useEffect(() => {


    const layout = {
      title: { text: 'Global VMware' },
      // annotations: [
      //   {
      //     font: {
      //       size: 20
      //     },
      //     showarrow: false,
      //     text: 'CPU',
      //     x: 0.17,
      //     y: 0.5
      //   },
      //   {
      //     font: {
      //       size: 20
      //     },
      //     showarrow: false,
      //     text: ' MEM',
      //     x: 0.82,
      //     y: 0.5
      //   }
      // ],
      height: 400,
      width: 600,
      //showlegend: false,
      grid: { rows: 1, columns: 2 }
    };

    void Plotly.newPlot('plotly-test', data, layout, { modeBarButtons: [['hoverClosestCartesian', 'hoverCompareCartesian']], displayModeBar: true });

  }, []);

  const [tscope] = useState(() => new XmTableScope<{ a, b, c; }>());
  const [columns] = useState<ColProps<{ a, b, c; }>[]>([
    {
      title: 'ab',
      children: [
        {
          title: 'a',
          defaultSortOrder: 'ascend',
          sorter: (a, b) => GLOB.naturalSort(a.a, b.a),
          filter: { field: ['a'], type: 'number' },
          filters: [
            {
              text: 'London',
              value: 0,
            },
            {
              text: 'New York',
              value: 9,
            },
          ],
          onFilter: (value, record) => record.a > value,
          dataIndex: 'a',
          render: (value, record, index) => '-' + value
        },
        {
          title: 'b',
          filter: { field: ['b'], type: 'number' },
          sorter: (a, b) => GLOB.naturalSort(a.b, b.b),
          dataIndex: 'b'
        }
      ],
      filter: { field: ['a'], type: 'number' }
    },
    {
      title: 'c',
      filter: { field: ['c'], type: 'number' },
      dataIndex: 'c'
    },
  ]);
  const [gdata] = useState<{ key, a, b, c; }[]>([{ key: 1, a: 1, b: 2, c: 3 }, { key: 2, a: '', b: null, c: 2 }, { key: 3, a: 3, b: 4, c: 5 }]);


  // const [xmColumns, xmData] = baseTable({
  //   header: [
  //     {
  //       order: 0,
  //       trim: false,
  //       value: 'a'
  //     },
  //     {
  //       order: 1,
  //       trim: false,
  //       value: 'b'
  //     },
  //     {
  //       order: 2,
  //       trim: true,
  //       value: 'cd'
  //     },
  //   ],
  //   orientation: "horizontal",
  //   rows: [
  //     [{ order: 1, value: ['a'] }, { order: 2, value: ['b'], url: ['/api/cosi'] },
  //     {
  //       order: 3,
  //       value: ['I', 'donchaaaaaa\naaaa\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\nnnnnnn\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\naaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa wanna be liketa', 'this', 'f'],
  //       url: [null, null, '/http://api/taky']
  //     }]
  //   ]
  // });

  return <div>

    <div id="plotly-test">;gsT</div>

    {/* <tscope.XmTable columns={columns} dataSource={gdata}>
    </tscope.XmTable> */}

    <TablePart box={box} url="" />

    {/* <XmGraph box={latencyBox} end={latencyResponse.data.metadata.end * 1000} start={latencyResponse.data.metadata.start * 1000} type={GraphType.regular}
      data={graphData} state={{
        "additionalYaxis": null,
        "endSec": 1773145990.569,
        "hoverMode": "x",
        "loadedItems": 0,
        "orderBy": "avg",
        "othersCount": null,
        "othersTooltip": null,
        "plotlyRef": null,
        "stacked": true,
        "startSec": 1772541190.569,
        //"status": "none",
        "tableRowKeys": [],
        "unitSize": "%",
        "uuids": null
      }} /> */}

    {/* <Table orientation="horizontal" data={xmData} columns={xmColumns} />

    <tscope.XmTable columns={columns} dataSource={[]} />

    <Graph box={{ metrics: [{ metric: 'memory', label: 'memory', order: 0, stacked: false, type: CHART_TYPE.line, unit: 'bytes', shortcut: 'mem' }], uuids: [null], }}
      interval={GRAPH_INTERVAL.day} end={Date.now() / 1000} start={new Date('2023-03-22').getTime() / 1000} type={GraphType.regular}
      state={{ unitSize: '', additionalYaxis: null, hoverMode: false, loadedItems: 2, order: "avg", othersCount: 2, othersTooltip: 'tip', plotlyRef: null, tableRowKeys: [], uuids: [] }}
      data={{
        max: data.flatMap(pd => (pd.y as number[])).reduce((prev, cur) => Math.max(prev, cur), 0),
        zoomTitle: null,
        data: data,
        tableData: [
          // new KTM({
          //   data: { [GraphPlotUtil.SINGLE_ITEM]: { name: 'metaName', metric: 'memory', max: (data[0].y as number[]).reduce((prev, cur) => Math.max(prev, cur)) } },
          //   key: GraphPlotUtil.SINGLE_ITEM,
          //   name: 'ktmName',
          //   rendered: {},
          //   uid: null,
          //   updateCount: 0,
          //   updated: false,

          // })
        ]

      }} />

    <Graph box={{ metrics: [{ metric: 'memory', label: 'memory', order: 0, stacked: false, type: CHART_TYPE.line, unit: 'bytes', shortcut: 'mem' }], properties: [], uuids: [null] }}
      interval={GRAPH_INTERVAL.day} end={Date.now() / 1000} start={new Date('2023-03-22').getTime() / 1000} title="test" type={GraphType.regular}
      state={{ unitSize: '', additionalYaxis: null, hoverMode: false, loadedItems: 2, order: "avg", othersCount: 2, othersTooltip: 'tip', plotlyRef: null, tableRowKeys: [], uuids: [] }}
      data={{
        max: 1,
        zoomTitle: null,
        data: [],// data as Partial<Plotly.ScatterData>[],
        tableData: [],

      }}
    /> */}
  </div>;
};

const box: TableBox = {
  "type": "TableBox",
  "header": [
    {
      "order": 0,
      "value": "Server",
      "number": false,
      "trim": true,
      "tags": false
    },
    {
      "order": 1,
      "value": "Quick info",
      "number": true,
      "trim": true,
      "disable": {
        "search": true,
        "sort": true
      },
      "tags": false
    },
    {
      "order": 2,
      "value": "Detail",
      "number": false,
      "trim": true,
      "disable": {
        "search": true,
        "sort": true
      },
      "tags": false
    },
    {
      "order": 3,
      "value": "Modal header",
      "number": false,
      "trim": true,
      "disable": {
        "search": true,
        "sort": true
      },
      "tags": false
    },
    {
      "order": 4,
      "value": "Modla",
      "number": false,
      "trim": true,
      "disable": {
        "search": true,
        "sort": true
      },
      "tags": false
    }
  ],
  "rows": [
    [
      {
        "order": 0,
        "value": [
          "Power770"
        ],
        "url": [
          "/api/menu/v1/page/power/server?item_id=433b82c8-c4a8-3122-a053-96ae588dc95a"
        ]
      },
      {
        "order": 1,
        "value": [
          1
        ],
        "modal": [],
        "url": [
          null
        ]
      },
      {
        "order": 1,
        "value": [
          "Detail"
        ],
        "modal": [],
        "url": [
          null
        ]
      },
      {
        "order": 1,
        "value": [
          "D"
        ],
        "modal": [],
        "url": [
          null
        ]
      },
      {
        "order": 2,
        "value": [],
        "modal": [],
        "url": [
          null
        ]
      }
    ],
  ],
  "orientation": "horizontal",
  "export": {
    "fileName": "export",
    "method": "POST",
    "url": "/api/exporter/v1/values",
    "body": {
      "headers": [
        "Server",
        "Quick info",
        "Detail"
      ],
      "values": [
        [
          "Power770",
          "Quick info",
          "Detail"
        ],
        [
          "Power10",
          "Quick info",
          "Detail"
        ]
      ]
    }
  },
  "stretch": false
};

const latencyBox: FourGraphBox = {
  type: "FourGraphBox",
  "metrics": [
    {
      "metricTypeLabel": "Latency",
      "metricType": "latency",
      "unit": "millisecond",
      "shortcut": "ms",
      "defaultPrecision": 2,
      "stackable": false,
      "metric": "read_latency",
      "label": "Read Latency",
      "defaultPrefix": null,
      "type": "line",
      "stacked": false,
      "order": 1,
      "color": "#1f77b4"
    },
    {
      "metricTypeLabel": "Latency",
      "metricType": "latency",
      "unit": "millisecond",
      "shortcut": "ms",
      "defaultPrecision": 2,
      "stackable": false,
      "metric": "write_latency",
      "label": "Write Latency",
      "defaultPrefix": null,
      "type": "line",
      "stacked": false,
      "order": -1,
      "color": "#d62728"
    }
  ] as Metric[],
  "uuids": [
    "0e65758b-5535-496b-8874-0cd64e2d83a3"
  ],
  "aggregated": false,
  "graphLabel": "Latency"
};

export default Plot;