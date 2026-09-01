import { BOX_TYPE, TABLE_STYLE_CLASS } from "@xormon/common/constants/pageResponse.constants";
import { TableBox, TablePivotBox, TextBox } from "@xormon/common/pageResponse.dto";
import { getDataSource } from "@xormon/config/dataSource";
import { ItemProperty } from "@xormon/entity/itemProperty.entity";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { Any, In } from "typeorm";
import { ITableColumn, Table } from "./Table";
import { URL } from './URL';
import { Subsystem } from "@xormon/entity/subsystem.entity";
import { Request } from "express";
import { ACLCheck } from "@xormon/service/acl/ACLCheck";
import { User } from "@xormon/service/users/User";
import { TableBase } from "./TableBase";
import { ClassKey } from "@xormon/common/constants/class.constants";
import { Item } from "../../configuration/Item";
import { getLinuxMappedItemsMap } from "./Linux";

/**
 * Parent column descriptor: either the bare subsystem code (header label is read from the
 * Subsystem entity), or an object with a per-table label override (e.g. "Manager" for the
 * device subsystem on the Morpheus Configuration page).
 */
export type ParentColumnSpec = string | { subsystem: string; label?: string };

export class ConfigurationTableWrapper {
    static create(itemIds: string[], _class: ClassKey, subsystem?: string, hw_type?: string, itemLabel?: string, parentSubsystems: ParentColumnSpec[] = undefined): ConfigurationTable {
        const definition = MetricsWrapper.getSubsystemDefinition(_class, hw_type, subsystem);
        const properties = definition && definition.autoConfiguration ? definition.autoConfiguration : [];
        const table = new ConfigurationTable(itemIds, properties, parentSubsystems);
        if (itemLabel) table.setItemLabel(itemLabel);
        table.setFilterEmpty();
        return table;
    }
}

export class ConfigurationTable extends TableBase {
    private hwType: string;
    private subsystem: string;

    private hwTypes: string[] = [];
    private itemIds: string[] = [];
    private items: ObjectItem[] = [];
    private properties: string[] = [];
    private customPropertyLabels: { [property: string]: string } = {};
    private generatedColumns: { [property: string]: { fn: (ObjectItem) => ITableColumn, label?: string } } = {};
    private sumProperties: string[] = [];
    private parentSubsystems: string[] = [];
    // Per-parent custom label override (aligned by index with parentSubsystems). Undefined entries
    // fall back to the Subsystem entity label loaded in parentSubsystemsDefinition.
    private parentSubsystemLabels: (string | undefined)[] = [];
    private parentSubsystemsDefinition: Subsystem[] = [];
    private itemLabel: string;
    private sortIndex: number = 0;
    private sortAsc: boolean = true;
    private sortString: boolean = false;
    private request: Request;
    private group: string;
    private parentIdAccess: string[] = [];
    private stretch: boolean = false;
    private disabledExport: boolean = false;
    private filterEmpty: boolean = false;
    private isLinuxItems: boolean = false;
    private noItemUrl: boolean = false;

    constructor(itemIds: string[], properties?: string[], parentSubsystems?: ParentColumnSpec[]) {
        super();
        this.itemIds = itemIds;
        if (properties) {
            this.properties = properties;
        }
        if (parentSubsystems) {
            // Normalise the spec list -- subsystem strings stay in parentSubsystems (used for the
            // ObjectItem.parents query and indexing), while custom labels are stored separately so
            // the header iteration can prefer them over the Subsystem entity label.
            for (const spec of parentSubsystems) {
                if (typeof spec === 'string') {
                    this.parentSubsystems.push(spec);
                    this.parentSubsystemLabels.push(undefined);
                } else {
                    this.parentSubsystems.push(spec.subsystem);
                    this.parentSubsystemLabels.push(spec.label);
                }
            }
        }
    }

    setFilterEmpty() {
        this.filterEmpty = true;
    }

    setCustomPropertyLabels(labels: { [property: string]: string }) {
        this.customPropertyLabels = labels;
    }

