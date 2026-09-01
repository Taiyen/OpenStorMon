import { Item } from "@xormon/common/architecture.dto";
import { ExporterLimits, ExporterValuesEnum, GranularityIntervalMap, MAIL_FREQUENCY } from "@xormon/common/constants/exporter.constants";
import { ExportCapacityRequestDTO, ExportConfigurationRequestDTO, ExportFormat, ExportMappingRequestDTO, ExportTimeseriesRequestDTO, ExportValuesRequestDTO, MailFrequency, MetricFilter, ExporterPartialPropTable } from "@xormon/common/exporter.dto";
import { getDataSource } from "@xormon/config/dataSource";
import { ItemProperty } from "@xormon/entity/itemProperty.entity";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { Metric } from "@xormon/service/metrics/Metric";
import { In } from "typeorm";
import { CustomGroupWrapper } from "../custom_group/CustomGroupWrapper";
import { ItemGroupWrapper } from "../custom_group/ItemGroupWrapper";
import { IMetricItem, MetricsWrapper } from "../metrics/MetricsWrapper";
import { ACLCheck } from "../acl/ACLCheck";
import { Request, Response } from 'express';
import { ClassKey } from "@const/class.constants";;
import { addRootParent, ObjectItemToArchItem } from "../metrics/Definitions";
import { StartEnd } from "@xormon/common/pageResponse.dto";
import { LastValueInterval, PerformanceBuilder } from "../metrics/PerformanceBuilder";
import { Prediction } from "../metrics/Prediction";
import { User } from "../users/User";
import { Settings } from "../configuration/Settings";
import { SettingKey } from "../../common/settings.dto";
import { Interval } from "../../common/timeseriesRequest.dto";

export interface ExporterTimeseriesData {
  items: Item[];
  metricsItems: IMetricItem;
  partialTable: ExporterPartialPropTable;
}

export interface ExporterConfigurationData {
  items: Item[];
  headers: string[];
  configurationItems: IConfigurationItem;
}

export interface IConfigurationItem {
  [item_id: string]: {
    [property_name: string]: string;
  }
}

export class Exporter {
  private static valuesSeparator: string;
  private static decimalSeparator: string;

  private static async getSeparators(request: Request) {
    const user = await User.getUserByRequest(request);

    this.valuesSeparator = user.configuration && user.configuration.csvSeparator ? user.configuration?.csvSeparator : undefined;
    this.decimalSeparator = user.configuration && user.configuration.decimalSeparator ? user.configuration?.decimalSeparator : undefined;
    if (this.valuesSeparator === undefined && this.decimalSeparator === undefined) {
      this.valuesSeparator = (await Settings.get({ keys: [SettingKey.GLOB.get('CSV_SEPARATOR')] })).GLOB_CSV_SEPARATOR || ';';
      this.decimalSeparator = (await Settings.get({ keys: [SettingKey.GLOB.get('DECIMAL_SEPARATOR')] })).GLOB_DECIMAL_SEPARATOR || '.';
    }
  }

  private formatValue(num: number | string): number | string {
    if (num === null || num === undefined) {
      return null;
    }
    //check if it is actually a string number...

    if (isNaN(Number(num))) {
      // If it's not a number, return it as is
      return num;
    }

    // If it's a string remove all newline characters
    if (typeof num === 'string') {
      num = num.replace(/[\r\n]+/g, ' ').trim();
      // If it's a number, format it
      if (Exporter.decimalSeparator && Exporter.decimalSeparator !== '.') {
        // Convert number to string with dot as decimal separator
        let parsedNum = parseFloat(num);
        if (isNaN(parsedNum)) {
          return num; // return original string if parsing fails
        }
        parsedNum = Math.round(parsedNum * (100)) / 100;
        let numStr = parsedNum.toString();
        // Replace dot with the desired decimal separator
        numStr = numStr.replace('.', Exporter.decimalSeparator);
        return numStr;
      }
      // Just round to 2 decimals
      let parsedNum = parseFloat(num);
      if (isNaN(parsedNum)) {
        return num; // return original string if parsing fails
      }
      num = Math.round(parsedNum * (100)) / 100;
      let numStr = num.toString();
      // Replace dot with the desired decimal separator
      numStr = numStr.replace('.', Exporter.decimalSeparator);
      return numStr;
    }
    return Math.round(num * (100)) / 100;
  }

