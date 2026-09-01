import { Metric } from "./Metric";

export class Heartbeat {

  static apply(timeseries: number[], locf_counter: number, maxLocf) {
    if (locf_counter === undefined || +locf_counter <= maxLocf) {
      const t_length = timeseries.length;
      if (t_length >= 1) {
        return {
          value: timeseries[t_length - 1],
          locf:  locf_counter === undefined ? 1 : locf_counter + 1,
        };
      } else {
        return {
          value: null,
          locf: 0,
        };
      }
    } else {  
      return {
        value: null,
        locf: 0,
      };
    }
  }

  static apply2(lastValue, currenctLOCF, maxLOCF) {
    if (currenctLOCF === undefined || +currenctLOCF <= maxLOCF) {
      lastValue = lastValue === undefined ? null : Number(lastValue.toPrecision(5));
      return {
        value: [lastValue],
        locf:  currenctLOCF === undefined ? 1 : currenctLOCF + 1,
        reset: 0,
      };
    } else {

      let array = new Array(currenctLOCF);
      for (let i = 0; i < array.length; i++) {
        array[i] = null;
      }
      return {
        value: array,
        locf: 0,
        reset: currenctLOCF,
      };
    }
  }

  static processValue2 (actValue, lastValue, currenctLOCF, maxLOCF){
    if (lastValue !== null && actValue === null){
      return Heartbeat.apply2(lastValue, currenctLOCF, maxLOCF);
    }else{
      return {
        value: [actValue],
        locf: 0,
        reset: 0,
      };
    }
  }

  static processValue (timeseries: number[], locf_counter: number, maxLocf, partialArray){
    let hb = false;
    let length = partialArray.length;
    let lookAhead = maxLocf;
    for (let laIndex = 0; laIndex <= lookAhead; laIndex++) {
      if ( laIndex < length ){
        if ( partialArray[laIndex].value !== null){
          hb = true;
          break;
        }
      }
    }

    if ( hb ) {
      let response = Heartbeat.apply(timeseries, locf_counter, maxLocf);
      return {
        value: response.value,
        locf: response.locf,
      };
    }else{
      return {
        value: null,
        locf: 0,
      };
    }
  }

  static apply3(lastValue, currenctLOCF, maxLOCF) {
    if (currenctLOCF === undefined || currenctLOCF.length <= maxLOCF) {
      lastValue = lastValue === undefined ? null : +Number(lastValue).toPrecision(5);
      return {
        value: lastValue,
        locf:  currenctLOCF,
        reset: [],
      };
    } else {
      return {
        value: null,
        locf: [],
        reset: currenctLOCF,
      };
    }
  }

  static processValue3 (actValue, lastValue, currenctLOCF, maxLOCF){
    if (lastValue !== null && actValue === null){
      return Heartbeat.apply3(lastValue, currenctLOCF, maxLOCF);
    }else{
      return {
        value: actValue,
        locf: [],
        reset: [],
      };
    }
  }

  //if the current value is null go on and add last(non null) value and add the current time and metric into locf array
  //do that until heartbeat is either 1. able to connect two datapoints => clear locf array (contains timepoints)
  //                                  2. locf is overshot => returns array with timepoints to reset
  /*
  able to connect data
        a b c d e f
  pre   1 x x 2 2 1 ... 
  post  1 1 1 2 2 1 ...  //signal to reset locf

  unable to connect data
        a b c d e f
  pre   1 x x x 2 1 ...
  post  1 1 1 x 2 1 ...  //make note of the blindly added values (b and c) and signal to reset them
  reset 1 x x x 2 1 ...
  */
  static checkData(separately, metricsItems, interval, min5minutesInterval, itemSpecification){
    if (separately){
      for (const itemId in metricsItems) {
        const hwType = itemSpecification[itemId]?.hw_type ? itemSpecification[itemId].hw_type : undefined;
        const subsystem = itemSpecification[itemId]?.subsystem ? itemSpecification[itemId].subsystem : undefined;
        const is5min = hwType !== undefined ? min5minutesInterval.includes(hwType) : false;
        for (const metric in metricsItems[itemId]) {
          let locf = [];
          let maxLOCF = Metric.getLocf(metric, hwType, subsystem);
          if(interval > 20){
            maxLOCF = 0;
          }
          let lastValue = null;
          for (const time in metricsItems[itemId][metric]) {
            let actValue = metricsItems[itemId][metric][time];
            locf.push(time);
            let response = Heartbeat.processValue3(actValue, lastValue, locf, maxLOCF);
            lastValue = metricsItems[itemId][metric][time] = response.value;
            locf = response.locf;

            if(response.reset.length >= 1){
              let lastDataPointTime;
              for (const newTime of response.reset) {
                lastDataPointTime = newTime;
                metricsItems[itemId][metric][newTime] = null;
              }
              //lastDataPointTime = new Date(lastDataPointTime).getTime();
              //metricsItems[itemId][metric][new Date((lastDataPointTime - (interval*response.reset.length*60*1000))).toISOString()]  = null;
            }
          }
          if(locf.length >= 1){
            for (const newTime of locf) {
              metricsItems[itemId][metric][newTime] = null;
            }
          }
//          let metricTimepoints = Object.keys(metricsItems[itemId][metric]);
          //if (new Date().getTime() - new Date(metricTimepoints[metricTimepoints.length-locf.length-1]).getTime() < (60 * 60 *1000)){
//            if (!is5min) {
//              metricsItems[itemId][metric][metricTimepoints[metricTimepoints.length-locf.length-1]] = null;
//              if (interval < 60){   
//                metricsItems[itemId][metric][metricTimepoints[metricTimepoints.length-locf.length-2]] = null;
//                metricsItems[itemId][metric][metricTimepoints[metricTimepoints.length-locf.length-3]] = null;
//                metricsItems[itemId][metric][metricTimepoints[metricTimepoints.length-locf.length-4]] = null;
//                metricsItems[itemId][metric][metricTimepoints[metricTimepoints.length-locf.length-5]] = null;
//              }
//            }
          //}
        }
      }
    } else {

    }

    return metricsItems;
  }
}
