import { IMetric } from "@xormon/service/metrics/Classes";
import { Color } from "@const/color.constants";
import { MetricTools, UNIT_PREFIX_BASE } from "./MetricTools";


export class TimeDataPoint {
    time: string;
    value: number;
    item: string;
    metric: string;
    internalId: string;
    anomaly: boolean = false;
    maxValue: number;

    constructor(time: string, value: number, item: string, metric: string, internalId: string, anomaly?: boolean, maxValue?: number) {
        this.time = time;
        this.value = value;
        this.item = item;
        this.metric = metric;
        this.internalId = internalId;
        this.anomaly = anomaly;
        this.maxValue = maxValue;
    }
}

export class Vega {
    private static makeYAxisTitle(metricSpecification: Partial<IMetric>): string {
        return MetricTools.makeLabel(metricSpecification, false);
    }

    private static findTopTick(value: number, levelBelow: number): number {
        let fitsTimes = Math.ceil(value / levelBelow);

        return fitsTimes * levelBelow;
    }

    private static findBottomTick(value: number, levelBelow: number): number {
        let fitsTimes = Math.floor(value / levelBelow);

        return fitsTimes * levelBelow;
    }


    private static findLevelBelow(value: number): number {
        let absolute = Math.abs(value);

        let levelAbove = 1024;
        while (absolute > levelAbove) {
            levelAbove *= 1024;
        }
        let levelBelow = levelAbove / 1024;

        return levelBelow;
    }



    private static makeStepBase(range: number): number {
        if (range == 1) {
            return 0.1;
        }
        if (range == 2) {
            return 0.2;
        }
        if (range < 6) {
            return 0.5;
        }
        if (range < 11) {
            return 1;
        } if (range < 21) {
            return 2;
        }
        if (range < 51) {
            return 5;
        }
        if (range < 101) {
            return 10;
        }
        if (range < 201) {
            return 20;
        }
        if (range < 501) {
            return 50;
        }
        return 100;
    }

    private static makeBinaryTickValues(max: number, min: number = 0, includeZero: boolean = true): { ticks: number[], level: number, invertedPrecision: number } {
        let level = 1;
        if (includeZero) {
            if (max < 0) {
                max = 0;
            }
            if (min > 0) {
                min = 0
            }
        }
        if (max === 0 && min === 0) {

            return {
                ticks: [0, 1],
                level: 1,
                invertedPrecision: 1,
            };
        }
        if (Math.sign(max) == 1 && Math.sign(min) == -1) { //Nad osou i pod osou
            level = Math.min(Vega.findLevelBelow(max), Vega.findLevelBelow(min));
        } else if (Math.sign(max) == 1) { //Jen nad osou
            level = Vega.findLevelBelow(max);
        } else { //Jen pod osou
            level = Vega.findLevelBelow(min);
        }
        const topTick = Vega.findTopTick(max, level);
        const bottomTick = Vega.findBottomTick(min, level);
        if (topTick == bottomTick) {

            return {
                ticks: [topTick],
                level: level,
                invertedPrecision: 1,
            };
        }
        const range = (topTick - bottomTick) / level;
        const stepBase = Vega.makeStepBase(range);
        const first = (stepBase <= 1) ? bottomTick : Math.floor(bottomTick / stepBase) * stepBase;
        let tick = first;
        const ticks = [tick];
        const step = stepBase * level;
        while (tick <= topTick) {
            tick += step;
            ticks.push(tick);
        }
        return {
            ticks: ticks,
            level: level,
            invertedPrecision: (stepBase < 1) ? 10 : 1,
        };
    }

    private static checkMaxMin(max: number, min: number): boolean {
        if (!isFinite(max)) {
            console.warn(`Vega:checkMaxMin Warning: max (${max}) is not a finite number`);
            return false;
        }
        if (!isFinite(min)) {
            console.warn(`Vega:checkMaxMin Warning: min (${min}) is not a finite number`);
            return false;
        }
        if (max < min) {
            console.warn(`Vega:checkMaxMin Warning: min (${min}) is greater than max (${max})`);
            return false;
        }
        if (max === 0 && min === 0) {
            console.warn(`Vega:checkMaxMin Warning: max and min are both 0`);
            return false;
        }
        return true;
    }