  private static async loadItems(request: ExportTimeseriesRequestDTO | ExportConfigurationRequestDTO): Promise<Item[]> {
    let items: Item[] = [];
    if (request.uuids) {
      // backward comp.
      items = (await getDataSource().getRepository(ObjectItem).findBy({ item_id: In(request.uuids) })).map(item => {
        return {
          label: item.label,
          item_id: item.item_id,
          hw_type: item.hw_type,
        }
      })
    } else if (request.custom_group_id) {
      items = await CustomGroupWrapper.getItems(request.custom_group_id);
    } else {
      items = await ItemGroupWrapper.getItemsByData(request, request.subsystem, request.hw_type, request.class)
    }
    return this.addRootParent(items);
  }

  private static async addRootParent(items: Item[]): Promise<Item[]> {
    // merge select in the future
    return addRootParent(
      ObjectItemToArchItem(
        await getDataSource().getRepository(ObjectItem).find({
          where: {
            item_id: In(items.map(i => i.item_id))
          },
          relations: {
            parents: {
              _parent: true
            }
          }
        })
      )
    );
  }

  private static async applyFilter(items: Item[], filter: MetricFilter, start: number, end: number, overrideInterval?: Interval): Promise<Item[]> {
    const performaceBuilder = new PerformanceBuilder([filter.metric], items.map(item => item.item_id));
    const filteredItems = await performaceBuilder.getValueByOperator(filter.metric, filter.operator, filter.value, filter.any, start, end, overrideInterval);
    const itemsArray = Object.keys(filteredItems);

    return items.filter(item => itemsArray.includes(item.item_id));
  }

