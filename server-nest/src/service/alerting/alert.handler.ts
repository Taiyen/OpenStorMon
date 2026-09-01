import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Alerting } from '@xormon/entity/alerting.entity';
import { AlertingGroup } from '@xormon/entity/alertingGroup.entity';
import { AlertingLaunch } from '@xormon/entity/alertingLaunch.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { MailService } from '@xormon/mail/mail.service';
import { Settings } from '@xormon/service/configuration/Settings';
import { CustomGroupWrapper } from '@xormon/service/custom_group/CustomGroupWrapper';
import { ItemGroupWrapper } from '@xormon/service/custom_group/ItemGroupWrapper';
//import { Metric } from '@xormon/service/metrics/Metric';
import { Alert } from '@xormon/common/alerting.dto';
import { IMetric, Item as ItemInterface } from '@xormon/common/architecture.dto';
import { AlertType, IValuePerId } from '@xormon/common/constants/alerting.constants';
import { AnomalyResponse, AnomalyResponseBody, OneMinutePingClasses, pingMetric, PredictionRequestBody, PredictionResponse, PredictionResponseBody } from '@xormon/common/elements/alert.elements';
import { PROTO } from '@xormon/common/hostcfgs/hostcfgData.types';
import { SettingsItem } from '@xormon/common/settings.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { AlertingHistory } from '@xormon/entity/alertingHistory.entity';
import { AlertingHistoryItem } from '@xormon/entity/alertingHistoryItem.entity';
import { AlertingIntegrationAlert } from '@xormon/entity/alertingIntegrationAlert.entity';
import { Status } from '@xormon/entity/healthStatus.entity';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { PingStatus } from '@xormon/entity/pingStatus.entity';
import { ZabbixIntegrationAlert } from '@xormon/entity/zabbixIntegrationAlert.entity';
import { RequestBuilder, RequestMethod, RequestResponse } from '@xormon/request/request.builder';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { LoggerFactory } from '@xormon/service/log/WinstonLogger';
import { filterIpPerSubnet } from '@xormon/service/menu/menu/HealthStatus';
import { addRootParent, getParentPerItem, isRootSubsystem, ObjectItemToArchItem } from '@xormon/service/metrics/Definitions';
import { IMetricItem } from '@xormon/service/metrics/MetricsWrapper';
import { PerformanceBuilder } from '@xormon/service/metrics/PerformanceBuilder';
import { MetricTools } from '@xormon/service/reporter/MetricTools';
import { User } from '@xormon/service/users/User';
import { In, Repository } from 'typeorm';
import * as winston from 'winston';
import { Item } from '../configuration/Item';
import { TagWrapper } from "../tag/TagWrapper";
import { EmailAlert, getEmailAddresses } from './email.alert';
import { CustomIntegrationsHandler } from './customIntegrations.handler';
import { ServiceNowHandler } from './serviceNow.handler';
import { SnmpHandler } from './snmp.handler';
import { ZabbixHandler } from './zabbix.handler';


interface AlertingGroupItems {
    source: string;
    itemIds: string[];
    items: ItemInterface[];
    metricSpecifications: IMetric[];
}


@Injectable()
export class AlertHandler implements OnApplicationShutdown {
    private settings: SettingsItem;
    private winstonLogger: winston.Logger;
    constructor(
        @InjectRepository(Alerting) private alertingRepository: Repository<Alerting>,
        @InjectRepository(AlertingLaunch) private alertingLaunchRepository: Repository<AlertingLaunch>,
        @InjectRepository(AlertingGroup) private alertingGroupRepository: Repository<AlertingGroup>,
        @InjectRepository(AlertingHistory) private alertingHistoryRepository: Repository<AlertingHistory>,
        @InjectRepository(AlertingHistoryItem) private alertingHistoryItemsRepository: Repository<AlertingHistoryItem>,
        @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
        @InjectRepository(PingStatus) private pingStatusRepository: Repository<PingStatus>,
        @InjectRepository(ItemProperty) private itemPropertyRepository: Repository<ItemProperty>,

        private mailService: MailService,
        private snmpHandler: SnmpHandler,
        private serviceNowHandler: ServiceNowHandler,
        private customIntegrationsHandler: CustomIntegrationsHandler,
        private zabbixHandler: ZabbixHandler,
    ) {
        this.winstonLogger = LoggerFactory('alerting');
    }

    onApplicationShutdown(signal?: string) {
        this.winstonLogger.close();
    }

    private async loadAlertingGroupItems(alertingGroup: AlertingGroup): Promise<AlertingGroupItems> {
        let items: ItemInterface[] = [];
        let source: string = alertingGroup.label;
        if (alertingGroup.custom_group_id) {
            const cg = await CustomGroupWrapper.getCustomGroup(alertingGroup.custom_group_id);
            if (!cg) {
                console.warn("[Alerting] CG " + alertingGroup.custom_group_id + " not found");
            }
            items = (await CustomGroupWrapper.getItems(alertingGroup.custom_group_id, true));
            source = "Custom group: " + cg.label;
        } else {
            items = (await ItemGroupWrapper.getItems(alertingGroup.item_group_id, "alerting", true));
        }

        return {
            itemIds: items.map(item => item.item_id),
            items: items,
            source: source,
            metricSpecifications: await Item.getMetrics(items.map(item => item.item_id)),
        };
    }

    private async getAlertingGroups(alertType: AlertType = undefined, classes: string[] = undefined): Promise<AlertingGroup[]> {
        return this.alertingGroupRepository.find({
            relations: {
                _group: true,
                created_by: true,
                alerts: {
                    mail_groups: true,
                    alerting_launches: true,
                    _alerting_integrations: {
                        _alerting_integration: true
                    },
                    _zabbix_integrations: {
                        _zabbix_integration: true
                    }
                }
            },
            where: {
                class: classes ? In(classes) : undefined,
                alertType: alertType ? alertType : undefined,
                disabled: false
            }
        });
    }

    private async getAlertingGroupByAlert(alertId) {
        return this.alertingGroupRepository.find({
            relations: {
                _group: true,
                created_by: true,
                alerts: {
                    mail_groups: true,
                    alerting_launches: true,
                    _alerting_integrations: {
                        _alerting_integration: true
                    },
                    _zabbix_integrations: {
                        _zabbix_integration: true
                    }
                }
            },
            where: {
                alerts: {
                    alerting_id: alertId
                }
            }
        });
    }

    private getDefaultRepeat() {
        return (+this.settings.ALERTING_REPEAT_TIME - 1) * 60;
    }

    private getDefaultScanningLength() {
        //return +this.settings.ALERTING_PEAK_TIME * 60;
        return 10 * 60;
    }

    private getMaximumLookBackTime() {
        return 30 * 60; // 30 minutes
    }

    private findLastCompleteDataPoint(metrics: {} | IMetricItem, itemIds: Array<string>, metric: string): Date | null {

        const lastDataPoints: Map<string, Date> = new Map();
        for (const itemId of itemIds) {
            if (!metrics[itemId] || !metrics[itemId][metric]) {
                continue;
            }
            for (const tp of Object.keys(metrics[itemId][metric]).reverse()) {
                const element = metrics[itemId][metric][tp];
                if (element !== null) {
                    lastDataPoints.set(itemId, new Date(tp));
                    break;
                }
            }
        }

        let hasNull = false;
        let leastRecent = null;
        //console.warn(JSON.stringify([...lastDataPoints.entries()],undefined,2));
        lastDataPoints.forEach(value => {
            if (value === null) {
                hasNull = true;
            } else if (value && (!leastRecent || value < leastRecent)) {
                leastRecent = value;
            }
        });
        if (hasNull) {
            return null;
        }
        return leastRecent;
    }

    private getItemsMetricsMap(metrics: {} | IMetricItem, metric) {
        const metricsMap: Map<string, Array<{ date: Date, value: number | null; }>> = new Map();

        for (const itemId in metrics) {
            if (!metrics[itemId] || !metrics[itemId][metric]) {
                continue;
            }
            for (const timePoint in metrics[itemId][metric]) {
                const date = new Date(timePoint);
                if (date.getTime() > Date.now() + 5 * 60 * 1000) {
                    continue;
                }
                const itemMetrics = metricsMap.get(itemId) ?? [];
                itemMetrics.push({ date: date, value: metrics[itemId][metric][timePoint] });
                metricsMap.set(itemId, itemMetrics);
            }
        }
        //honestly, not sure this needs to be done, but better safe than sorry
        metricsMap.forEach((itemMetrics) => { itemMetrics.sort((a, b) => (a.date.getTime() - b.date.getTime())); });

        return metricsMap;
    }

