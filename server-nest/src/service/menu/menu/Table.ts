import { BOX_TYPE } from '@const/pageResponse.constants';
import { SHORTCUT } from '@const/subsystemMetricsResponse.constants';
import { Export, TableBox, TableCell, TableHeader, TablePivotBox, TableStyleClass, UnitPrefix } from '@dto/pageResponse.dto';
import { Unit } from '@dto/subsystemMetricsResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { CustomTable } from '@xormon/entity/customTable.entity';
import { ItemProperty } from '@entity/itemProperty.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { Item } from '@xormon/service/configuration/Item';
import { ClassKey } from '@const/class.constants';
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { In, Repository } from 'typeorm';
import { URL } from './URL';
import { IConfiguration } from '@xormon/service/metrics/Classes';
import { Color } from '@const/color.constants';
import { TableBase } from './TableBase';

export class PropertiesTableDefinition {
  order: number;
  header: string;
  property: string;
  url?: string;
  number?: boolean;
  unit?: Unit;
  shortcut?: string;
}

export class HeaderDefinition {
  value: string;
  wrappedValue?: string;
  number?: boolean;
  unit?: Unit;
  shortcut?: string;
  headerIndex?: number;
  property?: string;
  url?: string;
  styleClass?: TableStyleClass;
  decimal?: number;
  prefix?: UnitPrefix;
  multiplier?: 1024 | 1000;
  sort?: 'desc' | 'asc';
  trim?: boolean;
  newLines?: boolean;
  linuxMpath?: boolean;
  trimLength?: number;
  disable?: {
    search?: boolean;
    sort?: boolean;
  };
  tags?: boolean;
  invertColors?: boolean;
}

export class Properties {
  headerIndex?: number;
  property: string;
  url?: string;
}

export interface ITableColumn extends Omit<TableCell, "value" | "url"> {
  value: (string | number) | (string | number)[];
  url?: string | string[];
}

export type KeyIdMap = { [key: string | number]: string; };

const HEATMAP_DECIMAL_PLACES = 1;

export class Table extends TableBase {
  private header: TableHeader[] = [];
  private rows: TableCell[][] = [];
  private properties: Properties[] = [];
  private definition: PropertiesTableDefinition[];
  private exportProperties: string[] = [];
  private exportIds: string[] = [];
  private exportLabel: string;
  private exportBox: boolean = false;
  private itemProperties = getDataSource().getRepository(ItemProperty);
  private objectItemsRepository = getDataSource().getRepository(ObjectItem);
  private lastIndex = 0;
  private orientation: 'vertical' | 'horizontal' = 'horizontal';
  private reloadMinutes: number;
  private stretch: boolean = false;
  private group: string;

  constructor() {
    super();
  }

  setGroup(group: string) {
    this.group = group;
    return this;
  }

  setOrientation(orientation: 'vertical' | 'horizontal') {
    this.orientation = orientation;
  }

  setBoxExport(fileName?: string) {
    this.exportBox = true;
    this.exportLabel = fileName;
  }

  addHeaderKeys(headerKeys: string[]) {
    headerKeys.forEach((key) => {
      this.header.push({
        order: this.lastIndex++,
        value: key,
        wrappedValue: undefined,
        number: false,
        unit: undefined,
        shortcut: undefined,
        styleClass: undefined,
        decimal: undefined,
        prefix: undefined,
        multiplier: undefined,
        sort: undefined,
        trim: true,
        newLines: false,
        linuxMpath: false,
        trimLength: undefined,
        disable: {
          search: false,
          sort: false
        }
      });
    });
    return this;
  }

  isEmpty() {
    return this.rows.length === 0;
  }

  // constructor(definition: PropertiesTableDefinition[]) {
  //   this.definition = definition;
  //   for (const def of definition) {
  //     this.header.push({
  //       order: def.order,
  //       text: def.header,
  //       number: def.number ? def.number : false,
  //       unit: def.unit ? def.unit : undefined,
  //       shortcut: def.unit && SHORTCUT[def.unit] ? SHORTCUT[def.unit] : undefined,
  //     });
  //   }
  // }