  static async mapping(exportRequest: ExportMappingRequestDTO, request: Request, format: ExportFormat, res?: Response, fileName?: string) {
    // load items
    let items = await this.loadItems(exportRequest);

    // ACL Check
    if (request) {
      const ids = await ACLCheck.filterItemsWithRequest(request, items.map(item => item.item_id));
      items = items.filter(item => ids.includes(item.item_id));
    }

    const fs = require('fs');

    let hosts = items.length >= 1
      ? await getDataSource().getRepository(ObjectItem).find({
        relations: {
          children: {
            _child: true
          },
          parents: {
            _parent: true
          },
          hw_type_entity: true
        },
        where: {
          hw_type_entity: {
            class: ClassKey.STORAGE
          },
          subsystem: 'host',
          item_id: exportRequest.subsystem === 'host'
            ? In(items.map(i => i.item_id))
            : undefined,
          parents: {
            _parent: {
              subsystem: 'device',
              item_id: exportRequest.subsystem === 'device'
                ? In(items.map(i => i.item_id))
                : undefined
            }
          },
          children: {
            child: exportRequest.subsystem === 'volume'
              ? In(items.map(i => i.item_id))
              : undefined,
            _child: {
              subsystem: 'volume'
            }
          }
        }
      })
      : [];

    // group by host
    let mappingData: { item_id: string, label: string, device: string, mapped: string[]; }[] = [];

    // volume mapping
    let volumeRows: { [key: string]: { volume: any, storage: any, hosts: any[]; }; } = {};

    for (const host of hosts) {
      if (exportRequest.subsystem === 'host' || exportRequest.subsystem === 'device') {
        mappingData.push({
          item_id: host.item_id,
          label: host.label,
          device: host.parents.find(p => p._parent.subsystem === 'device')?._parent?.label,
          mapped: host.children.map(ch => ch._child?.label)
        })
      } else if (exportRequest.subsystem === 'volume') {
        const storage = host.parents.find(parent => parent._parent.subsystem === 'device');
        const volumes = host.children.filter(child => child._child.subsystem === 'volume');
        for (const volume of volumes) {
          if (!volumeRows[volume._child.item_id]) {
            volumeRows[volume._child.item_id] = {
              volume: volume,
              storage: storage,
              hosts: []
            };
          }

          volumeRows[volume._child.item_id].hosts.push(host);
        }
      }
    }

    if (exportRequest.subsystem === 'volume') {
      for (const volumeId in volumeRows) {
        const row = volumeRows[volumeId];
        mappingData.push({
          item_id: row.volume._child.item_id,
          label: row.volume._child.label,
          device: row.storage?._parent?.label,
          mapped: row.hosts.map(host => host.label)
        });
      }
    }

    await this.getSeparators(request);
    const valuesSeparator = this.valuesSeparator || ',';
    const decimalSeparator = this.decimalSeparator || '.';

    if (format === 'csv') {
      let csv: string = '';
      if (exportRequest.subsystem === 'host' || exportRequest.subsystem === 'device') {
        csv = `host${valuesSeparator}device${valuesSeparator}volumes\n`;
      } else if (exportRequest.subsystem === 'volume') {
        csv = `volume${valuesSeparator}device${valuesSeparator}hosts\n`;
      }

      for (const item of mappingData) {
        csv += `${item.label}${valuesSeparator}${item.device}${valuesSeparator}${item.mapped.toString()}\n`;
      }

      if (fileName) {
        await fs.writeFileSync(fileName, csv);
      }

      return csv;
    } else if (!format || format === 'json') {

      if (fileName) {
        await fs.writeFileSync(fileName, JSON.stringify(mappingData, null, 2));
      }

      return mappingData;
    } else if (format === 'xlsx') {
      const ExcelJS = require('exceljs');
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet("Export");

      if (exportRequest.subsystem === 'host' || exportRequest.subsystem === 'device') {
        sheet.addRow(['host', 'device', 'volumes']);
      } else if (exportRequest.subsystem === 'volume') {
        sheet.addRow(['volume', 'device', 'hosts']);
      }

      for (const item of mappingData) {
        sheet.addRow([item.label, item.device, item.mapped.toString()]);
      }

      if (fileName) {
        await workbook.xlsx.writeFile(fileName);
      }

      if (res) {
        const fileName = 'export.xlsx';
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename=' + fileName);
        await workbook.xlsx.write(res);
        res.end();
      }

      return;
    }
  }

