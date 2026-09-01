import { TimeseriesItem } from "@xormon/common/timeseriesResponse.dto";
import { URL } from '@xormon/service/menu/menu/URL';
import { IMetricItem, MetricsWrapper } from './MetricsWrapper';
import { User } from "@xormon/entity/user.entity";
import { PerformanceBuilder } from "./PerformanceBuilder";

interface PreparedMetricData {
  start: number;
  end: number;
  interval: number;
  timeseries: number[];
}

interface PreparedMetric {
  [metric: string]: PreparedMetricData;
}

interface PreparedItem {
  [item_id: string]: PreparedMetric;
}

interface WeightedItem {
  value: number;
  weight: number;
}

export class MetricsHelper {

  static prepareTable(metricsItem: object, metadata: object, uuids:string[], interval:number, objectItemsById:object, parentsById?:object, metric?:string, path? :string, user?: User, useUrl: boolean = true): TimeseriesItem[] {
    let items: Array<TimeseriesItem> = [];

    for (const item_id of uuids) {
      if (metricsItem[item_id]) {
        let label = objectItemsById[item_id] && objectItemsById[item_id].label ? objectItemsById[item_id].label : item_id;

        let sum: number, avg: number, max: number; //, min: number;

        const filtered = metricsItem[item_id].timeseries.filter((e) : e is number => { return e !== null; });
        sum = filtered.reduce((a, b) => +a + +b, 0)
        //if there is data (at least zeros or positive (or negative) values, count the avg and max. Avg can be 0, max can be 0)
        if (filtered.length>0){
          avg =+ Number(sum / filtered.length).toPrecision(5) || 0;
          max = Number(Math.max(...filtered ));
          //min = Math.min(...filtered );
        } else {
          //in the case no data, cannot count any avg or max, so null (empty line, empty legend of graph)
          avg = null;
          max = null;
        }

        items.push({
          metadata: {
            uuid: item_id,
            name: label,
            parent: parentsById[item_id] ? parentsById[item_id] : undefined,
            start: metadata[item_id] ? metadata[item_id]['start'] / 1000 : null,
            end: metadata[item_id] ? metadata[item_id]['end'] / 1000 : null,
            interval: interval,
            avg: avg,
            //min: min,
            max: max,
            url: (useUrl && objectItemsById[item_id]) ? new URL().generateFromObject(objectItemsById[item_id], metric, path, user ?? null) : null,
          },
          timeseries: metricsItem[item_id].timeseries ? metricsItem[item_id].timeseries : [],
        });
      }
    }
    return items;  
  }

  static prepareData(metrics:IMetricItem) : PreparedItem {
    let prepared:PreparedItem = {}

    for (const itemId in metrics) {

      if (!prepared[itemId]) {
        prepared[itemId] = {};
      }

      for (const metric in metrics[itemId]) {
        const timeKeys = Object.keys(metrics[itemId][metric]);
        if (timeKeys.length > 0) {
          let timeseries:number[] = [];
          for (const timeKey in metrics[itemId][metric]) {
            timeseries.push(+Number(metrics[itemId][metric][timeKey]).toPrecision(5));
          }
          prepared[itemId][metric] = {
            start: new Date(timeKeys[0]).getTime() / 1000,
            end: new Date(timeKeys[timeKeys.length - 1]).getTime() / 1000,
            interval: (new Date(timeKeys[timeKeys.length - 1]).getTime() - new Date(timeKeys[timeKeys.length - 2]).getTime()) / 1000 / 60,
            timeseries: timeseries
          }
        } else {
          prepared[itemId][metric] = {
            start: null,
            end: null,
            interval: null,
            timeseries: []
          }
        }
      }
    }
    
    return prepared;
  }

  static calculateWeightedAverage(data:WeightedItem[][]) : number[] {

    let timeseries = [];
    for (let timeIndex = 0; timeIndex < data.length; timeIndex++) {
      let valueSum = 0;
      let weightSum = 0;
      for (const itemIndex in data[timeIndex]) {
        valueSum += (data[timeIndex][itemIndex].value * data[timeIndex][itemIndex].weight);
        weightSum += data[timeIndex][itemIndex].weight;
      }
      if (weightSum !== 0) {
        timeseries.push(valueSum / weightSum);
      } else {
        timeseries.push(null);
      } 
    }

    return timeseries;
  }

  static async handleWeightedAverage(metricsItem, metric:string, start: number, end: number) : Promise<TimeseriesItem[]> {
    let data:WeightedItem[][] = [];
    let ioMetric = '';

    if (metric === 'resp_t_w') {
      ioMetric = 'write_io';
    } else if (metric === 'resp_t_r') {
      ioMetric = 'read_io';
    } else if (metric === 'resp_t') {
      ioMetric = 'io_rate';
    } else {
      return [];
    }

    const performanceBuilder = await new PerformanceBuilder([ioMetric], Object.keys(metricsItem)).init();
    const ioData = await performanceBuilder.getTimeseries(start, end);
    const preparedData = this.prepareData(ioData as IMetricItem);
   
    let realStart = null;
    let realEnd = null;
    let interval = null;

    for (const itemId in metricsItem) {
      if (!realStart && metricsItem[itemId]['timeseries'].length > 0 && preparedData[itemId][ioMetric]['timeseries'].length > 0) {
        realStart = preparedData[itemId][ioMetric].start;
        realEnd = preparedData[itemId][ioMetric].end;
        interval = preparedData[itemId][ioMetric].interval;
      }
      for (const index in metricsItem[itemId]['timeseries']) {
        if (preparedData[itemId][ioMetric]['timeseries'][index]) {
          if (!data[index]) {
            data[index] = [];
          }
          data[index].push({
            value: metricsItem[itemId]['timeseries'][index],
            weight: preparedData[itemId][ioMetric]['timeseries'][index]
          })
        }
      }
    }

    const calculated = this.calculateWeightedAverage(data);

    const filtered = calculated.filter((e) : e is number => { return e !== null; });
    const sum = calculated.reduce((a, b) => a + b, 0);

    return [{
      metadata: {
        uuid: null,
        name: metric,
        start: realStart,
        end: realEnd,
        interval: interval,
        avg: +Number(sum / filtered .length).toPrecision(5) || 0,
        //min: Math.min(...filtered ),
        max: Math.max(...filtered ),
        url: null,
      },
      timeseries: calculated,
    }];
  }
}