    setGeneratedColumns(cols: { [property: string]: { fn: (ObjectItem) => ITableColumn, label?: string } }) {
        this.generatedColumns = cols;
    }

    setItemLabel(label: string) {
        this.itemLabel = label;
    }

    setStretch() {
        this.stretch = true;
    }

    disableExport() {
        this.disabledExport = true;
    }

    /** Suppress clickable links in the item name column */
    disableItemUrl() {
        this.noItemUrl = true;
    }

    sortByColumn(index: number, sort: 'asc' | 'desc', isString: boolean = false) {
        this.sortIndex = index;
        this.sortAsc = sort === 'asc' ? true : false;
        this.sortString = isString;
    }

    setAcl(request: Request) {
        this.request = request;
        return this;
    }

    setSumProperties(properties: string[]) {
        this.sumProperties = properties;
    }

    setGroup(group: string) {
        this.group = group;
        return this;
    }

    setIsLinuxItems() {
        this.isLinuxItems = true;
        return this;
    }

    private async loadItems() {
        if (this.itemIds.length === 0) {
            console.error("[ConfigurationTable]: no items defined");
            return;
        }

        this.items = await getDataSource().getRepository(ObjectItem).find({
            where: {
                item_id: Any(this.itemIds),
                parents: this.parentSubsystems.length >= 1 ? {
                    _parent: {
                        subsystem: In(this.parentSubsystems)
                    }
                } : undefined
            }, relations: this.parentSubsystems.length >= 1 ? {
                parents: true,
                server_group_items: {
                    _server_group: true
                }
            } : {
                server_group_items: {
                    _server_group: true
                }
            }
        });

        const parentsSet = new Set(this.items.map(i => i.parents ? i.parents.map(p => p.parent) : []).flat());
        const parents = await getDataSource().getRepository(ObjectItem).findBy({ item_id: In(Array.from(parentsSet)) });
        const parentsMap: { [item_id: string]: ObjectItem } = {};
        for (const parent of parents) {
            parentsMap[parent.item_id] = parent;
        }
        for (const item of this.items) {
            if (item.parents && item.parents.length >= 1) {
                for (const parent of item.parents) {
                    parent._parent = parentsMap[parent.parent];
                }
            }
        }

        if (this.request) {
            const idSet = new Set(await ACLCheck.filterItemsWithRequest(this.request, this.items.map(item => item.item_id)));
            this.items = this.items.filter(item => idSet.has(item.item_id));
            this.parentIdAccess = await ACLCheck.filterItemsWithRequest(this.request, this.items.map(i => i.parents ? i.parents.map(p => p.parent) : []).flat())
        }

        if (this.items[0]) {
            this.hwType = this.items[0].hw_type;
            this.subsystem = this.items[0].subsystem;
            if (!this.itemLabel) {
                this.itemLabel = this.items[0].subsystem;
            }
        }
        const hw_types = Array.from(new Set(this.items.map(i => i.hw_type)));
        if (hw_types.length > 1) {
            this.hwTypes = hw_types;
        }
        if (this.parentSubsystems.length >= 1 && this.hwType) {
            this.parentSubsystemsDefinition = await getDataSource().getRepository(Subsystem).findBy({ subsystem: In(this.parentSubsystems), hw_type: this.hwType })
        }
    }