  static async timeseries(exportRequest: ExportTimeseriesRequestDTO, request?: Request): Promise<ExporterTimeseriesData> {

    // check valid request
    if (!this.isValid(exportRequest)) {
      return null;
    }

    // load exporter items
    let items = await this.loadItems(exportRequest);
    //if (items.length === 0) {
    //  return null;
    //}

    // ACL Check
    if (request) {
      const ids = await ACLCheck.filterItemsWithRequest(request, items.map(item => item.item_id));
      items = items.filter(item => ids.includes(item.item_id));
    }

    // for debug and backward comp.
    if (!Array.isArray(exportRequest.metric)) {
      exportRequest.metric = [exportRequest.metric];
    }

    // get interval
    let interval: Interval = 1440;
    if (exportRequest.overrideInterval) {
      interval = exportRequest.overrideInterval;
    } else {
      if ((Date.now() / 1000) - exportRequest.start < ExporterLimits.LIMIT_1M) {
        interval = 1;

        // check if min interval is 5
        const min5minutesInterval = MetricsWrapper.getMin5MinutesInterval();
        const hwTypes = [...new Set(items.map(item => item.hw_type))];
        if (hwTypes.some(hwType => min5minutesInterval.includes(hwType))) {
          interval = 5;
        }
      } else if ((Date.now() / 1000) - exportRequest.start < ExporterLimits.LIMIT_5M) {
        interval = 5
      } else if ((Date.now() / 1000) - exportRequest.start < ExporterLimits.LIMIT_1H) {
        interval = 60
      } else if ((Date.now() / 1000) - exportRequest.start < ExporterLimits.LIMIT_6H) {
        interval = 360
      }
    }

    if (exportRequest.granularity) {
      const granularityInterval = GranularityIntervalMap[exportRequest.granularity];
      if (granularityInterval >= interval || !interval) {
        interval = granularityInterval;
      }
    }

    // apply item filter according to the filter
    if (exportRequest.metricFilter && exportRequest.metricFilter.operator) {
      //backward comp.
      if (exportRequest.metricFilter.metric === undefined && exportRequest.metric.length === 1) {
        exportRequest.metricFilter.metric = exportRequest.metric[0];
      }

      items = await this.applyFilter(items, exportRequest.metricFilter, exportRequest.start, exportRequest.end, interval);
    }

    const perfBuilder = new PerformanceBuilder(exportRequest.metric, items.map(item => item.item_id));
    // get metrics data
    let metrics = {};

    switch (exportRequest.values) {
      case ExporterValuesEnum.last:
        metrics = await perfBuilder.getLastValuesForTimeRange(exportRequest.start, exportRequest.end);
        break;
      case ExporterValuesEnum.all:
        metrics = await perfBuilder.getTimeseries(exportRequest.start, exportRequest.end, undefined, undefined, interval);
        break;
      case ExporterValuesEnum.avg:
        metrics = (await perfBuilder.aggregates(exportRequest.start, exportRequest.end, [exportRequest.values], interval)).transormAggregateToSingleType(exportRequest.values);
        break;
      case ExporterValuesEnum.max:
        metrics = (await perfBuilder.aggregates(exportRequest.start, exportRequest.end, [exportRequest.values], interval)).transormAggregateToSingleType(exportRequest.values);
        break;
      default:
        metrics = await perfBuilder.getTimeseries(exportRequest.start, exportRequest.end, undefined, undefined, interval);
        break;
    }

    // filter data
    for (const itemId in metrics) {
      for (const metric in metrics[itemId]) {
        if (metric === 'agent_id') {
          delete metrics[itemId][metric];
          continue
        }
        for (const time in metrics[itemId][metric]) {
          const timestamp = new Date(time).getTime() / 1000;
          if (timestamp < exportRequest.start || timestamp > exportRequest.end) {
            delete metrics[itemId][metric][time];
          }
        }
      }
    }

    const partialTable: ExporterPartialPropTable = { values: {}, headers: [] };
    if (exportRequest?.graphProperties?.length) {
      //prepare partial table rows

      partialTable.headers = exportRequest.graphProperties.map(p => p.label);

      let i = 0;
      for (const propSet of exportRequest.graphProperties) {
        for (const item_id in propSet.values) {
          const value = propSet.values[item_id];
          if (!partialTable.values[item_id]) {
            partialTable.values[item_id] = Array(partialTable.headers.length).fill(null);
          }
          partialTable.values[item_id][i] = value.value;
        }
        i++;
      }
    }

    return {
      items: items,
      metricsItems: metrics,
      partialTable: partialTable
    };
  }