    private filterOutRecentlyTriggering(itemIds: Array<string>, alert: Alerting, checkUntil: Date, label: string, debugInfo?: any): Array<string> {
        const alertingLaunchesMap: Map<string, AlertingLaunch> = new Map();
        alert.alerting_launches.forEach(alertingLaunch => alertingLaunchesMap.set(alertingLaunch.item_id, alertingLaunch));
        const filteredItemIds = itemIds.filter(itemId => {
            const alertingLaunch = alertingLaunchesMap.get(itemId);
            if (!alertingLaunch?.last_triggered_at) {
                this.winstonLogger.info(`[AG ${label} ${alert.alerting_id} ] item ID ${itemId} is a new item triggering this alert.`);

                return true;
            }

            const repeat = alert.repeat ? ((+alert.repeat - 1) * 60) : this.getDefaultRepeat();
            if (this.computeInterval(alertingLaunch.last_triggered_at, checkUntil) <= repeat) {
                this.winstonLogger.info(`[AG ${label} ${alert.alerting_id} ] item ID ${itemId} were triggered recently (${alertingLaunch.last_triggered_at}) and repeat is ${repeat} minutes. Skipping.`);
                debugInfo?.skippedItemIds.push(itemId);

                return false;
            }
            this.winstonLogger.info(`[AG ${label} ${alert.alerting_id} ] item ID ${itemId} were triggered far ago (${alertingLaunch.last_triggered_at}) and repeat is ${repeat} minutes.`);

            return true;
        });
        return filteredItemIds;
    }

    private filterOutRecentlyChecked(itemIds: Array<string>, alert: Alerting, checkUntil: Date, label: string, debugInfo?: any): Array<string> {
        const alertingLaunchesMap: Map<string, AlertingLaunch> = new Map();
        alert.alerting_launches.forEach(alertingLaunch => alertingLaunchesMap.set(alertingLaunch.item_id, alertingLaunch));
        const filteredItemIds = itemIds.filter(itemId => {
            const alertingLaunch = alertingLaunchesMap.get(itemId);
            if (!alertingLaunch?.last_checked_at) {
                this.winstonLogger.info(`[AG ${label} ${alert.alerting_id} ] item ID ${itemId} is a new item triggering this alert.`);

                return true;
            }

            const repeat = alert.repeat ? ((+alert.repeat - 1) * 60) : this.getDefaultRepeat();
            if (this.computeInterval(alertingLaunch.last_checked_at, checkUntil) <= repeat) {
                this.winstonLogger.info(`[AG ${label} ${alert.alerting_id} ] item ID ${itemId} were checked recently (${alertingLaunch.last_checked_at}) and repeat is ${repeat} minutes. Skipping.`);
                debugInfo?.skippedItemIds.push(itemId);

                return false;
            }
            this.winstonLogger.info(`[AG ${label} ${alert.alerting_id} ] item ID ${itemId} were checked far ago (${alertingLaunch.last_checked_at}) and repeat is ${repeat} minutes.`);

            return true;
        });
        return filteredItemIds;
    }

    private scanForLaunchOverlimit(itemMetricsArray: Array<{ date: Date, value: number | null; }>, limit: number, scanningLength: number, start: Date, end: Date, debugInfo: any, itemId: string): { return_value: boolean, valueArray: number[]; } {
        let overLimitStart = null;
        let valueArray: number[] = [];
        //console.dir(itemMetricsArray, { depth: null });
        for (const { date, value } of itemMetricsArray) {
            if (overLimitStart) {
                if (value === null) {
                    debugInfo.nullsBridged.push({ itemId: itemId, date: date });
                    valueArray.push(valueArray[valueArray.length - 1] ?? limit);
                    if (this.computeInterval(overLimitStart, date) >= scanningLength) {
                        return {
                            return_value: true,
                            valueArray: valueArray,
                        };
                    }
                } else if (value >= limit) {
                    if (this.computeInterval(overLimitStart, date) >= scanningLength) {
                        this.winstonLogger.info(`[AG] Limit: ${limit} overLimitStart: ${overLimitStart} scanning Length ${scanningLength} reached at ${date} with value ${value}`);
                        valueArray.push(value);
                        return {
                            return_value: true,
                            valueArray: valueArray,
                        };
                    }
                } else if (value < limit) {
                    if (this.computeInterval(overLimitStart, this.computeDate(date)) >= scanningLength) {
                        this.winstonLogger.info(`[AG] Limit: ${limit} overLimitStart: ${overLimitStart} scanning Length ${scanningLength} reached at ${date} with value ${value}`);

                        return {
                            return_value: true,
                            valueArray: valueArray,
                        };
                    }
                    valueArray = [];
                    overLimitStart = null;
                }
            } else {
                if (value >= limit) {
                    valueArray.push(value);
                    overLimitStart = date;
                }
            }
        }

        return {
            return_value: false,
            valueArray: valueArray,
        };
    }

    private scanForLaunchUnderlimit(itemMetricsArray: Array<{ date: Date, value: number | null; }>, limit: number, scanningLength: number, start: Date, end: Date, debugInfo: any, itemId: string): { return_value: boolean, valueArray: number[]; } {
        const step = 60; //1 minute
        let overLimitStart = null;
        let valueArray: number[] = [];
        for (const { date, value } of itemMetricsArray) {
            if (overLimitStart) {
                if (value === null) {
                    debugInfo.nullsBridged.push({ itemId: itemId, date: date });
                    valueArray.push(valueArray[valueArray.length - 1] ?? limit);
                    if (this.computeInterval(overLimitStart, date) >= scanningLength) {
                        return {
                            return_value: true,
                            valueArray: valueArray,
                        };
                    }
                } else if (value <= limit) {
                    if (this.computeInterval(overLimitStart, date) >= scanningLength) {
                        this.winstonLogger.info(`[AG] Limit: ${limit} underLimitStart: ${overLimitStart} scanning Length ${scanningLength} reached at ${date} with value ${value}`);
                        valueArray.push(value);
                        return {
                            return_value: true,
                            valueArray: valueArray,
                        };
                    }
                } else if (value > limit) {
                    if (this.computeInterval(overLimitStart, this.computeDate(date)) >= scanningLength) {
                        this.winstonLogger.info(`[AG] Limit: ${limit} underLimitStart: ${overLimitStart} scanning Length ${scanningLength} reached at ${date} with value ${value}`);

                        return {
                            return_value: true,
                            valueArray: valueArray,
                        };
                    }
                    valueArray = [];
                    overLimitStart = null;
                }
            } else {
                if (value !== null && value <= limit) {
                    valueArray.push(value);
                    overLimitStart = date;
                }
            }
        }

        return {
            return_value: false,
            valueArray: valueArray,
        };
    }

    private roundToWholeMinutes(date: Date): Date {
        return new Date(Math.floor(date.getTime() / 60000) * 60000);
    }

    private computeDate(date: Date, ...secondsToAdd: number[]) {
        const time: number = secondsToAdd.reduce((acc, val) => (val * 1000 + acc), date.getTime());

        return this.roundToWholeMinutes(new Date(time));
    }

    private computeTimeInSeconds(date: Date): number {
        return date.getTime() / 1000;
    }

    /**
     * Compute time difference in seconds
     * @param from start of an interval
     * @param to end of an interval
     * @returns interval in seconds
     */
    private computeInterval(from: Date, to: Date): number {
        return Math.floor((to.getTime() - from.getTime()) / 1000);
    }

    private async saveTriggeredAlert(alert: Alerting, itemIds: string[], triggeredAt: Date, overlimitAveragePerId: IValuePerId) {
        alert.triggered = Math.round(triggeredAt.getTime() / 1000);

        // I hope this update doesn't break it
        await this.alertingRepository
            .createQueryBuilder()
            .update()
            .set({ triggered: alert.triggered })
            .where("alerting_id = :alerting_id", { alerting_id: alert.alerting_id })
            .execute();

        //await this.alertingRepository.save(alert);

        const alertingLaunchSavePromises = [];
        itemIds.forEach(itemId => {
            const alertingLaunch = new AlertingLaunch();
            alertingLaunch.alerting_id = alert.alerting_id;
            alertingLaunch.item_id = itemId;
            alertingLaunch.last_triggered_at = triggeredAt;
            alertingLaunch.value = overlimitAveragePerId[itemId] ? overlimitAveragePerId[itemId].toString() : null;
            alertingLaunchSavePromises.push(this.alertingLaunchRepository.save(alertingLaunch));
        });
        if (!alertingLaunchSavePromises.length) {

            return;
        }
        return Promise.all(alertingLaunchSavePromises);
    }