  addHeader(header: HeaderDefinition) {
    this.header.push({
      order: this.lastIndex,
      value: header.value,
      wrappedValue: header.wrappedValue ? header.wrappedValue : undefined,
      number: header.number ? header.number : false,
      unit: header.unit ? header.unit : undefined,
      shortcut: header.unit && SHORTCUT[header.unit] ? SHORTCUT[header.unit] : undefined,
      styleClass: header.styleClass ? header.styleClass : undefined,
      decimal: header.decimal !== undefined ? header.decimal : undefined,
      prefix: header.prefix ? header.prefix : undefined,
      multiplier: header.multiplier ? header.multiplier : undefined,
      sort: header.sort ? header.sort : undefined,
      trim: header.number === true
        ? false
        : header.trim !== undefined
          ? header.trim
          : true,
      newLines: header.newLines,
      linuxMpath: header.linuxMpath,
      trimLength: header.trimLength,
      disable: header.disable,
      tags: header.tags ? header.tags : false,
      invertColors: header.invertColors ? header.invertColors : false
    });
    if (header.property) {
      this.properties.push({
        headerIndex: this.lastIndex,
        property: header.property,
        url: header.url ? header.url : undefined,
      });
    }
    this.lastIndex++;
    return this;
  }

  addExport(itemIds: string[], properties: string[], exportLabel?: string, exportIdMap?: KeyIdMap) {
    this.exportLabel = exportLabel
      ? exportLabel
      : this.header[0]
        ? 'export-table-' + this.header[0].value
        : 'export-table';
    this.exportProperties = properties;
    this.exportIds = itemIds;
  }


  sortByIndex(i: number, rev: boolean = false, isString: boolean = false): void {
    if (this.header.length < i + 1) {
      console.warn("The table is sorted by the non-existent column index");
      return;
    }

    this.rows.sort((a, b) => {
      const reverseOrderMultiplier = rev ? -1 : 1;

      if (isString) {
        return (a[i].value[0] as string).localeCompare(
          b[i].value[0] as string,
          undefined,
          { numeric: true, sensitivity: 'base' }
        ) * reverseOrderMultiplier;
      } else {
        return (a[i].value[0] === null || Number.isNaN(a[i].value[0])) ? 1 :
          (b[i].value[0] === null || Number.isNaN(b[i].value[0])) ? -1 :
            (a[i].value[0] < b[i].value[0]) ? 1 * reverseOrderMultiplier :
              (a[i].value[0] > b[i].value[0]) ? -1 * reverseOrderMultiplier :
                0;
      }
    });


  }

  sortByValues(i: number, values: string[], rev: boolean = false): void {
    let mapping: { [value: string]: number; } = {};
    let idx = 0;
    for (const value of values) {
      mapping[value] = idx;
      idx++;
    }
    for (const row of this.rows) {
      if (mapping[row[i].value?.[0]] === undefined) {
        mapping[row[i].value?.[0]] = idx;
        idx++;
      }
    }
    if (rev) {
      this.rows.sort((a, b) => (mapping[a[i].value[0]] > mapping[b[i].value[0]]) ? 1 : ((mapping[b[i].value[0]] > mapping[a[i].value[0]]) ? -1 : 0));
    } else {
      this.rows.sort((a, b) => (mapping[a[i].value[0]] < mapping[b[i].value[0]]) ? 1 : ((mapping[b[i].value[0]] < mapping[a[i].value[0]]) ? -1 : 0));
    }
  }

  async propertiesTableSimple(item_id: string, properties: string[]) {
    const propertiesFromDB = await this.itemProperties.findBy({ item_id: item_id });
    let reformattedProperties = {};
    for (const propertyFromDB of propertiesFromDB) {
      reformattedProperties[propertyFromDB.property_name] = propertyFromDB.property_value;
    }

    let order = 0;
    let row: TableCell[] = [];
    for (const property of properties) {
      row.push({
        order: order,
        value: reformattedProperties[property] ? reformattedProperties[property] : null,
      });
      order++;
    }
    this.rows.push(row);
  }