  static async configuration(exportRequest: ExportConfigurationRequestDTO, request: Request, format: ExportFormat, res?: Response, fileName?: string) {

    // check valid request
    if (!this.isValid(exportRequest)) {
      return null;
    }

    // load exporter items
    let items = await this.loadItems(exportRequest);
    if (items.length === 0) {
      return null;
    }

    const fs = require('fs');

    // ACL Check
    if (request) {
      const ids = await ACLCheck.filterItemsWithRequest(request, items.map(item => item.item_id));
      items = items.filter(item => ids.includes(item.item_id));
    }

    // Load conf def
    const definitions = items[0] ? await MetricsWrapper.getConfigurationFindClass(items[0].hw_type, items[0].subsystem) : {};

    const itemProperties = await getDataSource().getRepository(ItemProperty).findBy({
      item_id: In(items.map(item => item.item_id)),
      property_name: exportRequest.properties !== undefined
        ? In(exportRequest.properties)
        : undefined
    });
    const headers = itemProperties.reduce((found, next) => {
      if (!found.includes(next.property_name)) {
        found.push(next.property_name);
      }
      return found;
    }, []);

    let configurationItems: IConfigurationItem = {};
    for (const itemProperty of itemProperties) {
      if (configurationItems[itemProperty.item_id]) {
        configurationItems[itemProperty.item_id][itemProperty.property_name] = itemProperty.property_value;
      } else {
        configurationItems[itemProperty.item_id] = {
          [itemProperty.property_name]: itemProperty.property_value
        };
      }
    }

    if (format === 'csv') {
      await this.getSeparators(request);
      const valuesSeparator = this.valuesSeparator || ',';
      const decimalSeparator = this.decimalSeparator || '.';

      let csv = `item_id${valuesSeparator}label${valuesSeparator}parent`;
      headers.forEach(header => {
        csv += `${valuesSeparator}${header}${definitions[header]?.shortcut ? ` [${definitions[header].shortcut}]` : ''}`;
      })

      items.forEach(item => {
        csv += `\n${item.item_id}${valuesSeparator}${item.label}${valuesSeparator}${item.root_parent ? item.root_parent.label : ''}`
        headers.forEach(header => {
          if (configurationItems[item.item_id] && configurationItems[item.item_id][header]) {
            csv += `${valuesSeparator}${configurationItems[item.item_id][header]}`;
          } else {
            csv += `${valuesSeparator}`
          }
        });
      })

      if (fileName) {
        await fs.writeFileSync(fileName, csv);
      }

      return csv;
    } else if (!format || format === 'json') {
      let data = [];
      for (const item of items) {
        data.push({
          item_id: item.item_id,
          label: item.label,
          parent: item.root_parent ? item.root_parent.label : undefined,
          configuration: configurationItems[item.item_id]
        })
      }

      if (fileName) {
        await fs.writeFileSync(fileName, JSON.stringify(data, null, 2));
      }

      return data;
    } else if (format === 'xlsx') {
      const ExcelJS = require('exceljs');
      const workbook = new ExcelJS.Workbook();

      const sheet = workbook.addWorksheet("Export");

      let header = ['item_id', 'label', 'parent'];
      headers.forEach(h => {
        header.push(`${h}${definitions[h]?.shortcut ? ` [${definitions[h].shortcut}]` : ''}`)
      })
      sheet.addRow(header);

      for (const item of items) {
        let row = [item.item_id, item.label, item.root_parent ? item.root_parent.label : ''];
        headers.forEach(header => {
          if (configurationItems[item.item_id] && configurationItems[item.item_id][header]) {
            row.push(configurationItems[item.item_id][header])
          } else {
            row.push(null)
          }
        });
        sheet.addRow(row);
      }

      if (fileName) {
        await workbook.xlsx.writeFile(fileName);
      }

      if (res) {
        const fileName = 'export.xlsx';
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename=' + fileName);
        await workbook.xlsx.write(res);
        res.end();
      }

      return;
    }
  }