    private async saveProcessedAlert(alert: Alerting, itemIds: string[], checkUntil: Date, processedItems) {
        const alertingLaunchSavePromises = [];
        itemIds.forEach(itemId => {
            const alertingLaunch = new AlertingLaunch();
            alertingLaunch.alerting_id = alert.alerting_id;
            alertingLaunch.item_id = itemId;
            alertingLaunch.last_processed_at = processedItems[itemId];
            alertingLaunch.last_checked_at = checkUntil;
            alertingLaunchSavePromises.push(this.alertingLaunchRepository.save(alertingLaunch));
        });
        if (!alertingLaunchSavePromises.length) {

            return;
        }
        return Promise.all(alertingLaunchSavePromises);
    }

    private async gatherTriggeringItems(alert: Alerting, alertingGroup: AlertingGroup, checkUntil: Date, loadedItems: AlertingGroupItems): Promise<[ObjectItem[], IValuePerId]> {
        let itemIds: string[] = loadedItems.itemIds;
        let valuePerId: IValuePerId = {};
        // exclude hours check
        alert.checked_until = alert.checked_until ? alert.checked_until : undefined; //START
        const nowHours = new Date(this.roundToWholeMinutes(checkUntil).toLocaleString("en-US", { timeZone: alertingGroup.created_by.timezone })).getHours();
        if (isExcludedHour(nowHours, alert.exclude_start, alert.exclude_end) || isExcludedHour(nowHours, alert.ignore_start, alert.ignore_end)) {
            this.winstonLogger.info(`[AG ${alertingGroup.label} ${alert.alerting_id} ] exclude/quiet hours, skipping [now:${nowHours} start:${alert.exclude_start} end:${alert.exclude_end}]`);

            return [undefined, undefined];
        }

        // acl filter
        let groupIds: number[] = [];
        if (alertingGroup._group && alertingGroup._group.group_id) {
            groupIds = [alertingGroup._group.group_id];
        } else {
            const user = await User.getUserById(alertingGroup.created_by.user_id, true);
            groupIds = user.groups.map(group => group.group_id);
        }
        itemIds = await ACLCheck.filterItems(groupIds, itemIds);

        const scanningLength = alert.peak ? (+alert.peak * 60) : this.getDefaultScanningLength(); //in seconds
        let start: Date;
        const end = checkUntil;
        //console.log("alert.checked_until", alert.checked_until);
        if (alert.checked_until && this.computeInterval(alert.checked_until, end) < this.getMaximumLookBackTime()) {
            start = alert.checked_until;
            this.winstonLogger.info(`[AG ${alertingGroup.label} ${alert.alerting_id} ] checked until found (${alert.checked_until}), start: ${start} end: ${end}`);
        } else {
            start = this.computeDate(end, - this.getMaximumLookBackTime(), - (alert.repeat * 60));
            this.winstonLogger.info(`[AG ${alertingGroup.label} ${alert.alerting_id} ] checked until not found, start: ${start} end: ${end}`);
        }
        //console.log("alert.checked_until", alert.checked_until);
        //console.log("alert.start", start);

        if (isExcludedHour(start.getHours(), alert.exclude_start, alert.exclude_end)) {
            start = new Date(checkUntil);
            start.setMinutes(0);
            start.setSeconds(0);
        }

        if (this.computeInterval(start, end) < scanningLength) {
            this.winstonLogger.info(`[AG ${alertingGroup.label} ${alert.alerting_id} ] Interval: ${this.computeInterval(start, end)} shorter than scanningLength: ${scanningLength}, skipping`);

            return [undefined, undefined]; // If there is not enough time length to scan, skip
        }

        let triggeringItemIds = [];

        if (alertingGroup.alertType == AlertType.PERFORMANCE) {
            try {
                if (alert.alerting_id == "aeaef22c-fe64-483a-b9c2-24304ee6befe") {
                    this.winstonLogger.info("START:::::::::::::::::::::::::::::::::::::::::::::::::::" + new Date());
                }
                const performanceBuilder = await new PerformanceBuilder([alert.metric], itemIds).init();
                const metrics = await performanceBuilder.getTimeseries(this.computeTimeInSeconds(start), this.computeTimeInSeconds(new Date(end.getTime() + scanningLength * 1000)), true, true, 5);
                if (alert.alerting_id == "aeaef22c-fe64-483a-b9c2-24304ee6befe") {
                    this.winstonLogger.info(`start: ${start} end: ${end}, `);
                    this.winstonLogger.info(JSON.stringify(performanceBuilder, null, 2));
                }
                if (!metrics) {
                    this.winstonLogger.info(`[AG ${alertingGroup.label} ${alert.alerting_id} ] No relevant metrics data found, skipping.`);

                    return [undefined, undefined];
                }

                const rawLastComplete = this.findLastCompleteDataPoint(metrics, itemIds, alert.metric);
                const lastCompleteDataPointWithOffset = rawLastComplete != null && rawLastComplete != undefined
                    ? new Date(rawLastComplete.getTime() + scanningLength * 1000)
                    : null;
                this.winstonLogger.info(`[AG ${alertingGroup.label} ${alert.alerting_id} ] Last Complete Data Point at ${rawLastComplete}.`);
                if (alert.alerting_id == "aeaef22c-fe64-483a-b9c2-24304ee6befe") {
                    this.winstonLogger.info("rawLastComplete", rawLastComplete);
                    this.winstonLogger.info("lastCompleteDataPointWithOffset", lastCompleteDataPointWithOffset);
                }
                const debugInfo = {
                    alertingGroup: alertingGroup,
                    start: start,
                    end: end,
                    scanningLength: scanningLength,
                    checked_until_before: alert.checked_until,
                    checked_until_after: null,
                    last_complete_data_point: rawLastComplete,
                    skippedItemIds: [],
                    nullsBridged: [],
                    launchScan: [],
                    scanLength: 0
                };
                if (alert.alerting_id == "aeaef22c-fe64-483a-b9c2-24304ee6befe") {
                    this.winstonLogger.info(JSON.stringify(debugInfo, null, 2));
                    this.winstonLogger.info("LOL" + this.computeInterval(start, rawLastComplete));
                }
                const newCheckedUntil = rawLastComplete != null ? lastCompleteDataPointWithOffset : end;
                alert.checked_until = newCheckedUntil;
                // I hope this update doesn't break it
                await this.alertingRepository
                    .createQueryBuilder()
                    .update()
                    .set({ checked_until: newCheckedUntil })
                    .where("alerting_id = :alerting_id", { alerting_id: alert.alerting_id })
                    .execute();
                // await this.alertingRepository.save(alert);
                this.winstonLogger.info(`[AG ${alertingGroup.label} ${alert.alerting_id} ] Last Complete Data Point at ${rawLastComplete} and offset ${lastCompleteDataPointWithOffset} saved.`);
                debugInfo.checked_until_after = alert.checked_until;
                if (alert.alerting_id == "aeaef22c-fe64-483a-b9c2-24304ee6befe") {
                    this.winstonLogger.info(JSON.stringify(debugInfo, null, 2));
                }
                const itemsMetricsMap = this.getItemsMetricsMap(metrics, alert.metric);
                itemsMetricsMap.forEach((itemMetricsArray, itemId) => {
                    //duplicate code was chosen over the unreadable hell ifelsing this would have unleashed
                    let launchScan = alert.limitGreaterThan ? this.scanForLaunchOverlimit(itemMetricsArray, alert.limit, scanningLength, start, end, debugInfo, itemId)
                        : this.scanForLaunchUnderlimit(itemMetricsArray, alert.limit, scanningLength, start, end, debugInfo, itemId);

                    if (alert.alerting_id == "aeaef22c-fe64-483a-b9c2-24304ee6befe") {
                        this.winstonLogger.info(JSON.stringify(launchScan, null, 2));
                    }
                    if (launchScan.return_value) {
                        //intentional debug
                        if (alert.alerting_id == "aeaef22c-fe64-483a-b9c2-24304ee6befe") {
                            this.winstonLogger.info(`[AG ${alertingGroup.label} ${alert.alerting_id} ] Alert triggered by ItemId: ${itemId}. VALUES: ${JSON.stringify(launchScan.valueArray, null, 2)}`);
                        }
                        debugInfo.launchScan = launchScan.valueArray;
                        debugInfo.scanLength = launchScan.valueArray.length;
                        const average = launchScan.valueArray.reduce((a, b) => Number(a) + Number(b)) / launchScan.valueArray.length;
                        valuePerId[itemId] = average;
                        triggeringItemIds.push(itemId);
                        this.winstonLogger.info(`[AG ${alertingGroup.label} ${alert.alerting_id} ] Alert triggered by ItemId: ${itemId}.`);
                        if (alert.alerting_id == "aeaef22c-fe64-483a-b9c2-24304ee6befe") {
                            this.winstonLogger.info(JSON.stringify(debugInfo, null, 2));
                        }
                    }
                });
                if (alert.alerting_id == "aeaef22c-fe64-483a-b9c2-24304ee6befe") {
                    this.winstonLogger.info(":::::::::::::::::::::::::::::::::::::::::::::::::::");
                }
            } catch (e) {
                this.winstonLogger.error(`[AG ${alertingGroup.label}] [A ${alert.metric}] Error: ${e}`);
                return [undefined, undefined];
            }
        } else if (alertingGroup.alertType == AlertType.ANOMALY) {
            triggeringItemIds = itemIds;
        } else if (alertingGroup.alertType == AlertType.PREDICTIVE) {
            triggeringItemIds = itemIds;
        } else if (alertingGroup.alertType == AlertType.PING) {
            try {
                let hsItems = await this.pingStatusRepository.find({
                    where: {
                        item_id: In(itemIds),
                        status: Status.ERROR,
                    }
                });
                hsItems = hsItems.filter(hs => {
                    const ip: string = hs.ip_address;
                    if (filterIpPerSubnet(ip, alertingGroup.excludeSubnets)) {
                        valuePerId[hs.item_id] = hs.ip_address;
                    }
                });
                triggeringItemIds = Object.keys(valuePerId);
            } catch (e) {
                this.winstonLogger.error(`[AG ${alertingGroup.label}] [AT ${alertingGroup.alertType}] [A ${alert.metric}] Error: ${e}`);
            }
        }


        if (!triggeringItemIds.length) {
            this.winstonLogger.info(`[AG ${alertingGroup.label} ${alert.alerting_id} ] No trigering items found.`);

            return [undefined, undefined];
        }
        const newTriggeringItemIds = this.filterOutRecentlyTriggering(triggeringItemIds, alert, checkUntil, alertingGroup.label);
        if (!newTriggeringItemIds.length) {
            this.winstonLogger.info(`[AG ${alertingGroup.label} ${alert.alerting_id} ] All trigering items have been filtered out, because they were too recent (Repeat: ${alert.repeat} minutes).`);

            return [undefined, undefined];
        }

        const triggeringItems = await this.objectItemsRepository.find({
            where: {
                item_id: In(newTriggeringItemIds)
            },
            order: {
                label: 'ASC'
            },
            relations: {
                hw_type_entity: true,
                parents: {
                    _parent: true
                },
                agent: {
                    _agent: true
                },
                agent_host: {
                    _item: {
                        hw_type_entity: true,
                    }
                },
            }
        });

        return [triggeringItems, valuePerId];
    }