  async addPropertiesItems(itemIds: string[]) {
    let relations = {
      'properties': true
    };
    let where = {
      'item_id': In(itemIds)
    };

    let parentSubsystem: string;
    if (this.properties.find(property => property.property.includes("{{parent:"))) {
      parentSubsystem = this.properties.find(property => property.property.includes("{{parent:")).property.split("{{parent:")[1].replace("}}", "");
      relations['parents'] = {
        '_parent': true
      };
      where['parents'] = {
        '_parent': {
          'subsystem': parentSubsystem
        }
      };
    }

    const itemsWithProperties = await this.objectItemsRepository.find({
      relations: relations,
      where: where
    });


    // export csv
    const exportProperties: string[] = [];
    this.properties.forEach(property => {
      if (!property.property.includes("{{")) {
        exportProperties.push(property.property);
      }
    });
    this.exportProperties = exportProperties;
    this.exportIds = itemIds;
    this.exportLabel = itemsWithProperties[0]
      ? 'export' + itemsWithProperties[0].hw_type + "-" + itemsWithProperties[0].subsystem + "-configuration"
      : 'export-configuration';


    for (const itemWithProperty of itemsWithProperties.sort((a, b) => (a.label.localeCompare(b.label, 'en', { numeric: true }) < b.label.localeCompare(a.label, 'en', { numeric: true }) ? -1 : 1))) {
      let order = 0;
      let row: TableCell[] = [];

      let reformattedProperties: { [key: string]: string; } = {};
      for (const propertyFromDB of itemWithProperty.properties) {
        reformattedProperties[propertyFromDB.property_name] = propertyFromDB.property_value;
      }

      for (const property of this.properties) {
        if (property.property.includes("{{parent:") && parentSubsystem) {
          const parentItem = itemWithProperty.parents.find(parent => parent._parent.subsystem === parentSubsystem);
          row.push({
            order: order,
            value: [parentItem._parent.label],
            url: [URL.generate(parentItem._parent.hw_type, parentItem._parent.subsystem, parentItem._parent.item_id, undefined, undefined, this.group)],
          });
        } else if (property.property.includes("{{this}}")) {
          row.push({
            order: order,
            value: [itemWithProperty.label],
            url: [URL.generate(itemWithProperty.hw_type, itemWithProperty.subsystem, itemWithProperty.item_id, undefined, undefined, this.group)],
          });
        } else {
          const _default = this.header[order].number ? null : ' ';
          row.push({
            order: order,
            value: reformattedProperties[property.property] ? [reformattedProperties[property.property]] : [_default],
            url: undefined,
          });
        }
        order++;
      }

      this.rows.push(row);
    }
  }

  async addPropertiesItem(item_id: string) {
    const propertiesFromDB = await this.itemProperties.findBy({ item_id: item_id });
    let reformattedProperties = {};
    for (const propertyFromDB of propertiesFromDB) {
      reformattedProperties[propertyFromDB.property_name] = propertyFromDB.property_value;
    }

    this.exportIds.push(item_id);
    if (this.properties.length >= 1 && this.exportProperties.length === 0) {
      this.exportProperties = this.properties.map(property => property.property);

      const item = await this.objectItemsRepository.findOneBy({ item_id: item_id });
      this.exportLabel = 'export-' + item.hw_type + "-" + item.subsystem + "-configuration";
    }

    let order = 0;
    let row: TableCell[] = [];
    for (const property of this.properties) {
      let url: string;
      if (property.url) {
        if (property.url === '{{this}}') {
          url = await new URL().generateFromUUID(item_id);
        } else if (property.url === '{{uuid}}') {
          url = await new URL().generateFromUUID(reformattedProperties[property.property]);
        } else if (property.url.includes('{{parent')) {
          let splitted = property.url.replace(/{{/g, '').replace(/}}/g, '').split(':', 3);
          let parent = await new Item(item_id).findParent(splitted[1], splitted[2]);
          if (parent) {
            url = URL.generate(splitted[1], splitted[2], parent.parent_id, undefined, undefined, this.group);
            reformattedProperties[property.property] = parent.parent_label;
          }
        }
      }
      if (this.header[order].number) {
        row.push({
          order: order,
          value: reformattedProperties[property.property] ? [+reformattedProperties[property.property]] : [null],
          url: url ? [url] : undefined,
        });
      } else {
        row.push({
          order: order,
          value: reformattedProperties[property.property] ? [reformattedProperties[property.property]] : [null],
          url: url ? [url] : undefined,
        });
      }
      order++;
    }
    this.rows.push(row);
  }

  addRow(data: ITableColumn[]) {
    if (data.length === this.header.length) {
      this.rows.push(data.map((column, index) => {
        const value = Array.isArray(column.value)
          ? column.value
          : [column.value];
        const url = Array.isArray(column.url)
          ? column.url
          : [column.url];
        const isHeatmap = this.header[index]?.styleClass === 'heatmap';
        const factor = 10 ** HEATMAP_DECIMAL_PLACES;
        return {
          ...column,
          value: isHeatmap
            ? value.map(v => typeof v === 'number' ? Math.round(v * factor) / factor : v)
            : value,
          url: url
        };
      }));
    }
    return this;
  }