  static async capacity(exportRequest: ExportCapacityRequestDTO, request: Request, format: ExportFormat, res: Response, oItems?: ObjectItem[]) {

    await this.getSeparators(request);
    const valuesSeparator = this.valuesSeparator || ',';
    const decimalSeparator = this.decimalSeparator || '.';

    if (oItems) {
      exportRequest.uuids = oItems.map(i => i.item_id);
    }

    // load exporter items
    let items = await this.loadItems(exportRequest);
    if (items.length === 0) {
      return null;
    }

    // ACL Check
    if (request) {
      const ids = await ACLCheck.filterItemsWithRequest(request, items.map(item => item.item_id));
      items = items.filter(item => ids.includes(item.item_id));
    }

    const hw_type_map = {};
    for (const item of items) {
      hw_type_map[item.item_id] = item.hw_type;
    }

    let metrics = ['capacity_free', 'capacity_used', 'capacity_total', 'data_reduction_ratio', 'dedupe_ratio', 'virtual_capacity_total', 'capacity_oversubscr', 'capacity_allocated', 'sum_capacity_used'];
    const perfBuilder = new PerformanceBuilder(metrics, items.map(i => i.item_id));
    const data: { [item_id: string]: { [metric: string]: number | string } } = await perfBuilder.getLastValues(LastValueInterval.LAST_HOUR);

    const isAnalyzerActive = await Prediction.isAnalyzerActive();
    if (isAnalyzerActive) {
      const predictionData = await Prediction.getCapacityTableData(
        (await getDataSource().getRepository(ObjectItem).findBy({ item_id: In(items.map(i => i.item_id)) })),
        'capacity_used', 'capacity_total'
      );
      metrics.push('days_to_90%', 'days_to_100%');

      for (const itemId in predictionData) {
        if (data[itemId]) {
          data[itemId]['days_to_90%'] = predictionData[itemId]['time_to_less'];
          data[itemId]['days_to_100%'] = predictionData[itemId]['time_to_full'];
        }
      }
    }

    metrics = metrics.filter(m => !['sum_capacity_used', 'capacity_allocated'].includes(m));

    if (format === 'csv') {

      let csv = `item_id${valuesSeparator}label${valuesSeparator}parent`;
      metrics.forEach(metric => {
        csv += `${valuesSeparator}${metric}`;
      })

      items.forEach(item => {
        csv += `\n${item.item_id}${valuesSeparator}${item.label}${valuesSeparator}${item.root_parent ? item.root_parent.label : ''}`
        metrics.forEach(metric => {
          let use_metric = metric
          if (hw_type_map[item.item_id] === '3par' && (metric === 'capacity_total' || metric === 'capacity_used') && exportRequest.subsystem === "pool") {
            use_metric = metric === 'capacity_total' ? 'capacity_allocated' : 'sum_capacity_used';
          }
          // Apply formatting to numbers in data array using the formatNumber method

          if (data[item.item_id] && data[item.item_id][use_metric]) {
            let value = this.prototype.formatValue(data[item.item_id][use_metric]);
            csv += `${valuesSeparator}${value}`;
          } else {
            csv += `${valuesSeparator}`
          }
        });
      })

      return csv;
    } else if (!format || format === 'json') {
      let jData = [];
      for (const item of items) {
        if (data[item.item_id]?.['bucket']) {
          delete data[item.item_id]['bucket'];
        };
        if (hw_type_map[item.item_id] === '3par') {
          data[item.item_id]['capacity_used'] = data[item.item_id]['sum_capacity_used'];
          data[item.item_id]['capacity_total'] = data[item.item_id]['capacity_allocated'];
          delete data[item.item_id]['sum_capacity_used'];
          delete data[item.item_id]['capacity_allocated'];
        }
        jData.push({
          item_id: item.item_id,
          label: item.label,
          parent: item.root_parent ? item.root_parent.label : undefined,
          data: data[item.item_id]
        })
      }
      return jData;
    } else if (format === 'xlsx') {
      const ExcelJS = require('exceljs');
      const workbook = new ExcelJS.Workbook();

      const sheet = workbook.addWorksheet("Export");

      let header = ['item_id', 'label', 'parent'];
      metrics.forEach(m => {
        header.push(m)
      })
      sheet.addRow(header);

      for (const item of items) {
        let row = [item.item_id, item.label, item.root_parent ? item.root_parent.label : ''];
        metrics.forEach(metric => {
          let use_metric = metric
          if (hw_type_map[item.item_id] === '3par' && (metric === 'capacity_total' || metric === 'capacity_used')) {
            use_metric = metric === 'capacity_total' ? 'capacity_allocated' : 'sum_capacity_used';
          }
          if (data[item.item_id] && data[item.item_id][use_metric]) {
            row.push(data[item.item_id][use_metric].toString())
          } else {
            row.push(null)
          }
        });
        sheet.addRow(row);
      }

      const fileName = 'export.xlsx';
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename=' + fileName);
      await workbook.xlsx.write(res);
      res.end();
    }
  }