    private async sendSnmpTraps(
        alert: Alerting,
        alertingGroup: AlertingGroup,
        triggeringItems: ObjectItem[],
        overlimitAveragePerId: IValuePerId,
        metricSpecification: IMetric,
    ) {
        if (!this.settings.GLOB_SNMP_TRAP_HOST || !this.settings.GLOB_SNMP_COMMUNITY) {
            return;
        }

        try {
            // const snmpHost = this.settings.GLOB_SNMP_TRAP_HOST;
            const snmpHosts = this.settings.GLOB_SNMP_TRAP_HOST.split(',').map(host => host.trim());
            const communityString = this.settings.GLOB_SNMP_COMMUNITY;
            const enterpriseOid = '1.3.6.1.4.1.40540';

            for (const item of triggeringItems) {
                const itemId = item.item_id;

                const value = overlimitAveragePerId[itemId] && metricSpecification.metric
                    ? MetricTools.formatNumber(overlimitAveragePerId[itemId], metricSpecification, true) as string
                    : overlimitAveragePerId[itemId]
                        ? String(overlimitAveragePerId[itemId])
                        : 'null';

                const oidValues = {
                    [`${enterpriseOid}.1.1`]: alertingGroup.label,
                    [`${enterpriseOid}.1.2`]: item.subsystem,
                    [`${enterpriseOid}.1.3`]: item.label,
                    [`${enterpriseOid}.1.4`]: value,
                    [`${enterpriseOid}.1.5`]: alert.metric,
                    [`${enterpriseOid}.1.6`]: alert.level,
                };

                const promiseArray = [];
                for (const host of snmpHosts) {
                    promiseArray.push(this.snmpHandler.sendSNMPTrap(host, communityString, oidValues).catch(error => {
                        this.winstonLogger.error(`[AG ${alertingGroup.label}] Error sending SNMP trap to ${host}: ${error.message}`);
                    }));
                }

                for (const p of promiseArray) {
                    await p;
                }
            }
        } catch (e) {
            this.winstonLogger.error(`[AG ${alertingGroup.label}] SNMP sent trap failed: ${e}`);
        }
    }