    private static makeBinaryAxis(max: number, min: number = 0, includeZero: boolean = true): object | boolean {
        if (Vega.checkMaxMin(max, min) === false) {

            return false;
        }
        const { ticks, level, invertedPrecision } = Vega.makeBinaryTickValues(max, 0, includeZero);
        const prefix = MetricTools.makeBinaryPrefix(level);
        const format = (invertedPrecision == 10) ? '.1f' : ',d';

        return {
            values: ticks,
            labelExpr: `format(round(datum.value / ${level / invertedPrecision}) / ${invertedPrecision}, "${format}") + "${prefix}"`,
        }
    }

    private static makeVegaSchemaBase(width: number = 460, height: number) {
        const schema = {
            "$schema": "https://vega.github.io/schema/vega-lite/v5.json",
            "title": undefined,
            "data": {
                "values": [],
            },
            "layer": [
                {
                    "mark": {
                        "type": "line",
                        "strokeWidth": 1,
                        "clip": true,
                    } as object | string,
                    "encoding": {
                        "x": {
                            "field": "time",
                            "type": "temporal",
                            "timeUnit": undefined,
                            "title": null,
                            "axis": {
                                "labelFontSize": 6,
                                "labelAngle": undefined
                            },
                        },
                        "y": {
                            "scale": {
                                "padding": 0
                            },
                            "field": "value",
                            "type": "quantitative",
                            "axis": {
                                "title": "",
                                "titleFontWeight": "normal",
                                "titleFontSize": 7,
                                "labelFontSize": 6,
                            },
                        },
                        "color": {
                            "field": "internalId",
                            "title" : "Item",
                            "type": "nominal",
                            "scale": {
                                "domain": [],
                                "range": [],
                            },
                            "legend": {
                              "title": "Item",
                              "direction": "vertical",
                              "orient": "bottom",
                              "labelExpr": "",
                              "labelLimit" : 0,
                            }
                        }
                    },
                },
            ],
            "autosize": {
                "type": "fit-x",
                "contains": "padding",
            },
            "width": width,
        };
        if (height) {
            schema['height'] = height;
            schema.autosize.type = "fit";
        }
        return schema;
    }

    private static makeYAxisLabelFormat(max: number, min: number, usePrefix = false) {
        max = (max > 0) ? max : 0;
        min = (min < 0) ? min : 0;
        if (usePrefix && (Math.max(Math.abs(max), Math.abs(min))) > 1000) {

            return '~s';
        }
        const range = max - min;
        if (range < 7) {

            return '.1f';
        }
        return ',.15~g';
    }


    private static makeAlertLimitLine(alertLimit: number) {
        return {
            "data": {
                "values": [{}]
            },
            "encoding": {
                "y": { "datum": alertLimit }
            },
            "layer": [{
                "mark": "rule"
            }, {
                "mark": {
                    "type": "text",
                    "align": "right",
                    "baseline": "bottom",
                    "dx": -2,
                    "dy": -2,
                    "x": "width",
                    "text": ""
                }
            }]
        }
    }

    private static makeAlertDaysToThresholdLine(thresholdTime: string) {
        return {
            "data": {
                "values": [{ "time": thresholdTime }]
            },
            "encoding": {
                "x": {
                    "field": "time",
                    "type": "temporal",
                    "timeUnit": "utcyearmonthdatehoursminutes"
                },
            },
            "layer": [{
                "mark": {
                    "type": "rule",
                    "size": 1,
                }
            }]
        };
    }

    private static makeAlertAnomalyArea(values) {
        let anomalies: TimeDataPoint[] = [];
        for (const value of values) {
            if (value.anomaly) {
                anomalies.push({
                    time: value.time,
                    value: value.maxValue ? value.maxValue : 1,
                    item: value.item,
                    metric: value.metric,
                    anomaly: value.anomaly,
                    maxValue: 0,
                    internalId: value.internalId,
                });
            }
        }

        return {
            "data": {
                "values": anomalies
            },
            "encoding": {
                "y": {},
                "x": {},
                "color": {
                    "scheme": {
                        "domain": anomalies.map( anomaly => anomaly.internalId),
                    },
                    "scale": {
                        "domain": [],
                        "range": [],
                    },
                }
            },
            "layer": [{
                "mark": {
                    "opacity": 0.4,
                    "type": "area",
                    "clip": true,
                    "color": Color.reporter.vega.highlight,
                    "align": "right",
                    "baseline": "bottom",
                    "dx": -2,
                    "dy": -2,
                    "x": "width",
                    "text": ""
                }
            }]
        }
    }