    async generate(pivot = false): Promise<TableBox | TextBox | TablePivotBox> {
        await this.loadItems();

        if (this.items.length === 0) {
            return {
                type: BOX_TYPE.TextBox,
                text: "No items found"
            } as TextBox;
        }
        let configurations = null;
        if (this.hwTypes.length >= 1) {
            configurations = await Item.getConfigurationsByHwTypes(this.hwTypes, this.subsystem);
        } else {
            configurations = await MetricsWrapper.getConfigurationFindClass(this.hwType, this.subsystem);
        }
        if (Object.keys(configurations).length === 0 || !configurations) {
            return {
                type: BOX_TYPE.TextBox,
                text: "No configuration data found"
            } as TextBox;
        }

        if (this.properties.length === 0) {
            this.properties = Object.keys(configurations);
        }

        const props = await getDataSource().getRepository(ItemProperty).findBy({
            item_id: Any(this.itemIds),
            property_name: In(this.properties)
        });

        let table = new Table();
        table.addHeader({ value: this.itemLabel });


        for (let i = 0; i < this.parentSubsystems.length; i++) {
            const parentSubsystem = this.parentSubsystems[i];
            const customLabel = this.parentSubsystemLabels[i];
            const subsystemDefinition = this.parentSubsystemsDefinition.find(subsys => subsys.subsystem === parentSubsystem);
            table.addHeader({ value: customLabel ?? (subsystemDefinition ? subsystemDefinition.label : parentSubsystem) });
        }

        const isString = (string: string) => {
            return isNaN(Number(string));
        }

        const itemTypes = this.properties.filter(property => {
            return configurations[property] && configurations[property].type === 'item';
        });

        let mappedItems: ObjectItem[] = [];
        if (itemTypes.length > 0) {
            const itemIds = props.filter(prop => itemTypes.includes(prop.property_name) && prop.property_value).map(prop => prop.property_value);
            mappedItems = await getDataSource().getRepository(ObjectItem).findBy({
                item_id: Any(itemIds)
            })
        }

        let linuxItemsMap: { [agent_id: string]: ObjectItem; } = {};
        if (this.isLinuxItems) {
            const itemIDs = this.subsystem === 'server' ? this.items.map(i => i.item_id) : this.items.map(i => i.parents).flat().filter(p => p).map(p => p?.parent);
            linuxItemsMap = await getLinuxMappedItemsMap({ where: { agent_id: Any(itemIDs) } });
        }

        let isNumberMapping: { [property_name: string]: boolean } = {};
        let isItemMapping: { [property_name: string]: boolean } = {};
        for (const propertyKey of this.properties) {

            let isNumber = false;
            if (configurations[propertyKey] && configurations[propertyKey].type) {
                isNumber = configurations[propertyKey].type === 'number';
                if (!isNumber) {
                    isItemMapping[propertyKey] = configurations[propertyKey].type === 'item';
                }
            } else {
                const checkFirstValue = props.find(prop => prop.property_name === propertyKey && prop.property_value != null && prop.property_value != '' && prop.property_value != ' ');
                isNumber = checkFirstValue && !isString(checkFirstValue.property_value);
            }

            isNumberMapping[propertyKey] = isNumber;
            if (!configurations[propertyKey]) {
                table.addHeader({
                    value: propertyKey,
                    number: isNumber ? isNumber : undefined
                });
            } else {
                table.addHeader({
                    value: this.customPropertyLabels[propertyKey]
                        ?? configurations[propertyKey].label
                        ?? propertyKey,
                    wrappedValue: configurations[propertyKey].wrappedLabel
                        ?? undefined,
                    number: isNumber ? isNumber : undefined,
                    unit: configurations[propertyKey].unit ? configurations[propertyKey].unit : undefined,
                    prefix: configurations[propertyKey].defaultPrefix ? configurations[propertyKey].defaultPrefix : undefined,
                    decimal: configurations[propertyKey].decimal !== undefined ? configurations[propertyKey].decimal : undefined
                });
            }
        }


        for (const k in this.generatedColumns) {
            const gc = this.generatedColumns[k];
            table.addHeader({
                value: gc.label,
            });
        }

        let propKeyValue: { [item_id: string]: { [key: string]: string } } = {};
        for (const prop of props) {
            if (propKeyValue[prop.item_id]) {
                propKeyValue[prop.item_id][prop.property_name] = prop.property_value;
            } else {
                propKeyValue[prop.item_id] = {
                    [prop.property_name]: prop.property_value
                }
            }
        }
        let user = null;
        if (this.request?.session) {
            user = await User.getUserByRequest(this.request);
        }
        let rows: ITableColumn[][] = [];
        for (const item of this.items) {
            let row: ITableColumn[] = [];
            row.push({
                order: 0,
                value: item.label,
                url: this.noItemUrl ? undefined : new URL().generateFromObject((item.item_id in linuxItemsMap) ? linuxItemsMap[item.item_id] : item, null, this.group, user),
            });

            let i = 1;
            for (const parentSubsystem of this.parentSubsystems) {
                const parent = item.parents.find(item => item._parent?.subsystem === parentSubsystem);

                row.push({
                    order: i,
                    value: parent ? parent._parent.label : ' ',
                    url: parent && this.parentIdAccess.includes(parent.parent) || parent && !this.request ? new URL().generateFromObject((parent?._parent?.item_id in linuxItemsMap) ? linuxItemsMap[parent._parent.item_id] : parent._parent, null, this.group, user) : undefined
                });
                i++;
            }

            for (const propertyKey of this.properties) {
                const value = propKeyValue[item.item_id] && propKeyValue[item.item_id][propertyKey] ? propKeyValue[item.item_id][propertyKey] : null;
                if (isItemMapping[propertyKey]) {
                    const mappedItem = mappedItems.find(mappedItem => mappedItem.item_id === value);
                    if (mappedItem) {
                        row.push({
                            order: i,
                            value: mappedItem.label,
                            url: new URL().generateFromObject(mappedItem, null, this.group, user)
                        });
                    } else {
                        row.push({
                            order: i,
                            value: value
                        });
                    }
                } else {
                    row.push({
                        order: i,
                        value: isNumberMapping[propertyKey] && value !== null ? +value : value,
                    });
                }
                i++;
            }

            for (const k in this.generatedColumns) {
                const gc = this.generatedColumns[k];
                const ret = gc.fn(item);
                row.push({
                    ...ret,
                    order: i,
                });
                i++;
            }
            rows.push(row);
        }
        table.addRows(rows);

        if (this.sumProperties) {
            let sumPropertiesData: { [index: number]: number } = {};
            for (const sumProperty of this.sumProperties) {
                const propertyIndex = this.properties.findIndex(property => property === sumProperty);
                if (propertyIndex !== -1) {
                    const index = this.parentSubsystems.length + (propertyIndex + 1);
                    let sum = 0;
                    for (const row of rows) {
                        const dataColumn = row.find(column => column.order === index);
                        if (dataColumn) {
                            sum += +dataColumn.value;
                        }
                    }
                    sumPropertiesData[index] = sum;
                }
            }
            if (Object.keys(sumPropertiesData).length > 1) {
                const sumRow: ITableColumn[] = [];
                sumRow.push({
                    order: 0,
                    value: 'TOTAL',
                    styleClass: TABLE_STYLE_CLASS.bold
                });
                let i = 1;
                for (const parentSubsystem of this.parentSubsystems) {
                    sumRow.push({
                        order: i,
                        value: null
                    });
                    i++;
                }
                for (const propertyKey of this.properties) {
                    sumRow.push({
                        order: i,
                        value: sumPropertiesData[i] ? sumPropertiesData[i] : null,
                        styleClass: TABLE_STYLE_CLASS.bold
                    });
                    i++;
                }
                table.addRow(sumRow);
            }
        }

        if (this.fixedCols) {
            table.setFixedCols(this.fixedCols);
        }

        if (!this.disabledExport) {
            table.addExport(this.itemIds, this.properties);
        }

        if (this.stretch) {
            table.setStretch();
        }

        if (this.label) {
            table.setLabel(this.label);
        }

        if (this.visibleRows) {
            table.setVisibleRows(this.visibleRows);
        }

        // sort by item label
        table.sortByIndex(this.sortIndex, this.sortAsc, this.sortString);

        if (this.filterEmpty) {
            table.removeEmptyColumns();
        }

        return !pivot ? table.generateBox() : table.generatePivotBox();
    }
}