    private async customIntegrations(
        alert: Alerting,
        alertingGroup: AlertingGroup,
        triggeringItems: ObjectItem[],
        overlimitAveragePerId: IValuePerId,
        metricSpecification: IMetric,
    ) {

        enum PlaceholderKey {
            '{METRIC}' = '{METRIC}',
            '{LIMIT}' = '{LIMIT}',
            '{LEVEL}' = '{LEVEL}',
            '{ALERT_NAME}' = '{ALERT_NAME}',
            '{AUTHOR}' = '{AUTHOR}',
            '{TIME}' = '{TIME}',
            '{ITEMS}' = '{ITEMS}',
            '{ITEM_IDS}' = '{ITEM_IDS}',
            '{VALUES}' = '{VALUES}',
            '{PARENTS}' = '{PARENTS}',
            '{ITEMS_WITH_PARENTS}' = '{ITEMS_WITH_PARENTS}',
            '{ITEMS_WITH_VALUES}' = '{ITEMS_WITH_VALUES}',
            '{SUBSYSTEM}' = '{SUBSYSTEM}',
            '{ITEMS_WITH_TAGS}' = '{ITEMS_WITH_TAGS}',
            '{MORE_INFO}' = '{MORE_INFO}',
        }

        try {
            for (const relation of alert._alerting_integrations) {
                const integration = relation._alerting_integration;

                if (!integration.url) {
                    this.winstonLogger.error(`[AG ${alertingGroup.label}] Integration ${integration.label} missing URL`);
                    continue;
                }
                try {
                    // items with parents
                    const itemsWithParents: ItemInterface[] = addRootParent(
                        ObjectItemToArchItem(
                            await this.objectItemsRepository.find({
                                relations: {
                                    parents: {
                                        _parent: true
                                    }
                                }, where: {
                                    item_id: In(triggeringItems.map(item => item.item_id))
                                }
                            })
                        )
                    );
                    // check body for placeholder ITEMS_WITH_TAGS and use only if present
                    const bodyStrCheck = JSON.stringify(integration.body);
                    let itemsTagsMap: { [item_id: string]: string[]; } = {};
                    if (bodyStrCheck.includes('{ITEMS_WITH_TAGS}')) {
                        itemsTagsMap = await TagWrapper.getTagsWithCategoryForItemIds(
                            triggeringItems.map(item => item.item_id)
                        );
                    }
                    // check body for placeholder MORE_INFO and only load if present
                    let additionalItemInfo: AlertingAdditionalInfo = {};
                    if (bodyStrCheck.includes('{MORE_INFO}') && Array.isArray(alert.property_keys) && alert.property_keys.length > 0) {
                        try {
                            const properties = await this.itemPropertyRepository.find({
                                where: {
                                    item_id: In(triggeringItems.map(item => item.item_id)),
                                    property_name: In(alert.property_keys),
                                }
                            });
                            for (const prop of properties) {
                                if (!additionalItemInfo[prop.item_id]) {
                                    additionalItemInfo[prop.item_id] = [];
                                }
                                additionalItemInfo[prop.item_id].push(prop);
                            }
                        } catch (e) {
                            this.winstonLogger.error(`[AG ${alertingGroup.label}] [Metric ${alert.metric}] no additional info found for MORE_INFO placeholder`);
                        }
                    }
                    // if per item enabled for integration use this
                    if (integration.send_per_item_integrations) {
                        for (const item of triggeringItems) {
                            const itemParentMap = new Map([
                                [item.item_id, itemsWithParents.find(i => i.item_id === item.item_id)?.root_parent?.label || null]
                            ]);

                            let bodyStr = JSON.stringify(integration.body);

                            const value = overlimitAveragePerId[item.item_id];
                            const formattedValue = value && metricSpecification?.metric
                                ? MetricTools.formatNumber(value, metricSpecification, true)
                                : value?.toString() || 'null';

                            for (const key of Object.values(PlaceholderKey)) {
                                if (bodyStr.includes(key)) {
                                    let replacement = '';
                                    switch (key) {
                                        case PlaceholderKey['{METRIC}']:
                                            replacement = alert.metric;
                                            break;
                                        case PlaceholderKey['{LIMIT}']:
                                            replacement = alert.limit?.toString() || '';
                                            break;
                                        case PlaceholderKey['{LEVEL}']:
                                            replacement = alert.level || '';
                                            break;
                                        case PlaceholderKey['{ALERT_NAME}']:
                                            replacement = alertingGroup.label || '';
                                            break;
                                        case PlaceholderKey['{AUTHOR}']:
                                            replacement = alertingGroup.created_by.username;
                                            break;
                                        case PlaceholderKey['{TIME}']:
                                            replacement = new Intl.DateTimeFormat('sv-SE', {
                                                year: 'numeric',
                                                month: 'numeric',
                                                day: 'numeric',
                                                hour: 'numeric',
                                                minute: 'numeric',
                                                timeZone: alertingGroup.created_by.timezone,
                                            }).format(alert.triggered * 1000);
                                            break;
                                        case PlaceholderKey['{ITEMS}']:
                                            replacement = item.label;
                                            break;
                                        case PlaceholderKey['{ITEM_IDS}']:
                                            replacement = item.item_id;
                                            break;
                                        case PlaceholderKey['{VALUES}']:
                                            replacement = formattedValue;
                                            break;
                                        case PlaceholderKey['{PARENTS}']:
                                            replacement = itemParentMap.get(item.item_id) || '';
                                            break;
                                        case PlaceholderKey['{ITEMS_WITH_PARENTS}']:
                                            const parentName = itemParentMap.get(item.item_id);
                                            replacement = parentName ? `${item.label}:${parentName}` : item.label;
                                            break;
                                        case PlaceholderKey['{ITEMS_WITH_VALUES}']:
                                            replacement = `${item.label}:${formattedValue}`;
                                            break;
                                        case PlaceholderKey['{SUBSYSTEM}']:
                                            const subsysParts = EmailAlert.createSubsystemsInfo(item);
                                            replacement = subsysParts ? `${subsysParts.first} / ${subsysParts.second}` : '';
                                            break;
                                        case PlaceholderKey['{ITEMS_WITH_TAGS}']:
                                            const itemTags = itemsTagsMap[item.item_id] || [];
                                            replacement = `${item.label}:[${itemTags.join(',')}]`;
                                            break;
                                        case PlaceholderKey['{MORE_INFO}']:
                                            const itemProps = additionalItemInfo[item.item_id] || [];
                                            replacement = itemProps.map(p => `${p.property_name}:${p.property_value}`).join(',');
                                            break;
                                    }
                                    bodyStr = bodyStr.replaceAll(key, replacement);
                                }
                            }

                            const body = JSON.parse(bodyStr);
                            await this.customIntegrationsHandler.sendCustomIntegration({
                                ...integration,
                                body
                            });
                            // }).catch(error => {
                            //     this.winstonLogger.error(`[AG ${alertingGroup.label}] Error sending to integration ${integration.label} for item ${item.label}: ${error.message}`);
                            // });
                            this.winstonLogger.info(`[AG ${alertingGroup.label}] Successfully sent alert to integration ${integration.label} for item ${item.label}`);
                        }
                    } else {

                        let bodyStr = JSON.stringify(integration.body);
                        // for the same order as items, items with values, ids
                        const itemParentMap = new Map(
                            itemsWithParents.map(item => [
                                item.item_id,
                                item.root_parent ? item.root_parent.label || JSON.stringify(item.root_parent) : null
                            ])
                        );

                        const placeholderReplace: { [key in PlaceholderKey]: string | object } = {
                            '{METRIC}': () => { return alert.metric; },
                            '{LIMIT}': alert.limit?.toString() || '',
                            '{LEVEL}': alert.level || '',
                            '{ALERT_NAME}': alertingGroup.label || '',
                            '{AUTHOR}': alertingGroup.created_by.username,
                            '{TIME}': () => {
                                const formattedDate = new Intl.DateTimeFormat('sv-SE', {
                                    year: 'numeric',
                                    month: 'numeric',
                                    day: 'numeric',
                                    hour: 'numeric',
                                    minute: 'numeric',
                                    timeZone: alertingGroup.created_by.timezone,
                                }).format(alert.triggered * 1000); // Convert ts to milliseconds
                                return formattedDate;
                            },
                            '{ITEMS}': triggeringItems.map(item => item.label).toString(),
                            '{ITEM_IDS}': triggeringItems.map(item => item.item_id).toString(),
                            '{VALUES}': () => {
                                return triggeringItems
                                    .map(item => {
                                        const itemId = item.item_id;
                                        const rawValue = overlimitAveragePerId[itemId];
                                        return rawValue;
                                    })
                                    .join(',') || '';
                            },
                            '{ITEMS_WITH_PARENTS}': () => {
                                return triggeringItems
                                    .map(item => {
                                        const parentName = itemParentMap.get(item.item_id);
                                        return parentName ? `${item.label}:${parentName}` : `${item.label}`;
                                    })
                                    .join(',') || '';
                            },
                            '{ITEMS_WITH_VALUES}': () => {
                                return triggeringItems
                                    .map(item => {
                                        const itemId = item.item_id;
                                        const itemName = item.label;
                                        const rawValue = overlimitAveragePerId[itemId];
                                        const formattedValue =
                                            rawValue && metricSpecification?.metric
                                                ? MetricTools.formatNumber(rawValue, metricSpecification, true)
                                                : rawValue;
                                        return `${itemName}:${formattedValue}`;
                                    })
                                    .join(',') || '';
                            },
                            '{PARENTS}': () => {
                                return triggeringItems
                                    .map(item => {
                                        const parentName = itemParentMap.get(item.item_id);
                                        return parentName || '';
                                    })
                                    .join(',') || '';
                            },
                            '{SUBSYSTEM}': () => {
                                const subsysParts = EmailAlert.createSubsystemsInfo(triggeringItems[0]);
                                if (!subsysParts) {
                                    return '';
                                }
                                return `${subsysParts.first} / ${subsysParts.second}`;
                            },
                            '{ITEMS_WITH_TAGS}': () => {
                                return triggeringItems
                                    .map(item => {
                                        const itemTags = itemsTagsMap[item.item_id] || [];
                                        return `${item.label}:[${itemTags.join(',')}]`;
                                    })
                                    .join(',') || '';
                            },
                            '{MORE_INFO}': () => {
                                return triggeringItems
                                    .map(item => {
                                        const itemPropsArr = additionalItemInfo[item.item_id] || [];
                                        const propsStr = itemPropsArr.map(p => `${p.property_name}:${p.property_value}`).join(',');
                                        return `${item.label}:[${propsStr}]`;
                                    })
                                    .join(',') || '';
                            },
                        };
                        // loop placeholders and execute only if present
                        for (const key in PlaceholderKey) {
                            if (bodyStr.includes(key)) {
                                bodyStr = bodyStr.replaceAll(key, placeholderReplace[key]);
                            }
                        }

                        const body = JSON.parse(bodyStr);

                        await this.customIntegrationsHandler.sendCustomIntegration({
                            ...integration,
                            body
                        });
                        // }).catch(error => {
                        //     this.winstonLogger.error(`[AG ${alertingGroup.label}] Error sending to integration ${integration.label}: ${error.message}`);
                        // });

                        this.winstonLogger.info(`[AG ${alertingGroup.label}] Successfully sent alert to integration ${integration.label} for ${triggeringItems.length} items`);
                    }
                } catch (error) {
                    const errorMessage = error?.message || (typeof error === 'string' ? error : JSON.stringify(error));
                    this.winstonLogger.error(`[AG ${alertingGroup.label}] Error sending to integration ${integration.label}: ${errorMessage}`);
                    continue;
                }
            }
        } catch (e) {
            this.winstonLogger.error(`[AG ${alertingGroup.label}] Custom integrations sending failed: ${e}`);
        }
    }