    private static makeAlertPredictionLine(values: TimeDataPoint[]) {
        return {
            "data": {
                "values": values
            },
            "encoding": {
                "y": {
                    "scale": {}
                },
                "x": {
                    "timeUnit": "utcyearmonthdatehoursminutes",
                },
                "color": {
                    "scheme": {
                        "domain": values.map(value => value.internalId),
                    },
                    "scale": {
                        "domain": [],
                        "range": [],
                    },
                }
            },
            "layer": [{
                "mark": {
                    "type": "line",
                    "clip": true,
                    "color": Color.reporter.vega.highlight,
                    "align": "right",
                    "baseline": "bottom",
                    "dx": -2,
                    "dy": -2,
                    "x": "width",
                    "text": ""
                }
            }]
        };
    }


    static makeImgVegaData(values: { data: TimeDataPoint[], prediction: TimeDataPoint[]; }, metricSpecification: Partial<IMetric>, itemLabels: { uuid: string, label: string, metric?: string, internalId?: string; }[], stacked: boolean, max: number, width: number, height?: number, alertLimit?: number, includeLegend?: boolean, graphTitle?: string, alertingOptions?: { legendTitle?: string, limitText?: string, daysToThreshold?: string; }): object {
        const min = 0; //Y axis placement should always be zeroed, until we decide to add negative values/multimetric graphs
        const schema = Vega.makeVegaSchemaBase(width, height);
        if (!alertingOptions){
            schema.layer[0].encoding.color.legend.direction = undefined;
            schema.layer[0].encoding.color.legend.orient = undefined;
        }
        schema.title = graphTitle ? graphTitle : undefined;
        schema.layer[0].encoding.color.title = alertingOptions ? alertingOptions.legendTitle : undefined;
        schema.data.values = values.data;
        schema.layer[0].encoding.x.timeUnit = "utcyearmonthdatehoursminutes";
        schema.layer[0].encoding.y.axis.title = Vega.makeYAxisTitle(metricSpecification);
        schema.layer[0].encoding.color.scale.domain = itemLabels.map(item => item.internalId);
        schema.layer[0].encoding.color.scale.range.push(...Color.colors);
        const msUnit = metricSpecification && 'unit' in metricSpecification && metricSpecification.unit ? metricSpecification.unit : undefined;
        switch (MetricTools.getUnitPrefixBase(msUnit, 'graphYAxis')) {
            case UNIT_PREFIX_BASE.noprefix:
                schema.layer[0].encoding.y.axis['format'] = Vega.makeYAxisLabelFormat(max, min, false);
                break;
            case UNIT_PREFIX_BASE.base10:
                schema.layer[0].encoding.y.axis['format'] = Vega.makeYAxisLabelFormat(max, min, true);
                break;
            case UNIT_PREFIX_BASE.base2:
                const binaryAxis = Vega.makeBinaryAxis(max, min, true);
                if (binaryAxis) {
                    Object.assign(schema.layer[0].encoding.y.axis, binaryAxis);
                } else {
                    schema.layer[0].encoding.y.axis['format'] = Vega.makeYAxisLabelFormat(max, min, false);
                }
        }

        if (msUnit == "percent") {
            schema.layer[0].encoding.y.scale['domain'] = [0, 101];
        } else {
            const yAxisCap = 1.1;
            let axisTop = max;
            if (alertLimit !== undefined && isFinite(alertLimit)) {
                axisTop = Math.max(axisTop, alertLimit);
            }
            if (isFinite(axisTop) && axisTop > 0) {
                schema.layer[0].encoding.y.scale['domainMax'] = axisTop * yAxisCap;
            }
        }

        if (stacked) {
            schema.layer[0].mark = { type: 'area', clip: true };
            schema.layer[0].encoding.y['aggregate'] = 'sum';
        }

        if (!includeLegend) {
            schema.layer[0].encoding.color.legend = null;
        } else {
            let string = "";
            for (const itemIlabel of itemLabels) {
                itemIlabel.label = itemIlabel.label.includes('[]') ? itemIlabel.label.replace('[]','') : itemIlabel.label;
                string += `datum.label == '${itemIlabel.internalId}' ? '${itemIlabel.label}' : `;
            }
            string += `datum.label`;
            schema.layer[0].encoding.color.legend.labelExpr = string;
        }

        if (values.data.some(value => value.anomaly)) {
            let anomalyLayer = Vega.makeAlertAnomalyArea(values.data);
            anomalyLayer.encoding.color.scale.domain = itemLabels.map(item => item.uuid);
            anomalyLayer.encoding.x = schema.layer[0].encoding.x;
            anomalyLayer.encoding.y = schema.layer[0].encoding.y;
            schema.layer.push(anomalyLayer as any);
            schema.layer[0].encoding.color.scale.domain.push("Anomaly");
            schema.layer[0].encoding.color.scale.range[schema.layer[0].encoding.color.scale.domain.length-1] = Color.reporter.vega.highlight;
        }

        if (values.prediction.length) {
            let predictionLayer = Vega.makeAlertPredictionLine(values.prediction);
            predictionLayer.encoding.color.scale.domain = itemLabels.map(item => item.uuid);
            predictionLayer.encoding.x = schema.layer[0].encoding.x;
            predictionLayer.encoding.y = schema.layer[0].encoding.y;
            predictionLayer.encoding.x.timeUnit = "utcyearmonthdatehoursminutes";
            schema.layer.push(predictionLayer as any);
            schema.layer[0].encoding.color.scale.domain.push("Prediction");
            schema.layer[0].encoding.color.scale.range[schema.layer[0].encoding.color.scale.domain.length - 1] = Color.reporter.vega.highlight;
        }

        if (alertingOptions?.daysToThreshold) {
            schema.layer.push(Vega.makeAlertDaysToThresholdLine(alertingOptions.daysToThreshold) as any);
            schema.layer[0].encoding.color.scale.domain.push(`Days to Threshold`);
            schema.layer[0].encoding.color.scale.range[schema.layer[0].encoding.color.scale.domain.length - 1] = Color.palette.black;
        }

        if (alertLimit !== undefined) {
            schema.layer.push(Vega.makeAlertLimitLine(alertLimit) as any);
            schema.layer[0].encoding.x.axis.labelAngle = -25;
            schema.layer[0].encoding.color.scale.domain.push(`${alertingOptions && alertingOptions.limitText ? alertingOptions.limitText : "Limit"}`);
            schema.layer[0].encoding.color.scale.range[schema.layer[0].encoding.color.scale.domain.length-1] = Color.palette.black;
        }

        return schema;
    }