  static async valuesToCsv(exportRequest: ExportValuesRequestDTO, request?: Request): Promise<string> {

    try {
      await this.getSeparators(request);
    } catch (e) {
      console.log(e);
    }
    const valuesSeparator = this.valuesSeparator || ',';
    const decimalSeparator = this.decimalSeparator || '.';

    let csv = '';
    exportRequest.headers.forEach((header, idx) => {
      csv += idx === 0 ? `${header}` : `${valuesSeparator}${header}`;
    })
    csv += `\n`;

    exportRequest.values.forEach(row => {
      row.forEach((column, idx) => {

        if (column !== null && column !== undefined) {
          let value = this.prototype.formatValue(column);
          csv += idx === 0 ? `${value}` : `${valuesSeparator}${value}`;
        } else {
          csv += `${valuesSeparator}`;
        }
      });
      csv += `\n`;
    })
    return csv;
  }

  static async valuesToJson(exportRequest: ExportValuesRequestDTO, request?: Request): Promise<any[]> {

    let jsons = [];
    for (const row of exportRequest.values) {
      let json = {};
      for (let i = 0; i < exportRequest.headers.length; i++) {
        json[exportRequest.headers[i]] = row[i];
      }
      jsons.push(json);
    }

    return jsons;
  }

  static async valuesToXlsx(exportRequest: ExportValuesRequestDTO, request: Request, res: Response) {
    const ExcelJS = require('exceljs');
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Export");
    const header = exportRequest.headers;
    sheet.addRow(header);
    exportRequest.values.forEach(row => {
      sheet.addRow(row);
    })
    const fileName = 'export.xlsx';
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename=' + fileName);
    await workbook.xlsx.write(res);
    res.end();
  }

  static isValid(request: ExportTimeseriesRequestDTO) {
    //return !(!request.uuids && (!request.regex || !request.hw_type || !request.subsystem) && (!request.regex || !request.parent || !request.subsystem) && !request.custom_group_id)
    return true;
  }

  static getTimeseriesInterval(data: ExportTimeseriesRequestDTO, freq: MailFrequency): StartEnd {
    let start: number;
    let end: number;

    if (data.interval !== undefined) {
      const d = new Date();
      if (data.interval) {
        d.setHours(0, 0, 0, 0);
        end = d.getTime();
      } else {
        end = d.getTime();
      }
      switch (freq) {
        case MAIL_FREQUENCY.daily:
          if (data.interval) {
            d.setDate(d.getDate() - 1)
            start = d.getTime();
          } else {
            start = end - (1 * 24 * 60 * 60 * 1000);
          }
          break;
        case MAIL_FREQUENCY.weekly:
          if (data.interval) {
            d.setDate(d.getDate() - 7)
            start = d.getTime();
          } else {
            start = end - (7 * 24 * 60 * 60 * 1000);
          }
          break;
        case MAIL_FREQUENCY.monthly:
          if (data.interval) {
            d.setMonth(d.getMonth() - 1);
            start = d.getTime();
          } else {
            start = end - (31 * 24 * 60 * 60 * 1000);
          }
          break;
        case MAIL_FREQUENCY.yearly:
          if (data.interval) {
            d.setFullYear(d.getFullYear() - 1);
            start = d.getTime();
          } else {
            start = end - (365 * 24 * 60 * 60 * 1000);
          }
          break;
      }
      // ms to s
      start = start / 1000;
      end = end / 1000;
    }

    return {
      start: start,
      end: end
    };
  }
}