    private async zabbix(
        alert: Alerting,
        alertingGroup: AlertingGroup,
        triggeringItems: ObjectItem[],
        overlimitAveragePerId: IValuePerId,
        metricSpecification: IMetric,
    ) {
        const currentTime = new Date().toLocaleString();

        try {
            const parentPerItem = getParentPerItem(triggeringItems);
            const itemParentMap = new Map(
                triggeringItems.map(item => [
                    item.item_id,
                    parentPerItem[item.item_id]?.label ?? null
                ])
            );

            for (const relation of alert._zabbix_integrations) {
                const integration = relation._zabbix_integration;

                try {
                    // if per item 1
                    if (integration.send_per_item_integrations) {
                        for (const item of triggeringItems) {

                            const value = overlimitAveragePerId[item.item_id];
                            const formattedValue = value && metricSpecification?.metric
                                ? MetricTools.formatNumber(value, metricSpecification, true)
                                : value?.toString() || 'null';

                            const parentLabel = itemParentMap.get(item.item_id);

                            const zabbixValue = JSON.stringify({
                                alert_group: alertingGroup.label,
                                metric: alert.metric,
                                limit: alert.limit,
                                severity: alert.level,
                                subsystem: item.subsystem,
                                items: [
                                    {
                                        label: item.label,
                                        parent: parentLabel || undefined,
                                        value: formattedValue
                                    }
                                ],
                                timestamp: currentTime
                            });

                            await this.zabbixHandler.sendZabbixAlert({
                                alerting_integration_id: integration.zabbix_integration_id,
                                label: integration.label,
                                zabbix_host: integration.zabbix_host,
                                zabbix_port: integration.zabbix_port,
                                zabbix_server: integration.zabbix_server,
                                zabbix_key: integration.zabbix_key,
                                zabbix_msg: integration.zabbix_msg,
                            }, zabbixValue);

                            this.winstonLogger.info(`[AG ${alertingGroup.label}] Successfully sent alert to Zabbix integration ${integration.label} for item ${item.label}`);
                        }
                    } else {
                        // multiple items
                        const items = triggeringItems.map(item => {
                            const value = overlimitAveragePerId[item.item_id];
                            const formattedValue = value && metricSpecification?.metric
                                ? MetricTools.formatNumber(value, metricSpecification, true)
                                : value?.toString() || 'null';
                            const parentLabel = itemParentMap.get(item.item_id);

                            return {
                                label: item.label,
                                parent: parentLabel || undefined,
                                value: formattedValue
                            };
                        });

                        const zabbixValue = JSON.stringify({
                            alert_group: alertingGroup.label,
                            metric: alert.metric,
                            limit: alert.limit,
                            subsystem: triggeringItems[0].subsystem,
                            items: items,
                            timestamp: currentTime
                        });

                        await this.zabbixHandler.sendZabbixAlert({
                            alerting_integration_id: integration.zabbix_integration_id,
                            label: integration.label,
                            zabbix_host: integration.zabbix_host,
                            zabbix_port: integration.zabbix_port,
                            zabbix_server: integration.zabbix_server,
                            zabbix_key: integration.zabbix_key,
                            zabbix_msg: integration.zabbix_msg,
                        }, zabbixValue
                        );

                        this.winstonLogger.info(`[AG ${alertingGroup.label}] Successfully sent alert to Zabbix integration ${integration.label} for ${triggeringItems.length} items`);
                    }
                } catch (error) {
                    const errorMessage = error?.message || (typeof error === 'string' ? error : JSON.stringify(error));
                    this.winstonLogger.error(`[AG ${alertingGroup.label}] Error sending to Zabbix integration ${integration.label}: ${errorMessage}`);
                    continue;
                }
            }
        } catch (e) {
            this.winstonLogger.error(`[AG ${alertingGroup.label}] Zabbix integrations sending failed: ${e}`);
        }
    }

    private async serviceNow(
        alert: Alerting,
        alertingGroup: AlertingGroup,
        triggeringItems: ObjectItem[],
        overlimitAveragePerId: IValuePerId,
        metricSpecification: IMetric,
    ) {
        // these 3 parameters mandatory to send POST request
        if (!this.settings.SERVICENOW_INSTANCE || !this.settings.SERVICENOW_USER || !this.settings.SERVICENOW_PASS) {
            return;
        }

        const currentTime = new Date().toLocaleString();

        const serviceNowInstance = this.settings.SERVICENOW_INSTANCE;
        const serviceNowUser = this.settings.SERVICENOW_USER;
        const serviceNowPass = this.settings.SERVICENOW_PASS;
        const serviceNowType = this.settings.SERVICENOW_TYPE ?? undefined;
        const serviceNowClass = this.settings.SERVICENOW_CLASS ?? undefined;
        const serviceNowCustomUrl = this.settings.SERVICENOW_CUSTOM ?? null;
        const serviceNowMessage = this.settings.SERVICENOW_MESSAGE ?? undefined;

        const severityMapping: Record<string, number> = {
            "critical": 5,
            "major": 4,
            "minor": 3,
            "warning": 2,
            "info": 1,
            "undefined": 0,
        };

        const getSeverityValue = (alertLevel: string | undefined): number => {
            return severityMapping[alertLevel as keyof typeof severityMapping];
        };

        try {

            for (const item of triggeringItems) {

                const itemId = item.item_id;

                const parentPerItem = getParentPerItem(triggeringItems);
                const itemParentMap = new Map(
                    triggeringItems.map(item => [
                        item.item_id,
                        parentPerItem[item.item_id]?.label ?? null
                    ])
                );

                const value = overlimitAveragePerId[itemId] && metricSpecification?.metric
                    ? MetricTools.formatNumber(overlimitAveragePerId[itemId], metricSpecification, true) as string
                    : overlimitAveragePerId[itemId]
                        ? String(overlimitAveragePerId[itemId])
                        : 'null';
                const severity = getSeverityValue(alert.level);
                // const body = {
                //     'records': [
                //         {
                //             'source': 'xormon-ng',
                //             'event_class': serviceNowClass,
                //             'resource': item.label,
                //             'node': alertingGroup.label, // using AG label instead of node (device hostcfg_id label?), otherwise AG label is not sent in other keys, only as a string in description
                //             'metric_name': alert.metric,
                //             'type': serviceNowType,
                //             'severity': severity.toString(),
                //             'description': `${currentTime}: ALERT: ${alertingGroup.label}: ${item.subsystem}: ${item.label}: ${alert.metric} LIMIT: ${alert.limit} VALUE: ${value}`,
                //             'message_key': serviceNowMessage
                //         }
                //     ]
                // };
                const record: any = {
                    source: 'xormon-ng',
                    event_class: serviceNowClass,
                    // resource: item.label,
                    metric_name: alert.metric,
                    type: serviceNowType,
                    severity: severity.toString(),
                    message_key: serviceNowMessage,
                    description: `${currentTime}: ALERT: ${alertingGroup.label}: ${item.subsystem}: ${item.label}: ${alert.metric} LIMIT: ${alert.limit} VALUE: ${value}`,
                };

                // if root subsys use item as node
                if (isRootSubsystem(item.hw_type, item.subsystem)) {
                    record.node = item.label;
                    record.resource = '';
                } else {
                    // else use root parent as node and item as resource
                    const parentLabel = itemParentMap.get(item.item_id) || alertingGroup.label;
                    record.node = parentLabel;
                    record.resource = item.label;
                }

                const body = { records: [record] };

                await this.serviceNowHandler.sendserviceNow(
                    this.settings,
                    body
                ).catch(error => {
                    const errorMessage = error?.message || (typeof error === 'string' ? error : JSON.stringify(error));
                    this.winstonLogger.error(`[AG ${alertingGroup.label}] Error sending ServiceNow: ${errorMessage}`);
                });

            }
        } catch (e) {
            this.winstonLogger.error(`[AG ${alertingGroup.label}] ServiceNow sending failed: ${e}`);
        }
    }

