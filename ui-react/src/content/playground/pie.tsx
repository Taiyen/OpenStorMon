import { Button } from "antd";
import axios from "axios";
import Plotly from "plotly.js/lib/core";
import pie from "plotly.js/lib/pie";
import type { Data, Layout } from "plotly.js";
import { FC, useEffect, useState } from "react";
import { Log } from "../../service/log.service";

// Reuse the partial plotly core (same as the app graphs) instead of the full
// plotly.js bundle — the imperative playground demo only needs the pie trace.
Plotly.register([pie]);

let count = 0;
const Pie: FC = () => {

  const [flag, setFlag] = useState(false);

  useEffect(() => {
    const labels = ['Merit_OL', 'CoolHousing_PRG', 'Hamsters_NewZeland', 'Drunks_CCCP', 'Friends_India', 'Available'];
    const data: Data[] = [{
      values: [16, 15, 12, 6, 4, 42],
      labels,
      domain: { column: 0 },
      name: 'Utilization',
      hoverinfo: 'label+percent+name',
      hole: .4,
      type: 'pie'
    }, {
      values: [27, 11, 25, 8, 3, 25],
      labels,
      text: labels.map(() => 'CO2'),
      textposition: 'inside',
      domain: { column: 1 },
      name: 'GB used',
      hoverinfo: 'label+percent+name',
      hole: .4,
      type: 'pie'
    }];

    const layout: Partial<Layout> = {
      title: {
        text: 'Global VMware'
      },
      annotations: [
        {
          font: {
            size: 20
          },
          showarrow: false,
          text: 'CPU',
          x: 0.17,
          y: 0.5
        },
        {
          font: {
            size: 20
          },
          showarrow: false,
          text: ' MEM',
          x: 0.82,
          y: 0.5
        }
      ],
      height: 400,
      width: 600,
      //showlegend: false,
      grid: { rows: 1, columns: 2 }
    };

    void Plotly.newPlot('plotly-test', data, layout);

  }, []);

  useEffect(() => {
    if (!flag) return;
    //setTimeout(() => {
    let non;
    non.test();
    //throw new Error('testError');
    //});
  }, [flag]);

  function cmpExistingProps(a, b, depth = 1) {
    if (depth < 0) return true;
    for (const key in a) {
      if (Object.prototype.hasOwnProperty.call(a, key)) {
        const valB = b[key];
        if (valB == null) continue;
        const valA = a[key];
        if (typeof valA === 'object') {
          const result = cmpExistingProps(valA, valB, depth - 1);
          if (!result) return false;
        } else if (valA != valB) return false;
      }
    }
    return true;
  }

  function cmp() {
    console.log('eq test: ' + cmpExistingProps({ a: 'a', b: 'b', c: { t: 't' } }, { a: 'a', c: { x: 'x', t: 't' } }));
    // , (...params) => {
    //   console.log('cmp:', params);
    //   const [objA, objB, key] = params;
    //   const keysA = Object.keys(objA);
    //   for (const key in objA) {
    //     if (Object.prototype.hasOwnProperty.call(objA, key)) {
    //       const valB = objB[key];
    //       if (valB == null) continue;
    //       const valA = objA[key];
    //       if (valA !== valB) return false;

    //     }
    //   }
    //   return true;
    // }));
  }



  return <div>
    <Button onClick={cmp}>Compare</Button>
    <Button onClick={() => {
      Log.info('info');
      Log.success('success');
      Log.warn('warn');
      Log.warn('Connection with server lost, you may have been logged out.' + count++, 0);
      Log.error('empty');
      Log.error('msg', {
        detail: 'detail', detail2: [
          { dd: 'det2det2det2det2det2det2det2det2 det2det2det2det2det2det2det2det2det2det2det2det2det2det2det2det2det2det2det2det2det2det2det2det2det2det2det2det2det2det2det2det2det2' },
          { dd: 'det4' },
          { dd: 'det3' },
          { dd: 'det2' },
          { dd: 'det4' },
          { dd: 'det3' },
          { dd: 'det2' },
          { dd: 'det4' },
          { dd: 'det3' },
          { dd: 'det2' },
          { dd: 'det4' },
          { dd: 'det3' },
          { dd: 'det2' },
          { dd: 'det4' },
          { dd: 'det3' },
          { dd: 'det2' },
          { dd: 'det4' },
          { dd: 'det3' },
        ]
      });
    }}>Notify</Button>
    <Button onClick={e => {
      setFlag(!flag);

    }}>Throw</Button>
    <Button onClick={e => axios.get('/api/non/such').then(resp => Log.warn('WTF'), reason => Log.error('Expected fail', reason))}>Fail get</Button>
    <div id="plotly-test">;B</div>
  </div>;
};

export default Pie;