  addRows(data: ITableColumn[][]) {
    for (const row of data) {
      if (row.length === this.header.length) {
        this.rows.push(row.map((column, index) => {
          const value = Array.isArray(column.value)
            ? column.value
            : [column.value];
          const url = Array.isArray(column.url)
            ? column.url
            : [column.url];
          const isHeatmap = this.header[index]?.styleClass === 'heatmap';
          const factor = 10 ** HEATMAP_DECIMAL_PLACES;
          return {
            ...column,
            value: isHeatmap
              ? value.map(v => typeof v === 'number' ? Math.round(v * factor) / factor : v)
              : value,
            url: url
          };
        }));
      }
    }
    return this;
  }

  setReload(minutes: number) {
    this.reloadMinutes = minutes;
  }

  setStretch() {
    this.stretch = true;
  }

  removeEmptyColumns() {
    const columnsToRemove: number[] = [];
    this.header.forEach((header, index) => {
      if (header.tags) {
        return;
      }
      let isEmpty = true;
      for (const row of this.rows) {
        if (row[index].value[0]) {
          isEmpty = false;
          break;
        }
      }
      if (isEmpty) {
        columnsToRemove.push(index);
      }
    });

    // Remove columns in reverse order to avoid index shifting
    columnsToRemove.sort((a, b) => b - a);
    for (const colIndex of columnsToRemove) {
      this.header.splice(colIndex, 1);
      for (let i = colIndex; i < this.header.length; i++) {
        this.header[i].order -= 1;
      }
      for (const row of this.rows) {
        row.splice(colIndex, 1);
        for (let i = colIndex; i < row.length; i++) {
          row[i].order -= 1;
        }
      }
    }
  }

  generate() {
    return {
      header: this.header,
      rows: this.rows,
      orientation: this.orientation,
      reload: this.reloadMinutes ?? undefined,
      stretch: this.stretch,
      label: this.label ?? undefined,
      visibleRows: this.visibleRows ?? undefined
    };
  }