    private async processAlerting(alert: Alerting, alertingGroup: AlertingGroup, checkUntil: Date, loadedItems: AlertingGroupItems, testAlertId: string = undefined) {

        if (alertingGroup.alertType == AlertType.PREDICTIVE) {
            const nowHours = new Date(this.roundToWholeMinutes(checkUntil).toLocaleString("en-US", { timeZone: alertingGroup.created_by.timezone })).getHours();

            if (!testAlertId && alert.runAt !== nowHours) {
                return;
            }
        }


        if (testAlertId) {
            alert.limit = alertingGroup.alertType == AlertType.PREDICTIVE ? 10 : 0;
            alert.repeat = 1;
            alert.level = "test" as any;
        }

        let [triggeringItems, overlimitAveragePerId] = await this.gatherTriggeringItems(alert, alertingGroup, checkUntil, loadedItems);

        const metricSpecification = alert.metric === 'ping_status' ? pingMetric : loadedItems.metricSpecifications.find(metric => metric.metric == alert.metric);
        let convertedTimeseries: IMetricItem = {};

        let cleanAnomalies: AnomalyResponse = { body: [], msg: "", error_code: 0 };

        if (!triggeringItems || triggeringItems.length < 1) {
            return;
        }

        if (alertingGroup.alertType == AlertType.ANOMALY) {
            const newTriggeringItemIds = this.filterOutRecentlyChecked(triggeringItems.map(item => item.item_id), alert, checkUntil, alertingGroup.label);
            if (newTriggeringItemIds.length < 1) {
                return;
            }
            triggeringItems.filter(item => newTriggeringItemIds.includes(item.item_id));
            let processedItems = {};
            const anomalies: AnomalyResponse = await this.analyzerAnomalies(alert, triggeringItems);
            if (!anomalies || anomalies.error_code) {
                return;
            }
            for (const anomalyResponseBody of anomalies?.body) {
                if (!anomalyResponseBody.result) {
                    continue;
                }
                if (anomalyResponseBody?.result?.labels) {
                    const foundAnomaly = Object.keys(anomalyResponseBody.result.labels).reverse().find(timestamp => anomalyResponseBody.result.labels[timestamp] === true);
                    if (foundAnomaly) {
                        overlimitAveragePerId[anomalyResponseBody.item_id] = foundAnomaly;
                        alert.anomalyLastAlert = foundAnomaly;
                        cleanAnomalies.body.push(anomalyResponseBody);
                    }
                    processedItems[anomalyResponseBody.item_id] = Object.keys(anomalyResponseBody.result.labels).at(-1);
                }
            }
            await this.saveProcessedAlert(alert, triggeringItems.map(i => i.item_id), checkUntil, processedItems);
            const itemsIdsWithAnomalies = Object.keys(overlimitAveragePerId);
            triggeringItems = triggeringItems.filter(item => itemsIdsWithAnomalies.includes(item.item_id));
            if (!triggeringItems || triggeringItems.length < 1) {
                return;
            }
        } else if (alertingGroup.alertType == AlertType.PREDICTIVE) {
            let newTriggeringItemIds = [];
            if (!testAlertId) {
                newTriggeringItemIds = this.filterOutRecentlyChecked(triggeringItems.map(item => item.item_id), alert, checkUntil, alertingGroup.label);
                if (newTriggeringItemIds.length < 1) {
                    return;
                }
            }
            triggeringItems.filter(item => newTriggeringItemIds.includes(item.item_id));
            const prediction = await this.analyzerPrediction(alert, triggeringItems);
            for (const body of prediction.body) {
                if (body.triggered) {
                    if (!metricSpecification[body.request.metric + "_alert_predicted"]) {
                        metricSpecification[body.request.metric + "_alert_predicted"] = {
                            ...metricSpecification[body.request.metric],
                            label: "Prediction",
                        };
                    }
                    convertedTimeseries[body.request.item_id] = {
                        [body.request.metric]: body.data,
                        [body.request.metric + "_alert_predicted"]: body.prediction,
                    };
                }
            }
            triggeringItems = triggeringItems.filter(item => convertedTimeseries[item.item_id]);
            if (!triggeringItems || triggeringItems.length < 1) {
                return;
            }
        }

        await this.saveTriggeredAlert(alert, triggeringItems.map(i => i.item_id), checkUntil, overlimitAveragePerId);

        // Save alerting history
        try {
            const history = await this.alertingHistoryRepository.save({
                alerting_group_id: alertingGroup.alerting_group_id,
                metric: alert.metric,
                limit: alert.limit,
                level: alert.level,
                targets: await getTargets(alert)
            });
            await this.alertingHistoryItemsRepository.save(triggeringItems.map(i => {
                return {
                    alerting_history_id: history.alerting_history_id,
                    item_id: i.item_id,
                    overlimit: overlimitAveragePerId[i.item_id] ? overlimitAveragePerId[i.item_id].toString() : "",
                };
            }));
        } catch (e) {
            this.winstonLogger.error(`[AG ${alertingGroup.label}] Failed to save alerting history. Error: ${e}`);
        }

        // SNMP trap
        if (alert.integrations.snmp) {
            try {
                await this.sendSnmpTraps(alert, alertingGroup, triggeringItems, overlimitAveragePerId, metricSpecification);
            } catch (e) {
                this.winstonLogger.error(`[AG ${alertingGroup.label}] Failed to send SNMP traps. Error: ${e}`);
            }
        }

        // serviceNow
        if (alert.integrations.servicenow) {
            await this.serviceNow(alert, alertingGroup, triggeringItems, overlimitAveragePerId, metricSpecification);
        }

        // custom integrations
        if (alert._alerting_integrations.length) {
            await this.customIntegrations(alert, alertingGroup, triggeringItems, overlimitAveragePerId, metricSpecification);
        }

        // zabbix
        if (alert._zabbix_integrations.length) {
            await this.zabbix(alert, alertingGroup, triggeringItems, overlimitAveragePerId, metricSpecification);
        }

        let additionalItemInfo: ItemProperty[] = [];
        if (alert?.property_keys?.length > 0) {
            try {
                additionalItemInfo = await this.itemPropertyRepository.find({ where: { item_id: In(triggeringItems.map(item => item.item_id)), property_name: In(alert.property_keys) } });
            } catch (e) {
                this.winstonLogger.error(`[AG ${alertingGroup.label}] [Metric ${alert.metric}] no additional info found`);
            }
        }
        //debugInfo in mail
        const mails = getEmailAddresses(alert);
        if (mails && mails.length >= 1) {
            try {
                new EmailAlert(this.mailService, this.settings, alert, alertingGroup, cleanAnomalies)
                    .setAdditionalInfo(additionalItemInfo, alert.property_keys)
                    .makeAndSendEmail(checkUntil, triggeringItems, loadedItems.source, overlimitAveragePerId, metricSpecification, convertedTimeseries);
            } catch (e) {
                this.winstonLogger.error(`[AG ${alertingGroup.label}] [A ${alert.metric}] Error: ${e}`);
            }
        }
    }

    private async processAlertingGroup(alertingGroup: AlertingGroup, checkUntil: Date, testAlertId: string = undefined) {
        if (!alertingGroup.alerts) {
            this.winstonLogger.error(`[AG ${alertingGroup.label}] no alerts found, skipped`);

            return;
        }
        try {
            const loadedItems = await this.loadAlertingGroupItems(alertingGroup);
            if (!loadedItems || loadedItems.itemIds.length < 1) {
                this.winstonLogger.error(`[AG ${alertingGroup.label}] no items found, skipped`);

                return;
            }
            const processedAlertPromises = alertingGroup.alerts.map(alert => this.processAlerting(alert, alertingGroup, checkUntil, loadedItems, testAlertId));

            return Promise.all(processedAlertPromises);

        } catch (e) {
            this.winstonLogger.error(`[AG ${alertingGroup.label}] Error: ${e}`);
        }
    }

