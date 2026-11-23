import { Alerting } from '@entity/alerting.entity';
import { AlertingGroup } from '@entity/alertingGroup.entity';
import { ItemProperty } from '@entity/itemProperty.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { MailService } from '@xormon/mail/mail.service';
import { Alert } from '@dto/alerting.dto';
import { IMetric, Item as ItemInterface } from '@dto/architecture.dto';
import { AlertType, IValuePerId } from '@const/alerting.constants';
import { AnomalyResponse, pingMetric } from '@common/elements/alert.elements';
import { SettingsItem } from '@dto/settings.dto';
import { Color } from '@const/color.constants';
import { LoggerFactory } from '@xormon/service/log/WinstonLogger';
import { URL } from '@xormon/service/menu/menu/URL';
import { addRootParent, getParentPerItem, ObjectItemToArchItem } from '@xormon/service/metrics/Definitions';
import { IMetricItem, MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { collectGraphSeries, deriveGraphModel, getRootParentLabel, GraphModel, GraphRenderOptions, makeGraphRequest, makeVegaSpec, RootParents } from '@xormon/service/reporter/GraphData';
import { MetricTools } from '@xormon/service/reporter/MetricTools';
import { Vega } from '@xormon/service/reporter/Vega';
import { mkdir, rm, writeFile } from 'fs/promises';
import { resolve } from 'path';
import * as winston from 'winston';
import { OnApplicationShutdown } from '@nestjs/common';
import { ClassKey } from '../../common/constants/class.constants';
import { TagWrapper } from '../tag/TagWrapper';

export interface AlertingAdditionalInfoPerMetric {
    [item_id: string]: {
        [metric: string]: ItemProperty;
    };
}
export class EmailAlert implements OnApplicationShutdown {
    private winstonLogger: winston.Logger;
    private settings: SettingsItem;
    private APP_PORT: number;
    private alert: Alerting;
    private alertingGroup: AlertingGroup;
    private mailService: MailService;
    public anomalies: AnomalyResponse;
    public includeGraph: boolean = true;
    public additionalItemInfo: AlertingAdditionalInfoPerMetric = {};

    constructor(
        mailService: MailService,
        settíngs: SettingsItem,
        alert: Alerting,
        alertingGroup: AlertingGroup,
        anomalies: AnomalyResponse
    ) {
        this.mailService = mailService,
            this.alert = alert,
            this.alertingGroup = alertingGroup,
            this.settings = settíngs,
            this.winstonLogger = LoggerFactory('alerting');
        this.anomalies = anomalies;
    }

    public setAdditionalInfo(adInfo: ItemProperty[], propertyKeys: string[]) {
        for (const item of adInfo) {
            if (!this.additionalItemInfo[item.item_id]) {
                this.additionalItemInfo[item.item_id] = {
                    [item.property_name]: item
                };
                continue;
            }
            if (!this.additionalItemInfo[item.item_id][item.property_name]) {
                this.additionalItemInfo[item.item_id][item.property_name] = item;
            }
        }

        for (const itemId in this.additionalItemInfo) {
            for (const metric of propertyKeys) {
                if (!this.additionalItemInfo[itemId][metric]) {
                    this.additionalItemInfo[itemId][metric] = {
                        item_id: itemId,
                        property_name: metric,
                        property_value: null
                    };
                }
            }
        }

        return this;
    }

    onApplicationShutdown(signal?: string) {
        this.winstonLogger.close();
    }

    private async makeGraphFile(model: GraphModel, alertingId: string, renderOptions: GraphRenderOptions = {}): Promise<string | undefined> {
        if (!model.timeDataPoints.length) {
            this.winstonLogger.error("[Graph] error: No data for graph");

            return undefined;
        }
        try {
            const vegaData = makeVegaSpec(model, renderOptions);
            const imageBuffer: any = await Vega.createImageBuffer(vegaData);
            const tmpPath = await asyncGetTemporaryFilesPath();

            const itemId = renderOptions.singleItem?.uuid ?? '';

            const imagePath = `${tmpPath}/alerting-graph-${alertingId}-${model.request.end}-${itemId}.png`;

            await writeFile(imagePath, imageBuffer);

            return imagePath;
        } catch (e) {
            this.winstonLogger.error(`[Graph] error: ${e}`);

            return undefined;
        }
    }

    private async makeItemsList(model: GraphModel, singleItem: ObjectItem, valuePerId: IValuePerId, subsysParts, include_tags: boolean = false, debugInfo: any = null) {
        const ms = model.metricSpecification;
        const items = model.timeserieItems;
        const objectitems = model.objectItems;
        const property_keys = Object.keys(this.additionalItemInfo);
        const itemTags = await TagWrapper.getTagsWithCategoryForItemIds(objectitems.map(item => item.item_id));
        let unitString = ms && ms.unit ? MetricTools.makeUnitString(ms.unit, ms.defaultPrefix) : '';
        unitString = unitString ? ` [${unitString}]` : '';
        const overunder = this.alert.limitGreaterThan ? 'Overlimit' : 'Underlimit';
        // mail body, refactor maybe to hbs
        let listHeader = `${subsysParts.first}:${subsysParts.second}:${ms.longLabel ? ms.longLabel : ms.label} ${unitString}`;
        let itemsListHTML = `<table><tr><th colspan="2" style="text-align:left">Item</th>`;
        itemsListHTML += `<th style="text-align:left">&nbsp;&nbsp;&nbsp; Parent&nbsp;&nbsp;&nbsp;</th>`;
        itemsListHTML += `${debugInfo ? `<th>Item ID</th>` : ''}`;
        itemsListHTML += `<th style="text-align:right">&nbsp;&nbsp;&nbsp; AVG&nbsp;&nbsp;&nbsp;</th>`;
        itemsListHTML += `<th style="text-align:right">&nbsp;&nbsp;&nbsp; MAX&nbsp;&nbsp;&nbsp;</th>`;
        itemsListHTML += `<th style="text-align:right">${overunder}&nbsp;</th>`;
        itemsListHTML += `<th></th>`;

        let firstOI = objectitems[0];
        let _class = firstOI?.hw_type_entity?.class;
        let hwType = firstOI?.hw_type_entity?.hw_type;
        let subsystem = firstOI?.subsystem;
        let properties;
        if (this.additionalItemInfo && property_keys.length) {
            const firtOI = objectitems[0];
            properties = MetricsWrapper.getConfigurations(firtOI?.hw_type_entity?.class as ClassKey, objectitems.map(item => item.hw_type), firtOI?.subsystem);
            itemsListHTML += this.alert.property_keys.map(prop => `<th>&nbsp;${properties[prop]?.label ?? prop}</th>`)?.join('');
        }

        itemsListHTML += `</tr>`;

        let itemsListPlainText = "";
        let longestLabelLength = 4;  //I T E M
        let longestParentLength = 6;  //P A R E N T
        let i = 0;
        let tagTable = `<br /><br /><b>Tags</b>`;
        tagTable += `<table><tr><th style="text-align:left">Item</th>`;
        tagTable += `<th style="text-align:left">&nbsp;&nbsp;&nbsp; Parent&nbsp;&nbsp;&nbsp;</th>`;
        tagTable += `<th style="text-align:left">&nbsp;&nbsp;&nbsp; Tags</th>`;

        let itemsMap = {};
        for (const timeserieItem of items) {
            if (itemsMap[timeserieItem.metadata.uuid]) {
                continue;
            }
            itemsMap[timeserieItem.metadata.uuid] = 1;
            if (singleItem) {
                if (timeserieItem.metadata.uuid !== singleItem.item_id) {
                    continue;
                }
            }
            const itemId = timeserieItem.metadata.uuid;
            const overlimit = MetricTools.formatNumber(valuePerId[itemId], ms, false) + "";
            const currentOI = objectitems.find(oi => oi.item_id === itemId);
            const itemParentLabel = getRootParentLabel(model.rootParents, itemId);
            const label = timeserieItem.metadata.name;
            const avg = MetricTools.formatNumber(timeserieItem.metadata.avg, ms, false) + "";
            const max = MetricTools.formatNumber(timeserieItem.metadata.max, ms, false) + "";
            const color = Color.getIndexColor(i);
            const url = this.createURL(currentOI);
            const itemColumn = url ? `<a href="${url}">link</a>` : (url === null ? '' : `<span style="text-decoration: underline;">link*</span>`);

            longestLabelLength = label.length > longestLabelLength ? label.length : longestLabelLength;
            longestParentLength = itemParentLabel.length > longestParentLength ? itemParentLabel.length : longestParentLength;

            itemsListHTML += `<tr><td style="background-color:${color}">&nbsp;&nbsp;</td>`;
            itemsListHTML += `<td>${label}</td>`;
            itemsListHTML += `<td style="text-align:left">&nbsp;&nbsp;&nbsp;${itemParentLabel}&nbsp;&nbsp;</td>`;
            itemsListHTML += `<td style="text-align:right">&nbsp;&nbsp;${avg}&nbsp;&nbsp;&nbsp;&nbsp;</td>`;
            itemsListHTML += `<td style="text-align:right">&nbsp;&nbsp;${max}&nbsp;&nbsp;&nbsp;&nbsp;</td>`;
            itemsListHTML += `<td style="text-align:right">&nbsp;&nbsp;&nbsp;${overlimit}&nbsp;</td>`;
            itemsListHTML += `<td>${itemColumn}</td>`;
            itemsListHTML += this.additionalItemInfo && this.additionalItemInfo[itemId] ? this.alert.property_keys.map(prop => `<td>&nbsp;${MetricTools.formatNumber(this.additionalItemInfo[itemId][prop].property_value, properties[prop])}</td>`).join('') : "";
            itemsListHTML += `</tr>`;
            itemsListPlainText += `${label.padEnd(longestLabelLength + 5)}${itemParentLabel.padEnd(longestLabelLength + 5)}${avg.padEnd(15)}${max.padEnd(15)}${overlimit}   ${url}\n`;


            tagTable += `<tr> <tr><td style="text-align:left">${label}</td>`;
            tagTable += `<td style="text-align:left">&nbsp;&nbsp;&nbsp;${itemParentLabel}&nbsp;&nbsp;</td>`;
            if (itemTags[itemId] && itemTags[itemId].length > 0) {
                tagTable += `<td style="text-align:left">&nbsp;&nbsp;&nbsp;${itemTags[itemId].join(', ')}&nbsp;&nbsp;</td>`;
            }
            tagTable += `</tr>`;

            i++;
        }
        itemsListHTML += `</table><br />${!this.settings.ALERTING_XORMON_URL ? "<br>* To make the links work, you need to set the URL in Alerting options." : ""}`;
        itemsListHTML += `${this.settings.ALERTING_XORMON_URL ? `<br> <a href="${this.createSettingsUrl("alerts", _class)}">See the Alert configuration here</a>` : ""}`;
        itemsListHTML += include_tags ? tagTable : '';

        itemsListPlainText = `\n${('Item').padEnd(longestLabelLength + 5)}${('Parent').padEnd(longestParentLength + 5)}${('AVG').padEnd(15)}${('MAX').padEnd(15)}Overlimit\n` + itemsListPlainText;

        return {
            html: `<b>${listHeader}</b><br> ${itemsListHTML}`,
            plainText: `\n${listHeader} ${itemsListPlainText}${!this.settings.ALERTING_XORMON_URL ? "\n* To make the links work, you need to set the URL in Alerting options." : ""}`,
        };
    }

    private makeSimpleItemsList(
        items: ObjectItem[], rootParents: RootParents, valuePerId: IValuePerId, singleItem: ObjectItem, subsysParts, ms: Partial<IMetric>,
        columns: { header: string; field?: 'item' | 'label' | 'itemParentLabel' | 'url' | 'value'; format?: 'raw' | 'datetime'; align?: 'left' | 'center' | 'right'; }[],
        options: { isColorColumn?: boolean; } = {},
        alertType: AlertType
    ) {
        // mail body, refactor maybe to hbs
        const listHeader = `${subsysParts.first}:${subsysParts.second}:${ms.longLabel ? ms.longLabel : ms.label}`;
        let itemsListHTML = `<table><tr><th colspan="${options.isColorColumn ? 2 : 1}" style="text-align:left">Item</th>`;
        itemsListHTML += `<th style="text-align:left">&nbsp;&nbsp;&nbsp; Parent&nbsp;&nbsp;&nbsp;</th>`;
        itemsListHTML += columns.map(c => c.header).join('');
        itemsListHTML += `<th></th>`;
        itemsListHTML += `</tr>`;

        let itemsListPlainText = "";
        let longestLabelLength = 4;  //I T E M
        let longestParentLength = 6;  //P A R E N T

        let firstOI = items[0];
        let _class = firstOI?.hw_type_entity?.class;
        let hwType = firstOI?.hw_type_entity?.hw_type;
        let subsystem = firstOI?.subsystem;

        for (const item of items) {
            if (singleItem && item.item_id !== singleItem.item_id) {
                continue;
            }
            const itemParentLabel = getRootParentLabel(rootParents, item.item_id);
            const label = item.label;
            const url = this.createURL(item);
            const itemUrl = url ? `<a href="${url}">link</a>` : (url === null ? '' : `<span style="text-decoration: underline;">link*</span>`);
            longestLabelLength = Math.max(longestLabelLength, label.length);
            longestParentLength = Math.max(longestParentLength, itemParentLabel.length);
            const row = { item, label, itemParentLabel, url, value: valuePerId[item.item_id] };

            itemsListHTML += `<tr>`;
            if (options.isColorColumn) {
                itemsListHTML += `<td style="background-color:#ea6767">&nbsp;&nbsp;</td>`;
            }
            itemsListHTML += `<td>${label}</td>`;
            itemsListHTML += `<td style="text-align:left">&nbsp;${itemParentLabel}&nbsp;&nbsp;</td>`;
            itemsListHTML += columns.map(c => {
                const raw: any = row[c.field ?? 'value'];
                const content = c.format === 'datetime'
                    ? new Intl.DateTimeFormat('sv-SE', {
                        year: 'numeric',
                        month: 'numeric',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: 'numeric',
                        timeZone: this.alertingGroup.created_by.timezone,
                    }).format(new Date(raw).getTime())
                    : raw;
                return `<td style="text-align:${c.align ?? 'right'}">&nbsp;&nbsp;&nbsp;${content}&nbsp;&nbsp;</td>`;
            }).join('');
            if (alertType !== AlertType.PING) {
                itemsListHTML += `<td>${itemUrl}</td>`;
            }
            itemsListHTML += `</tr>`;
            itemsListPlainText += `${label.padEnd(longestLabelLength + 5)}${itemParentLabel.padEnd(longestLabelLength + 5)}${row.value}  ${url}\n`;
        }

        itemsListHTML += `</table>${!this.settings.ALERTING_XORMON_URL ? "<br>* To make the links work, you need to set the URL in Alerting options." : ""}`;
        itemsListHTML += `${this.settings.ALERTING_XORMON_URL ? `<br> <a href="${this.createSettingsUrl(alertType, _class)}">See the Alert configuration here</a>` : ""}`;
        itemsListPlainText = `\n${('Item').padEnd(longestLabelLength + 5)}${('Parent').padEnd(longestParentLength + 5)}\n` + itemsListPlainText;

        return {
            html: `<b>${listHeader}</b><br> ${itemsListHTML}`,
            plainText: `\n${listHeader} ${itemsListPlainText}${!this.settings.ALERTING_XORMON_URL ? "\n* To make the links work, you need to set the URL in Alerting options." : ""}`,
        };
    }

    private makeAnomalyItemsList(model: GraphModel, valuePerId: IValuePerId, singleItem: ObjectItem, subsysParts, ms: Partial<IMetric>) {
        return this.makeSimpleItemsList(model.objectItems, model.rootParents, valuePerId, singleItem, subsysParts, ms, [{
            header: `<th style="text-align:left">&nbsp;&nbsp;&nbsp; Last alert&nbsp;&nbsp;&nbsp;</th>`,
            format: 'datetime',
        }], {}, AlertType.ANOMALY);
    }

    private makePredictiveItemsList(model: GraphModel, valuePerId: IValuePerId, singleItem: ObjectItem, subsysParts, ms: Partial<IMetric>) {
        return this.makeSimpleItemsList(model.objectItems, model.rootParents, valuePerId, singleItem, subsysParts, ms, [], {}, AlertType.PREDICTIVE);
    }

    //Ping alerts never fetch timeseries, so they list the triggering items directly.
    private makePingItemsList(items: ObjectItem[], rootParents: RootParents, valuePerId: IValuePerId, singleItem: ObjectItem, subsysParts, ms: Partial<IMetric>) {
        return this.makeSimpleItemsList(items, rootParents, valuePerId, singleItem, subsysParts, ms, [{
            header: `<th style="text-align:right">&nbsp;&nbsp;&nbsp; IP address&nbsp;&nbsp;&nbsp;</th>`,
        }], { isColorColumn: true }, AlertType.PING);
    }

    private createURL(objectItem) {
        if (URL.withoutUrl[objectItem.hw_type]?.[objectItem.subsystem]) {
            return null;
        }
        const _class = objectItem?.agent_host?._item && objectItem.agent_host._item?.hw_type_entity ? objectItem.agent?._agent?.hw_type_entity?.class : objectItem.hw_type_entity.class;
        const hw_type = objectItem?.agent_host?._item ? objectItem.agent_host._item.hw_type : objectItem.hw_type;
        const subsystem = objectItem?.agent_host?._item ? objectItem.agent_host._item.subsystem : objectItem.subsystem;
        const item_id = objectItem?.agent_host?._item ? objectItem.agent_host._item.item_id : objectItem.item_id;

        let fullURL = "";
        if (this.settings.ALERTING_XORMON_URL) {
            fullURL = this.settings.ALERTING_XORMON_URL;
            if (!this.settings.ALERTING_XORMON_URL.includes("http")) {
                fullURL = `https://${this.settings.ALERTING_XORMON_URL}`;
            }
            if (!this.settings.ALERTING_XORMON_URL.includes(":")) {
                fullURL += `:${this.APP_PORT}`;
            }
            if (this.settings.ALERTING_XORMON_URL.slice(-1) !== "/") {
                fullURL += `/`;
            }
            let pageType = URL.checkTransform(hw_type, subsystem);
            fullURL += `${_class}/${hw_type}/${pageType}?item_id=${item_id}`;

            return fullURL;
        }

        return undefined;
    }

    private createSettingsUrl(alertType: string, _class: string) {
        let fullURL = "";
        if (this.settings.ALERTING_XORMON_URL) {
            fullURL = this.settings.ALERTING_XORMON_URL;
            if (!this.settings.ALERTING_XORMON_URL.includes("http")) {
                fullURL = `https://${this.settings.ALERTING_XORMON_URL}`;
            }
            if (!this.settings.ALERTING_XORMON_URL.includes(":")) {
                fullURL += `:${this.APP_PORT}`;
            }
            if (this.settings.ALERTING_XORMON_URL.slice(-1) !== "/") {
                fullURL += `/`;
            }
            fullURL += `alerting/alerts#tab=${alertType}`;
            if (_class) {
                fullURL += `&subTab=at-${_class}`;
            }

            return fullURL;
        }

        return undefined;
    }


    private async makeEmailBody(model: GraphModel, date: Date, source: string, metricSpecification, singleItem: ObjectItem, valuePerId: IValuePerId, include_tags: boolean = false, debugInfo: any = null) {
        const debugString = debugInfo ?
            `<table>
                <tr><th>Debug info:</th><th></th></tr>
                <tr><td>Alerting Group:</td><td>${debugInfo.alertingGroup.label}</td></tr>
                <tr><td>Alerting ID:</td><td>${this.alert.alerting_id}</td></tr>
                <tr><td>Scanning started from: </td><td>${debugInfo.start}</td></tr>
                <tr><td>Scanning to: </td><td> ${debugInfo.end}</td></tr>
                <tr><td>Scanning for peak (over limit) length: </td><td>${debugInfo.scanningLength / 60} minutes</td></tr>
                <tr><td>alert.checked_until before this run: </td><td>${debugInfo.checked_until_before}</td></tr>
                <tr><td>alert.checked_until after this run: </td><td>${debugInfo.checked_until_after}</td></tr>
                <tr><td>Last Complete Data found at: </td><td>${debugInfo.last_complete_data_point}</td></tr>
                <tr><td>Skipped Item Ids: </td><td>${debugInfo.skippedItemIds}</td></tr>
                <tr><td>Repeat: </td><td>${this.alert.repeat} minutes</td></tr>
                <tr><td>Nulls bridged count: </td><td>${debugInfo.nullsBridged.length}</td></tr>
                ${debugInfo.nullsBridged.length ? `<tr><td>Nulls bridged: </td><td><table><tr><th>Item ID</th> <th>Date</th></tr>${debugInfo.nullsBridged.map(nb => `<tr><td>${nb.itemId} </td><td>${nb.date} </td></tr>`).join('')}</table></td></tr>` : ''}
            </table>
            <br><br>`
            : '';

        let formattedDate = new Intl.DateTimeFormat('sv-SE', {
            year: 'numeric',
            month: 'numeric',
            day: 'numeric',
            hour: 'numeric',
            minute: 'numeric',
            timeZone: this.alertingGroup.created_by.timezone
        }).format(date.getTime());
        let userEmail = this.alertingGroup.created_by.email ? `(${this.alertingGroup.created_by.email})` : "";
        const subsysParts = EmailAlert.createSubsystemsInfo(model.objectItems[0]);
        const subsystemsInfo = `Subsystems: ${subsysParts.first} / ${subsysParts.second}<br>`;
        const alertLevel = this.alert.level && this.alert.level !== 'undefined' ? `Severity: ${this.alert.level}<br>` : "";
        const deviceLabel = source === this.alertingGroup.label ? "" : `Device: ${source}<br>`;
        const limit = MetricTools.formatNumber(model.request.alertLimit, metricSpecification, true, false);
        const itemLists = await this.makeItemsList(model, singleItem, valuePerId, subsysParts, include_tags, debugInfo);
        const msLabel = metricSpecification.longLabel ? metricSpecification.longLabel : metricSpecification.label;

        const html = `
                <b>OpenStorMon Performance Alert: ${this.alertingGroup.label}</b><br>
                Time: ${formattedDate} (${this.alertingGroup.created_by.timezone})<br>
                ${subsystemsInfo}
                ${deviceLabel}
                Metric: ${msLabel}<br>
                Limit: ${this.alert.limitGreaterThan ? ">=" : "<="} ${limit}<br>
                ${alertLevel}
                Created by: ${this.alertingGroup.created_by.username}${userEmail}<br><br>
                ${debugString}
                ${itemLists.html}
                <br><br>
              `;
        let plainText = `OpenStorMon Performance Alert: ${this.alertingGroup.label}\n`;
        plainText += `Metric: ${msLabel}\nLimit: ${this.alert.limitGreaterThan ? ">=" : "<="} ${limit}${alertLevel ? '\n' + alertLevel.replace('<br>', '') : ""}\n`;
        plainText += `Created by: ${this.alertingGroup.created_by.username}${userEmail}\n`;
        plainText += `${itemLists.plainText}\n\n`;

        return {
            html,
            plainText
        };
    }

    private makeAnomalyEmailBody(model: GraphModel, date: Date, source: string, metricSpecification, singleItem: ObjectItem, valuePerId: IValuePerId, debugInfo: any = null) {
        let formattedDate = new Intl.DateTimeFormat('sv-SE', {
            year: 'numeric',
            month: 'numeric',
            day: 'numeric',
            hour: 'numeric',
            minute: 'numeric',
            timeZone: this.alertingGroup.created_by.timezone
        }).format(date.getTime());

        let userEmail = this.alertingGroup.created_by.email ? `(${this.alertingGroup.created_by.email})` : "";
        const subsysParts = EmailAlert.createSubsystemsInfo(model.objectItems[0]);
        const subsystemsInfo = `Subsystems: ${subsysParts.first} / ${subsysParts.second}<br>`;
        const alertLevel = this.alert.level && this.alert.level !== 'undefined' ? `Severity: ${this.alert.level}<br>` : "";
        const deviceLabel = source === this.alertingGroup.label ? "" : `Device: ${source}<br>`;
        const msLabel = metricSpecification.longLabel ? metricSpecification.longLabel : metricSpecification.label;
        const itemLists = this.makeAnomalyItemsList(model, valuePerId, singleItem, subsysParts, metricSpecification);

        const html = `
                <b>OpenStorMon Anomaly Alert: ${this.alertingGroup.label}</b><br>
                Time: ${formattedDate} (${this.alertingGroup.created_by.timezone})<br>
                ${subsystemsInfo}
                ${deviceLabel}
                Metric: ${msLabel}<br>
                Detection mode: ${this.alert.detectionMode}<br>
                Sensitivity: ${this.alert.sensitivity}<br>
                ${alertLevel}
                Created by: ${this.alertingGroup.created_by.username}${userEmail}<br><br>
                ${itemLists.html}
                <br><br>
              `;
        let plainText = `OpenStorMon Anomaly Alert: ${this.alertingGroup.label}\n`;
        plainText += `Metric: ${msLabel}${alertLevel ? '\n' + alertLevel.replace('<br>', '') : ""}\n`;
        plainText += `Created by: ${this.alertingGroup.created_by.username}${userEmail}\n`;

        return {
            html,
            plainText
        };
    }


    private makePredictiveEmailBody(model: GraphModel, date: Date, source: string, metricSpecification, singleItem: ObjectItem, valuePerId: IValuePerId, debugInfo: any = null) {
        let formattedDate = new Intl.DateTimeFormat('sv-SE', {
            year: 'numeric',
            month: 'numeric',
            day: 'numeric',
            hour: 'numeric',
            minute: 'numeric',
            timeZone: this.alertingGroup.created_by.timezone
        }).format(date.getTime());

        let userEmail = this.alertingGroup.created_by.email ? `(${this.alertingGroup.created_by.email})` : "";
        const subsysParts = EmailAlert.createSubsystemsInfo(model.objectItems[0]);
        const subsystemsInfo = `Subsystems: ${subsysParts.first} / ${subsysParts.second}<br>`;
        const alertLevel = this.alert.level && this.alert.level !== 'undefined' ? `Severity: ${this.alert.level}<br>` : "";
        const deviceLabel = source === this.alertingGroup.label ? "" : `Device: ${source}<br>`;
        const msLabel = metricSpecification.longLabel ? metricSpecification.longLabel : metricSpecification.label;
        const itemLists = this.makePredictiveItemsList(model, valuePerId, singleItem, subsysParts, metricSpecification);

        const html = `
                <b>OpenStorMon Predictive Alert: ${this.alertingGroup.label}</b><br>
                Time: ${formattedDate} (${this.alertingGroup.created_by.timezone})<br>
                ${subsystemsInfo}
                ${deviceLabel}
                Metric: ${msLabel}<br>
                Threshold: ${this.alert.limit}<br>
                Days to threshold: ${this.alert.daysToThreshold}<br>
                Model: ${this.alert.predictiveModel}<br>
                ${alertLevel}
                Created by: ${this.alertingGroup.created_by.username}${userEmail}<br><br>
                ${itemLists.html}
                <br><br>
              `;
        let plainText = `OpenStorMon Predictive Alert: ${this.alertingGroup.label}\n`;
        plainText += `Metric: ${msLabel}${alertLevel ? '\n' + alertLevel.replace('<br>', '') : ""}\n`;
        plainText += `Created by: ${this.alertingGroup.created_by.username}${userEmail}\n`;

        return {
            html,
            plainText
        };
    }

    private makePingEmailBody(items: ObjectItem[], rootParents: RootParents, valuePerId: IValuePerId, date: Date, source: string, metricSpecification, singleItem: ObjectItem) {
        let formattedDate = new Intl.DateTimeFormat('sv-SE', {
            year: 'numeric',
            month: 'numeric',
            day: 'numeric',
            hour: 'numeric',
            minute: 'numeric',
            timeZone: this.alertingGroup.created_by.timezone
        }).format(date.getTime());
        let userEmail = this.alertingGroup.created_by.email ? `(${this.alertingGroup.created_by.email})` : "";
        const subsysParts = EmailAlert.createSubsystemsInfo(items[0]);
        const subsystemsInfo = `Subsystems: ${subsysParts.first} / ${subsysParts.second}<br>`;
        const alertLevel = this.alert.level && this.alert.level !== 'undefined' ? `Severity: ${this.alert.level}<br>` : "";
        const deviceLabel = source === this.alertingGroup.label ? "" : `Device: ${source}<br>`;

        const itemLists = this.makePingItemsList(items, rootParents, valuePerId, singleItem, subsysParts, metricSpecification);
        const msLabel = metricSpecification.longLabel ? metricSpecification.longLabel : metricSpecification.label;

        const html = `
                <b>OpenStorMon Ping Alert: ${this.alertingGroup.label}</b><br>
                Time: ${formattedDate} (${this.alertingGroup.created_by.timezone})<br>
                ${subsystemsInfo}
                ${deviceLabel}
                Metric: ${msLabel}<br>
                ${alertLevel}
                Created by: ${this.alertingGroup.created_by.username}${userEmail}<br><br>
                ${itemLists.html}
                <br><br>
              `;
        let plainText = `OpenStorMon Ping Alert: ${this.alertingGroup.label}\n`;
        plainText += `Metric: ${msLabel}${alertLevel ? '\n' + alertLevel.replace('<br>', '') : ""}\n`;
        plainText += `Created by: ${this.alertingGroup.created_by.username}${userEmail}\n`;
        plainText += `${itemLists.plainText}\n\n`;

        return {
            html,
            plainText
        };
    }

    public async makeAndSendEmail(checkUntil: Date, items: ObjectItem[], source: string, valuePerId: IValuePerId, metricSpecifications: IMetric, dataOverride: IMetricItem, debugInfo?: any) {
        const triggeringItemIds: string[] = items.map(item => item.item_id);


        this.includeGraph = !+this.settings.ALERTING_INCLUDE_GRAPHS && +this.settings.ALERTING_INCLUDE_GRAPHS === 0 ? false : true;
        // get data for graph in mail
        const graphEnd = Math.round(checkUntil.getTime());
        const hoursInGraph = this.alertingGroup.alertType === AlertType.ANOMALY ? 7 * 30 : +this.settings.ALERTING_INCLUDE_GRAPHS;
        const graphStart = +this.settings.ALERTING_INCLUDE_GRAPHS ? (graphEnd - (hoursInGraph * 60 * 60 * 1000)) : (graphEnd - (12 * 60 * 60 * 1000));
        const rootParents = getParentPerItem(items);
        const metrics = this.alertingGroup.alertType === AlertType.PREDICTIVE ? [this.alert.metric, this.alert.metric + "_alert_predicted"] : [this.alert.metric];
        const graphrequest = makeGraphRequest(metrics, triggeringItemIds, graphStart, graphEnd, this.alertingGroup.created_by.timezone);
        graphrequest.width = 640;
        graphrequest.alertLimit = this.alert.limit;
        graphrequest.includeLegend = true;
        if (dataOverride) {
            graphrequest.dataOverride = dataOverride;
        }

        if (this.alertingGroup.alertType == AlertType.PING) {
            await this.makePingEmail(items, rootParents, valuePerId, source, checkUntil);
            return;
        }

        let alertingOptions: GraphRenderOptions['alertingOptions'];
        if (this.alertingGroup.alertType == AlertType.ANOMALY) {
            graphrequest.width = 1280;
            graphrequest.alertLimit = undefined;
            graphrequest.overrideInterval = 5;
        }
        if (this.alertingGroup.alertType == AlertType.PREDICTIVE) {
            alertingOptions = {
                daysToThreshold: new Date(new Date().getTime() + this.alert.daysToThreshold * 24 * 60 * 60 * 1000).toISOString()
            };
            graphrequest.width = 1280;
            graphrequest.overrideInterval = 5;
        }

        const deriveOptions = {
            metricSpecification: metricSpecifications,
            rootParents,
            anomalies: this.alertingGroup.alertType == AlertType.ANOMALY ? this.anomalies : undefined,
        };
        let model = deriveGraphModel(graphrequest, await collectGraphSeries(graphrequest, items), deriveOptions);

        if (model.objectItems.length === 0 && this.alertingGroup.alertType == AlertType.PERFORMANCE) {
            // No data in the configured window: retry with the last 3 hours.
            const retryRequest = { ...graphrequest, start: Math.floor((graphEnd - (3 * 60 * 60 * 1000)) / 1000) };
            model = deriveGraphModel(retryRequest, await collectGraphSeries(retryRequest, items), deriveOptions);
        }

        if (model.objectItems.length === 0) {
            this.winstonLogger.warn(`[AG ${this.alertingGroup.label}] [Metric ${this.alert.metric}] no graph data for triggering items, skipping email`);
            return;
        }

        if (this.alertingGroup.alertType == AlertType.ANOMALY) {
            await this.makeAnomalyMail(model, valuePerId, checkUntil, source);
            return;
        }

        if (this.alertingGroup.alertType == AlertType.PREDICTIVE) {
            await this.makePredictiveMail(model, valuePerId, checkUntil, source, alertingOptions);
            return;
        }

        const mailsByType = getEmailAddressesByType(this.alert);
        if (mailsByType.perItem.exists) {
            await this.makePerItemMail(model, valuePerId, checkUntil, source, mailsByType.perItem.data);
        }
        if (mailsByType.normal.exists) {
            await this.makeNormalEmailBody(model, valuePerId, checkUntil, source, mailsByType.normal.data);
        }
        return;
    }

    /** Shared header fields derived from the alert/group for every alert email. */
    private mailInfo(metricSpecification, source: string) {
        const userEmail = this.alertingGroup.created_by.email ? `(${this.alertingGroup.created_by.email})` : "";
        return {
            alertLevel: this.alert.level && this.alert.level !== 'undefined' ? `[${this.alert.level}] ` : "",
            group: (this.alertingGroup._group && this.alertingGroup._group.name) ? `, User group:${this.alertingGroup._group.name}` : '',
            userEmail,
            blameCreator: `${this.alertingGroup.created_by.username}${userEmail}`,
            sourceLabel: source === this.alertingGroup.label ? "" : `${source},`,
            metricLabel: metricSpecification && 'label' in metricSpecification ? metricSpecification.label : "",
        };
    }

    private alertSubject(kind: string, ctx: { alertLevel: string; sourceLabel: string; metricLabel: string; }, items: ObjectItem[]) {
        return `${ctx.alertLevel}OpenStorMon ${kind} Alert: ${this.alertingGroup.label}, ${ctx.sourceLabel} ${ctx.metricLabel} : ${items.map(item => item.label).join(' ')}`;
    }

    private logSent(mails: string[], ctx: { group: string; blameCreator: string; }, reason: string) {
        this.winstonLogger.info(`Severity:${this.alert.level}, Alert Group:${this.alertingGroup.label}, Created by: ${ctx.blameCreator}${ctx.group}, Sent to:${mails.join(' ')}, Reason: ${reason}`);
    }

    private async cleanupAttachments(paths: (string | undefined)[]) {
        for (const path of paths) {
            if (!path) {
                continue;
            }
            try {
                await rm(path, { force: true });
            } catch (e) {
                this.winstonLogger.warn(`[Graph] failed to remove temporary attachment ${path}: ${e}`);
            }
        }
    }

    async makeAnomalyMail(model: GraphModel, valuePerId: IValuePerId, checkUntil: Date, source: string) {
        return this.makeForecastMail('Anomaly', model, valuePerId, checkUntil, source);
    }

    async makePredictiveMail(model: GraphModel, valuePerId: IValuePerId, checkUntil: Date, source: string, alertingOptions?: GraphRenderOptions['alertingOptions']) {
        return this.makeForecastMail('Predictive', model, valuePerId, checkUntil, source, alertingOptions);
    }

    /** Anomaly and predictive mails share the same shape: one body builder, one attachment per item. */
    private async makeForecastMail(alertType: 'Anomaly' | 'Predictive', model: GraphModel, valuePerId: IValuePerId, checkUntil: Date, source: string, alertingOptions?: GraphRenderOptions['alertingOptions']) {
        const metricSpecification = model.metricSpecification;
        const mails = getEmailAddresses(this.alert);
        const items = model.objectItems;
        const mailInfo = this.mailInfo(metricSpecification, source);

        const emailSubject = this.alertSubject(alertType, mailInfo, items);
        const emailBody = alertType === 'Anomaly'
            ? this.makeAnomalyEmailBody(model, checkUntil, source, metricSpecification, undefined, valuePerId)
            : this.makePredictiveEmailBody(model, checkUntil, source, metricSpecification, undefined, valuePerId);

        const emailAttachments = [];
        for (const itemToSend of items) {
            const imagePath: string | undefined = this.includeGraph ? await this.makeGraphFile(model, this.alert.alerting_id, {
                singleItem: { uuid: itemToSend.item_id, label: itemToSend.label, metric: model.request.metrics[0] },
                alertingOptions,
            }) : undefined;
            if (imagePath) {
                emailAttachments.push(imagePath);
            }
        }

        try {
            await this.mailService.send(mails, emailSubject, emailBody.html, emailAttachments, false, emailBody.plainText);
            this.logSent(mails, mailInfo, alertType === 'Anomaly' ? 'Detected an anomaly' : 'Predicted threshold breach');
        } finally {
            await this.cleanupAttachments(emailAttachments);
        }
    }

    async makeNormalEmailBody(model: GraphModel, valuePerId: IValuePerId, checkUntil: Date, source: string, mailsByType: { simple: string[], tags: string[]; }) {
        const metricSpecification = model.metricSpecification;
        const items = model.objectItems;
        const mailInfo = this.mailInfo(metricSpecification, source);

        const emailSubject = this.alertSubject('Performance', mailInfo, items);
        const subsysParts = EmailAlert.createSubsystemsInfo(model.objectItems[0]);
        const subsystemsInfo = `${subsysParts.first}:${subsysParts.second}`;
        const msLabel = metricSpecification.longLabel ? metricSpecification.longLabel : metricSpecification.label;

        const graphTitle = `${this.alertingGroup.label}:${subsystemsInfo}:${msLabel}`;
        const imagePath: string | undefined = this.includeGraph ? await this.makeGraphFile(model, this.alert.alerting_id, { graphTitle }) : undefined;
        const emailAttachments = imagePath ? [imagePath] : undefined;
        const reason = `${mailInfo.metricLabel}= ${this.alert.limit}`;

        try {
            if (mailsByType.simple.length > 0) {
                const emailBody = await this.makeEmailBody(model, checkUntil, source, metricSpecification, undefined, valuePerId);

                await this.mailService.send(mailsByType.simple, emailSubject, emailBody.html, emailAttachments, false, emailBody.plainText);

                this.logSent(mailsByType.simple, mailInfo, reason);
            }
            if (mailsByType.tags.length > 0) {
                const emailBody = await this.makeEmailBody(model, checkUntil, source, metricSpecification, undefined, valuePerId, true);
                await this.mailService.send(mailsByType.tags, emailSubject, emailBody.html, emailAttachments, false, emailBody.plainText);

                this.logSent(mailsByType.tags, mailInfo, reason);
            }
        } finally {
            await this.cleanupAttachments([imagePath]);
        }

    }

    async makePingEmail(items: ObjectItem[], rootParents: RootParents, valuePerId: IValuePerId, source: string, checkUntil: Date) {
        const metricSpecification = pingMetric;
        const mails = getEmailAddresses(this.alert);
        const mailInfo = this.mailInfo(metricSpecification, source);

        const emailSubject = this.alertSubject('Ping', mailInfo, items);
        const emailBody = this.makePingEmailBody(items, rootParents, valuePerId, checkUntil, source, metricSpecification, undefined);

        this.logSent(mails, mailInfo, `${mailInfo.metricLabel}= ${this.alert.limit}`);
        await this.mailService.send(mails, emailSubject, emailBody.html, [], false, emailBody.plainText);

    }

    async makePerItemMail(model: GraphModel, valuePerId: IValuePerId, checkUntil: Date, source: string, mailsByType: { simple: string[], tags: string[]; }) {
        const metricSpecification = model.metricSpecification;
        const items = model.objectItems;
        const mailInfo = this.mailInfo(metricSpecification, source);

        for (const itemToSend of items) {
            const itemParentLabel = getRootParentLabel(model.rootParents, itemToSend.item_id);
            const parent = itemParentLabel ? `${itemParentLabel}:` : ``;
            const tsItem = model.timeserieItems.find(item => item.metadata.uuid === itemToSend.item_id);
            const avg = MetricTools.formatNumber(tsItem.metadata.avg, metricSpecification, false) + "";
            const max = MetricTools.formatNumber(tsItem.metadata.max, metricSpecification, false) + "";
            const overlimit = MetricTools.formatNumber(valuePerId[itemToSend.item_id], metricSpecification, false) + "";
            const limit = MetricTools.formatNumber(this.alert.limit, metricSpecification, false) + "";
            const minLength = metricSpecification.label.length > 7 ? metricSpecification.label.length + 2 : 9;
            const metricInfo = `${(metricSpecification.label).padEnd(minLength)}${avg.padEnd(8)} ${max}`;
            const renderOptions: GraphRenderOptions = {
                singleItem: { uuid: itemToSend.item_id, label: metricInfo, metric: model.request.metrics[0] },
                graphTitle: `${parent}${itemToSend.label}:${EmailAlert.makePresentable(this.alertingGroup.subsystem)}:${metricSpecification.label}`,
                alertingOptions: {
                    legendTitle: `Metric (avg/max)`,
                    limitText: `${('Limit ').padEnd(minLength)}${limit}`,
                },
            };

            const emailSubject = `${mailInfo.alertLevel}OpenStorMon Performance Alert: ${this.alertingGroup.label}, ${EmailAlert.makePresentable(this.alertingGroup.subsystem)}:${metricSpecification.label}, ${parent}${itemToSend.label}, value: ${overlimit} (limit: ${limit})`;
            const imagePath: string | undefined = this.includeGraph ? await this.makeGraphFile(model, this.alert.alerting_id, renderOptions) : undefined;
            const emailAttachments = imagePath ? [imagePath] : undefined;
            const reason = `${metricSpecification.label}= ${limit}, Item: ${itemToSend.label}`;

            try {
                if (mailsByType.simple.length > 0) {
                    const emailBody = await this.makeEmailBody(model, checkUntil, source, metricSpecification, itemToSend, valuePerId);
                    await this.mailService.send(mailsByType.simple, emailSubject, emailBody.html, emailAttachments, false, emailBody.plainText);

                    this.logSent(mailsByType.simple, mailInfo, reason);
                }
                if (mailsByType.tags.length > 0) {
                    const emailBody = await this.makeEmailBody(model, checkUntil, source, metricSpecification, itemToSend, valuePerId, true);
                    await this.mailService.send(mailsByType.tags, emailSubject, emailBody.html, emailAttachments, false, emailBody.plainText);

                    this.logSent(mailsByType.tags, mailInfo, reason);
                }
            } finally {
                await this.cleanupAttachments([imagePath]);
            }
        }
    }

    static makePresentable(text: string) {
        return (text.charAt(0).toUpperCase() + text.slice(1)).replaceAll('_', ' ');
    }


    static createSubsystemsInfo(objectItem: ObjectItem) {
        const hwClass = objectItem?.hw_type_entity?.class;
        let subsysFirstItem = ['san', 'lan', 'storage'].includes(hwClass) ? this.makePresentable(hwClass) : objectItem?.hw_type_entity?.label;
        let subsysSecondItem = this.makePresentable(objectItem?.subsystem ?? '');
        subsysFirstItem = ['San', 'Lan'].includes(subsysFirstItem) ? subsysFirstItem.toUpperCase() : subsysFirstItem;
        subsysSecondItem = objectItem?.subsystem === 'vm' && objectItem?.hw_type === 'power' ? 'LPAR' : subsysSecondItem;

        return { first: subsysFirstItem, second: subsysSecondItem };
    }

    setAppPort(newAppPort) {
        this.APP_PORT = newAppPort;

        return this;
    }

    getAppPort() {
        if (!this.APP_PORT) {
            require('dotenv').config({ quiet: true });
            this.setAppPort(process.env.APP_PORT);
        }

        return this.APP_PORT;
    }
}


export function getEmailAddresses(alert: Alert) {
    let result = [];
    // if (alertingGroup.type == ALERT_TYPE.personal) {
    //     if (alert.created_by.email) {
    //         result.push(alert.created_by.email);
    //     }
    // } else {
    for (const mail of alert.mail_groups) {
        result = result.concat(mail.mails);
    }
    //}
    return result;
}
function getEmailAddressesByType(alert: Alert) {
    const mailsByType = {
        perItem: {
            exists: false,
            data: {
                simple: [],
                tags: [],
            }
        },
        normal: {
            exists: false,
            data: {
                simple: [],
                tags: [],
            }
        }
    };
    for (const mg of alert.mail_groups) {
        if (mg.send_per_item) {
            mailsByType["perItem"]['exists'] = true;
            if (mg.include_tags) {
                mailsByType["perItem"]['data']["tags"] = mailsByType["perItem"]['data']["tags"].concat(mg.mails);
            } else {
                mailsByType["perItem"]['data']["simple"] = mailsByType["perItem"]['data']["simple"].concat(mg.mails);
            }
        } else {
            mailsByType["normal"]['exists'] = true;
            if (mg.include_tags) {
                mailsByType["normal"]['data']['tags'] = mailsByType["normal"]['data']['tags'].concat(mg.mails);
            } else {
                mailsByType["normal"]['data']['simple'] = mailsByType["normal"]['data']['simple'].concat(mg.mails);
            }
        }
    }

    return mailsByType;
}
/**
 * Provides asynchronously path for temporary files (string)
 * and makes sure that that path exists
 * - needs to be called with await
 */
const asyncGetTemporaryFilesPath: () => Promise<string> = ((() => {
    let temporaryFilesPath: string | undefined;

    async function getExistingPath(): Promise<string> {
        if (temporaryFilesPath) {

            return temporaryFilesPath;
        }
        const tmpDir = resolve('./files/alerting/tmp');
        await mkdir(tmpDir, { recursive: true });
        temporaryFilesPath = tmpDir;

        return temporaryFilesPath;
    }

    return getExistingPath;
})());