  toRawCsv(): string {
    const headers = this.header.map(h => `"${h.value.replace(/"/g, '""')}"`).join(',');
    const values = this.rows.map(r => r.map(c => {
      const cellValue = c.value[0] !== null && c.value[0] !== undefined ? c.value[0].toString().replace(/"/g, '""') : '';
      return `"${cellValue}"`;
    }).join(',')).join('\n');
    return `${headers}\n${values}`;
  }

  generateBox(): TableBox {
    let _export: Export;
    if (this.exportBox) {
      let exportBody: { headers: string[], values: Array<string | number>[]; } = {
        headers: this.header.map(h => `${h.value}${h.shortcut ? " [" + h.shortcut + "]" : ""}`),
        values: this.rows.map(r => r.map(c => c.value.toString()))
      };
      _export = {
        fileName: this.exportLabel ? this.exportLabel : 'export',
        method: 'POST',
        url: '/api/exporter/v1/values',
        body: exportBody
      };
    } else if (this.exportProperties.length !== 0 && this.exportIds.length !== 0) {
      _export = {
        fileName: this.exportLabel ? this.exportLabel : 'export',
        method: 'POST',
        url: '/api/exporter/v1/values',
        body: this.generateExportBody()
      };
    } else {
      _export = {
        fileName: 'export',
        method: 'POST',
        url: '/api/exporter/v1/values',
        body: this.generateExportBody()
      };
    }

    return {
      type: BOX_TYPE.TableBox,
      header: this.header,
      rows: this.rows,
      fixedCols: this.fixedCols !== 0 ? this.fixedCols : undefined,
      orientation: this.orientation,
      export: _export,
      reload: this.reloadMinutes ?? undefined,
      stretch: this.stretch,
      label: this.label ?? undefined,
      visibleRows: this.visibleRows ?? undefined
    };
  }

  private generateExportBody = (isPivot: boolean = false) => {
    if (isPivot) {
      const pivotRow = this.rows[0] ? this.rows[0].map(c => {
        if (c.url && c.value.toString() === 'link') {
          return c.url.toString();
        } else {
          return c.value.toString();
        }
      }) : [];
      const pivotHeaders = this.header.map(h => `${h.value}${h.shortcut ? " [" + h.shortcut + "]" : ""}`);
      return {
        headers: ["Property", "Value"],
        values: pivotHeaders.map((h, idx) => {
          return [
            h,
            pivotRow[idx] ? pivotRow[idx].toString() : null
          ];
        })

      };
    }
    return {
      headers: this.header.map(h => `${h.value}${h.shortcut ? " [" + h.shortcut + "]" : ""}`),
      values: this.rows.map(r => r.map(c => {
        if (c.url && c.value.toString() === 'link') {
          return c.url.toString();
        } else {
          return c.value.toString();
        }
      }))
    };
  };

  generateBoxWithManagement(): TableBox {
    let _export: Export;
    if (this.exportBox) {
      let exportBody: { headers: string[], values: Array<string | number>[]; } = {
        headers: this.header.map(h => `${h.value}${h.shortcut ? " [" + h.shortcut + "]" : ""}`),
        values: this.rows.map(r => r.map(c => {
          if (c.url && c.value.toString() === 'link') {
            return c.url.toString();
          } else {
            return c.value.toString();
          }
        }))
      };
      _export = {
        fileName: this.exportLabel ? this.exportLabel : 'export',
        method: 'POST',
        url: '/api/exporter/v1/values',
        body: exportBody
      };
    } else if (this.exportProperties.length !== 0 && this.exportIds.length !== 0) {
      _export = {
        fileName: this.exportLabel ? this.exportLabel : 'export',
        method: 'POST',
        url: '/api/exporter/v1/values',
        body: {
          headers: this.header.map(h => `${h.value}${h.shortcut ? " [" + h.shortcut + "]" : ""}`),
          values: this.rows.map(r => r.map(c => {
            if (c.url && c.value.toString() === 'link') {
              return c.url.toString();
            } else {
              return c.value.toString();
            }
          }))
        }
      };
    }

    return {
      type: BOX_TYPE.TableBox,
      header: this.header,
      rows: this.rows,
      fixedCols: this.fixedCols !== 0 ? this.fixedCols : undefined,
      orientation: this.orientation,
      export: _export,
      reload: this.reloadMinutes ?? undefined,
      label: this.label ?? undefined,
      visibleRows: this.visibleRows ?? undefined
    };
  }


  generatePivotBox(): TablePivotBox {
    let _export: Export = {
      fileName: this.exportLabel ? this.exportLabel : 'export',
      method: 'POST',
      url: '/api/exporter/v1/values',
      body: this.generateExportBody(true)
    };

    return {
      type: BOX_TYPE.TablePivotBox,
      header: this.header,
      rows: this.rows,
      orientation: this.orientation,
      reload: this.reloadMinutes ?? undefined,
      label: this.label ?? undefined,
      export: _export,
    };
  }

  fillTableAtOnce(headerArray: HeaderDefinition[], rows: TableCell[][]) {
    headerArray.map(headerColumn => this.addHeader(headerColumn));
    this.addRows(rows);
  }

  public getHeaders() {
    return this.header;
  }
  public getRows() {
    return this.rows;
  }

}


export function collectItemIds(jsonBody: { [property: string]: any; }[], itemIdHeaders: string[]): string[] {
  if (!jsonBody?.length || !itemIdHeaders.length) return [];

  const itemIds = new Set<string>();
  for (const dbRow of jsonBody) {
    for (const rawHeader of itemIdHeaders) {
      const rawValue = dbRow[rawHeader];
      if (rawValue !== undefined && rawValue !== null && rawValue !== "") {
        itemIds.add(rawValue.toString());
      }
    }
  }
  return [...itemIds];
}

export async function resolveItems(itemIds: string[]): Promise<Map<string, ObjectItem>> {
  const itemsById = new Map<string, ObjectItem>();
  if (!itemIds.length) return itemsById;

  const items = await getDataSource().getRepository(ObjectItem).find({
    where: { item_id: In(itemIds) },
  });
  for (const item of items) {
    itemsById.set(item.item_id, item);
  }
  return itemsById;
}

export async function buildChildCustomTableBox(
  hwType: string,
  subsystem: string,
  itemId: string,
  storageItemId: string,
  objectItemsRepository: Repository<ObjectItem>
): Promise<TableBox | null> {
  const ct = await getDataSource().getRepository(CustomTable).findOneBy({ item_id: storageItemId, table_name: subsystem });
  if (!ct?.table_contents) return null;
  const childIds = new Set((await objectItemsRepository.find({
    where: { hw_type: hwType, subsystem, parents: { parent: itemId } },
    relations: { parents: true },
  })).map(i => i.item_id));
  const filterKey = `${subsystem}_item_id`;
  const filteredRows = (JSON.parse(ct.table_contents) as { [key: string]: any; }[]).filter(r => childIds.has(r[filterKey]));
  if (filteredRows.length === 0) return null;
  return buildCustomTableBox(hwType, subsystem, filteredRows);
}

export async function buildParentCustomTableBox(
  hwType: string,
  subsystem: string,
  parentItemId: string,
  storageItemId: string
): Promise<TableBox | null> {
  const ct = await getDataSource().getRepository(CustomTable).findOneBy({ item_id: storageItemId, table_name: subsystem });
  if (!ct?.table_contents) return null;
  const filterKey = `${subsystem}_item_id`;
  const filteredRows = (JSON.parse(ct.table_contents) as { [key: string]: any; }[]).filter(r => r[filterKey] === parentItemId);
  if (filteredRows.length === 0) return null;
  return buildCustomTableBox(hwType, subsystem, filteredRows);
}

export async function buildCustomTableBox(hwType: string, subsystem: string, rows: { [key: string]: any; }[]): Promise<TableBox> {
  const customTableDefs = MetricsWrapper.getCustomTableDefinitions(ClassKey.STORAGE, hwType, subsystem);
  const header = customTableDefs?.[subsystem]?.properties?.map(prop => Object.keys(prop)[0]) ?? [];
  const confDefs = MetricsWrapper.getConfiguration(ClassKey.STORAGE, hwType, subsystem);
  const tableData = await getTableInfoFromJSON(rows, header, confDefs);
  const table = new Table();
  table.fillTableAtOnce(tableData.header, tableData.rows);
  return table.generateBox();
}

export async function getTableInfoFromJSON(jsonBody: { [property: string]: any; }[], header: string[], metricDefinition: IConfiguration, customDefinition: string[] = undefined, items?: Map<string, ObjectItem>): Promise<{ rows: TableCell[][], header: HeaderDefinition[]; }> {
  let return_vals: { rows: TableCell[][], header: HeaderDefinition[]; } = {
    header: [],
    rows: []
  };
  let itemIdHeaders: string[] = [];

  const filteredHeader: string[] = [];
  for (const item of header) {
    let value = item;
    let properties = {};

    if (metricDefinition && metricDefinition[item]) {
      value = metricDefinition[item].label;
      properties = metricDefinition[item];
      if (properties['type'] == "number") {
        properties['number'] = true;
        properties['prefix'] = properties['defaultPrefix'];
      }

      if (properties['type'] == 'item_id') {
        itemIdHeaders.push(item);
      }
    }
    if (value === null || value === undefined) continue;

    filteredHeader.push(item);
    return_vals.header.push({ property: value, value: value, ...properties });
  }

  const resolvedItems = items ?? await resolveItems(collectItemIds(jsonBody, itemIdHeaders));
  const urlGenerator = itemIdHeaders.length ? new URL() : undefined;

  if (jsonBody) {
    for (const dbRow of jsonBody) {
      let row: TableCell[] = [];
      let order: number = 0;
      for (const rawHeader of filteredHeader) {
        let value = dbRow[rawHeader] !== undefined && dbRow[rawHeader] !== null ? dbRow[rawHeader] : "";
        let itemUrl: string = undefined;
        if (metricDefinition?.[rawHeader]?.['type'] === 'timestamp' && value !== "" && value !== 0) {
          const ts = Number(value);
          if (!isNaN(ts) && ts > 0) {
            const d = new Date(ts * 1000);
            value = new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(d);
          }
        }
        if (metricDefinition?.[rawHeader]?.['type'] === 'item_id' && value !== "") {
          const item = resolvedItems.get(value.toString());
          if (item) {
            value = item.label;
            itemUrl = urlGenerator.generateFromObject(item);
          }
        }
        let column: TableCell = {
          order: order,
          value: value,
        };
        if (itemUrl) {
          column.url = [itemUrl];
        }
        if (metricDefinition && metricDefinition[rawHeader]) {
          if (metricDefinition[rawHeader]?.valueChecker?.correct) {
            column.bgColor = metricDefinition[rawHeader].valueChecker.correct.includes(dbRow[rawHeader]?.toLowerCase()) ? undefined : Color.table.background.default;
          }
          if (metricDefinition[rawHeader]?.valueChecker?.incorrect) {
            column.bgColor = metricDefinition[rawHeader].valueChecker.incorrect.includes(dbRow[rawHeader]?.toLowerCase()) ? Color.table.background.default : undefined;
          }
        }
        order++;
        row.push(column);
      }
      return_vals.rows.push(row);
    }
  } else {
    let row = [];
    row.push({
      order: 1,
      value: "value",
    });
    return_vals.rows.push(row);
  }

  return return_vals;
}