    async checkAlerts(checkUntil: Date, testAlertId: string = undefined) {
        let alertingGroups;
        if (!testAlertId) {
            if (new Date().getMinutes() % 5 !== 0) {
                alertingGroups = await this.getAlertingGroups(AlertType.PING, OneMinutePingClasses);
                alertingGroups = alertingGroups.filter(ag => ag.alerts.length > 0 && ag.alerts[0].repeat < 5);
            } else {
                alertingGroups = await this.getAlertingGroups();
            }
        } else {
            alertingGroups = await this.getAlertingGroupByAlert(testAlertId);
        }

        const settings = await Settings.get({
            keys: [
                'ALERTING_XORMON_URL',
                'ALERTING_SEND_PER_ITEM',
                'ALERTING_REPEAT_TIME',
                'ALERTING_PEAK_TIME',
                'ALERTING_INCLUDE_GRAPHS',
                'GLOB_SNMP_TRAP_HOST',
                'GLOB_SNMP_COMMUNITY',
                'SERVICENOW_INSTANCE',
                'SERVICENOW_USER',
                'SERVICENOW_PASS',
                'SERVICENOW_TYPE',
                'SERVICENOW_CLASS',
                'SERVICENOW_CUSTOM',
                'SERVICENOW_MESSAGE',
                'SERVICENOW_PROXY',
                'SERVICENOW_PROXY_HOST',
                'SERVICENOW_PROXY_PORT',
                'SERVICENOW_PROXY_USER',
                'SERVICENOW_PROXY_PASS',
                'SERVICENOW_PROXY_SSL',
            ]
        });
        this.setSettings(settings);

        const processedAlertingGroupPromises = alertingGroups.map(alertingGroup => this.processAlertingGroup(alertingGroup, checkUntil, testAlertId));

        return Promise.all(processedAlertingGroupPromises);
    }

    setSettings(settings) {
        this.settings = settings;

        return this;
    }

    async getRawResponse(body) {
        try {
            const url = AlertHandler.getAnalyzerURL();
            const response: RequestResponse = await RequestBuilder.simpleRequest({
                url,
                method: RequestMethod["POST"],
                protocol: url.startsWith('https') ? PROTO.HTTPS : PROTO.HTTP,
                headers: { "content-type": "application/json" },
                body: JSON.stringify(body),
                timeout: 20 * 60 * 60 * 1000
            });
            if (response.statusCode && response.statusCode >= 200 && response.statusCode < 300) {
                this.winstonLogger.info(`Request to ${url} succeeded with status code: ${response.statusCode}`);
            } else {
                this.winstonLogger.warn(`Request to ${url} returned status code: ${response.statusCode}`);
            }

            return response;
        } catch (error) {
            return { body: "", error: error, statusCode: 1 };
        }
    }

    async analyzerPrediction(alert: Alerting, items: ObjectItem[]): Promise<PredictionResponse> {
        let body: PredictionRequestBody[] = [];
        //let body = {};
        for (const currentOI of items) {
            const subsystem = currentOI?.agent?._agent ? currentOI.agent._agent.subsystem : currentOI.subsystem;
            const hw_type = currentOI?.agent?._agent ? currentOI.agent._agent.hw_type : currentOI.hw_type;
            const item_id = currentOI?.agent?._agent ? currentOI.agent._agent.item_id : currentOI.item_id;


            body.push({
                "item_id": item_id,
                "table": `metrics_${hw_type}_${subsystem}_6h`,
                "metric": alert.metric,
                "model": alert.predictiveModel,
                "threshold": alert.limit,
                "days_to_threshold": alert.daysToThreshold,
                "schema": "metrics",
            });
        }

        try {
            const url = AlertHandler.getAnalyzerURL() + "/analyzer/prediction/alert";
            const response: RequestResponse = await RequestBuilder.simpleRequest({
                url,
                method: RequestMethod["POST"],
                protocol: url.startsWith('https') ? PROTO.HTTPS : PROTO.HTTP,
                body: JSON.stringify(body),
                headers: { "content-type": "application/json" },
                timeout: 20 * 60 * 60 * 1000
            });
            if (response.statusCode && response.statusCode >= 200 && response.statusCode < 300) {
                this.winstonLogger.info(`Request to ${url} succeeded with status code: ${response.statusCode}`);
            } else {
                this.winstonLogger.warn(`Request to ${url} returned status code: ${response.statusCode}`);
            }

            const parsedBody: PredictionResponseBody[] = JSON.parse(response.body);
            if (parsedBody.length < 1) {
                return { body: parsedBody, msg: "Not found", error_code: 1 };
            } else {
                return { body: parsedBody, msg: "OK", error_code: 0 };
            }
        } catch (error) {
            return { body: [], msg: error, error_code: 1 };
        }
    }

    async analyzerAnomalies(alert: Alerting, items: ObjectItem[]) {

        let body = [];
        for (const currentOI of items) {
            const hw_type = currentOI?.agent?._agent ? currentOI.agent._agent.hw_type : currentOI.hw_type;
            const subsystem = currentOI?.agent?._agent ? currentOI.agent._agent.subsystem : currentOI.subsystem;
            const item_id = currentOI?.agent?._agent ? currentOI.agent._agent.item_id : currentOI.item_id;
            // PK: no date => send an hour + repeat old time instead of time.now
            let dateStartDefault = new Date();
            dateStartDefault.setHours(dateStartDefault.getHours() - 1 - Math.ceil(alert.repeat / 60));

            const lastTime = alert.alerting_launches.find(launch => launch.item_id == item_id)?.last_processed_at;
            body.push({
                "detection_mode": alert.detectionMode,
                "last_alert": lastTime ? lastTime : dateStartDefault.toISOString(),
                "sensitivity": alert.sensitivity,
                "xormon_alert_id": alert.alerting_id,
                "repeat": alert.repeat,
                "id": item_id,
                "label": currentOI.label,
                "frequency": "5m",
                "schema": "metrics",
                "table": `metrics_${hw_type}_${subsystem}_5m`,
                "metric": alert.metric,
            });
        }

        try {
            const url = AlertHandler.getAnalyzerURL() + "/analyzer/detection";
            const response: RequestResponse = await RequestBuilder.simpleRequest({
                url,
                method: RequestMethod["POST"],
                protocol: url.startsWith('https') ? PROTO.HTTPS : PROTO.HTTP,
                body: JSON.stringify(body),
                headers: { "content-type": "application/json" },
                timeout: 20 * 60 * 60 * 1000
            });
            if (response.statusCode && response.statusCode >= 200 && response.statusCode < 300) {
                this.winstonLogger.info(`Request to ${url} succeeded with status code: ${response.statusCode}`);
            } else {
                this.winstonLogger.warn(`Request to ${url} returned status code: ${response.statusCode}`);
            }
            this.winstonLogger.info(`Full response: ${JSON.stringify(JSON.parse(response.body), null, 2)}`);

            if (JSON.parse(response.body)) {
                let newBody: AnomalyResponseBody[] = [];
                for (const [index, bodyPart] of JSON.parse(response.body).entries()) {
                    newBody.push({ ...bodyPart, item_id: items[index].item_id });
                }
                if (newBody.length < 1) {
                    return { body: newBody, msg: "Not found", error_code: 1 };
                }
                return { body: newBody, msg: "OK", error_code: 0 };
            }
        } catch (error) {
            return { body: [], msg: error, error_code: 1 };
        }
    }

    static getAnalyzerURL() {
        return "http://127.0.0.1:3020";
    }

}


export function isExcludedHour(nowHours: number, excludeStart: number, excludeEnd: number): boolean {
    if (excludeStart == null || excludeEnd == null) {
        return false;
    }
    if (excludeStart <= excludeEnd) {
        return nowHours >= excludeStart && nowHours <= excludeEnd;
    }

    return nowHours >= excludeStart || nowHours < excludeEnd;
}

export interface AlertingAdditionalInfo {
    [item_id: string]: ItemProperty[];
}

async function getTargets(alert: Alert) {
    let result = [];

    for (const mail of alert.mail_groups) {
        result = result.concat(mail.mails);
    }

    if (alert.integrations.servicenow) {
        result.push("Service Now");
    }

    if (alert.integrations.snmp) {
        result.push("SNMP");
    }

    if (alert['_alerting_integrations']?.length) {
        try {
            const integrations = await getDataSource().getRepository(AlertingIntegrationAlert).find({ where: { alerting_id: alert.alerting_id }, relations: { _alerting_integration: true } });
            result = result.concat(integrations.map(integration => integration._alerting_integration.label));

        } catch (e) {
            //I aint taking no chances right now
            console.error(e);
            return result;
        }
    }

    if (alert['_zabbix_integrations']?.length) {
        try {
            const zabbixIntegrations = await getDataSource().getRepository(ZabbixIntegrationAlert).find({ where: { alerting_id: alert.alerting_id }, relations: { _zabbix_integration: true } });
            result = result.concat(zabbixIntegrations.map(integration => integration._zabbix_integration.label));

        } catch (e) {
            console.error(e);
            return result;
        }
    }

    return result;
}