    static async createImageBuffer(vegaData: any, format: 'png' | 'svg' = 'png', timeoutMs: number = 30000) {
        try {
            const vega = require('vega');
            const lite = require('vega-lite');


            return await new Promise(function (resolve, reject) {
                const timeoutId = setTimeout(() => {
                    reject(new Error(`Graph generation timeout after ${timeoutMs}ms`));
                }, timeoutMs);

                try {
                    let vegaspec = lite.compile(vegaData).spec;
                    const view = new vega.View(vega.parse(vegaspec), {
                        loader: vega.loader(),
                        logLevel: vega.Error,
                        renderer: 'none'
                    });

                    if (format === 'png') {
                        view.toCanvas()
                            .then(canvas => {
                                clearTimeout(timeoutId);
                                // process node-canvas instance
                                // for example, generate a PNG stream to write
                                resolve(canvas.toBuffer());
                            })
                            .catch(function (err) {
                                clearTimeout(timeoutId);
                                reject(err);
                            });
                    } else { // if format === 'svg'
                        view.toSVG()
                            .then(result => {
                                clearTimeout(timeoutId);
                                resolve(result);
                            })
                            .catch(err => {
                                clearTimeout(timeoutId);
                                reject(err);
                            });
                    }
                } catch (err) {
                    clearTimeout(timeoutId);
                    reject(err);
                }

        })

        } catch (e) {
            console.error('Vega not installed' + e);
            return;
        }
    }
}
