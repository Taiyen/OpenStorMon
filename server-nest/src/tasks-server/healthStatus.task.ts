import { Injectable, Logger, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { HealthStatus, Status, StatusType } from '@entity/healthStatus.entity';
import { PM } from '@xormon/service/configuration/PM';
import { LoggerFactory } from '@xormon/service/log/WinstonLogger';
import { SanPortAlertMode, SettingsItem } from '@dto/settings.dto';

import * as winston from 'winston';
import { Cache, CacheKeys, createGlobalTaskCache, getGlobalTaskCache } from './task-queue/taskServerCache';
import { Any, In, IsNull, Like, Not, Repository } from 'typeorm';
import { HealthStatusHistory } from '@entity/healthStatusHistory.entity';
import { HostcfgStatus } from '@entity/hostcfgStatus.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { AlertingHwEmail } from '@entity/alertingHwEmail.entity';
import { Settings } from '@xormon/service/configuration/Settings';
import { MailService } from '@xormon/mail/mail.service';
import { HwEventDeviceGroup } from '@entity/deviceGroupHwAlerting.entity';
import { SnmpHandler } from '../service/alerting/snmp.handler';
import { ServiceNowHandler } from '../service/alerting/serviceNow.handler';
import { ZabbixHandler } from '../service/alerting/zabbix.handler';
import { findStatusSubsystemsPerHwtype, rootSubsystems } from '@xormon/service/metrics/Definitions';
import { Cron, CronExpression } from '@nestjs/schedule';
import { HostCfg } from '@entity/hostcfg.entity';
import { HwEventDeviceGroupIntegration } from '@entity/deviceGroupHwAlertingIntegration.entity';
import { RequestBuilder, RequestMethod } from '@xormon/request/request.builder';
import { PROTO } from '@common/hostcfgs/hostcfgData.types';
import { HealthStatusMirrorRel } from '@entity/healthStatusMirrorRel.entity';
import { AlertingIntegration } from '@entity/alertingIntegrations.entity';
import { URL } from '@xormon/service/menu/menu/URL';
import { HwTypeKey } from "../common/constants/hwTypeKey.constants";
import { MetricsWrapper } from "../service/metrics/MetricsWrapper";
import { SnapshotEntity } from "../entity/snapshot.entity";
import { HostcfgRelation } from "../entity/hostcfgRelation.entity";
import { TagWrapper } from "../service/tag/TagWrapper";
import { HwEventDeviceGroupZabbixIntegration } from "../entity/deviceGroupHwAlertingZabbixIntegration.entity";
import { ClassKey } from "../common/constants/class.constants";
import { SAN_PORT_STATUS_REGEX, deriveSanPortAlertStatus, buildSanPortOsrColorMapping } from "../service/menu/menu/San";

export type PartialObjectItem = {
    hw_type_entity: {
        class: string;
        label: string;
    },
    subsystem: string;
    hw_type: string;
    label: string;
    item_id: string;
    disabled?: boolean;
    parentLabel?: string;
};

type SetMap = { [key: string]: Set<string>; };
type BoolMap = { [key: string]: boolean; };

type StateType = { stateBefore: string, stateAfter: string; };
type HsMirrorRelWiStates = (HealthStatusMirrorRel & StateType);
type HsSnapshotWiStates = (SnapshotEntity & StateType);

export interface HsCacheItems {
    idMap: { [key: string]: PartialObjectItem; };
    itemIdMailMap: SetMap;
    lastHealthStatusHistory: HealthStatusHistory[];
    lastAlertedHealthStatusHistory: HealthStatusHistory[];
    settings: SettingsItem;
    snmpIdMap: BoolMap;
    servicenowIdMap: BoolMap;
    customIntegrationsMap: { [key: string]: HwEventDeviceGroupIntegration; };
    itemIdCustomIntegrationsIdArrayMap: SetMap;
    mirrorMailsMap: SetMap;
    mirrorIdCustomIntegrationsIdArrayMap: SetMap;
    dontSendOkMailsSet: Set<string>;
    snapshotIdCustomIntegrationsIdArrayMap: SetMap;
    snapshotMailsMap: SetMap;
    zabbixIntegrationsMap: { [key: string]: HwEventDeviceGroupZabbixIntegration; };
    itemIdZabbixIntegrationsIdArrayMap: SetMap;
    tagsMap: { [item_id: string]: string[]; };
    descriptionMap: { [item_id: string]: string; };
    sendTagsMailSet: Set<string>;
    portMode: SanPortAlertMode;
    osrColorMapping: { [label: string]: string; };
}

const checkIntegrations = (group: HwEventDeviceGroup) => {
    return group._alerting_integrations && group._alerting_integrations.length;
};

const checkZabbixIntegrations = (group: HwEventDeviceGroup) => {
    return group._zabbix_integrations && group._zabbix_integrations.length;
};

const addIntegrationsToMaps = (
    key: string,
    group: HwEventDeviceGroup,
    itemIdCustomIntegrationsIdArrayMap: SetMap,
    mirrorIdCustomIntegrationsIdArrayMap: SetMap,
    snapshotIdCustomIntegrationsIdArrayMap: SetMap,
    itemIdZabbixIntegrationsIdArrayMap: SetMap
) => {
    if (checkIntegrations(group)) {
        for (const integration of group._alerting_integrations) {
            if (!(key in itemIdCustomIntegrationsIdArrayMap)) {
                itemIdCustomIntegrationsIdArrayMap[key] = new Set<string>();
                mirrorIdCustomIntegrationsIdArrayMap[key] = new Set<string>();
                snapshotIdCustomIntegrationsIdArrayMap[key] = new Set<string>();
            }
            itemIdCustomIntegrationsIdArrayMap[key].add(integration.alerting_integration_id);
            if (group.include_mirrors) {
                mirrorIdCustomIntegrationsIdArrayMap[key].add(integration.alerting_integration_id);
            }
            if (group.include_snapshots) {
                snapshotIdCustomIntegrationsIdArrayMap[key].add(integration.alerting_integration_id);
            }
        }
    }
    if (checkZabbixIntegrations(group)) {
        for (const integration of group._zabbix_integrations) {
            if (!(key in itemIdZabbixIntegrationsIdArrayMap)) {
                itemIdZabbixIntegrationsIdArrayMap[key] = new Set<string>();
            }
            itemIdZabbixIntegrationsIdArrayMap[key].add(integration.zabbix_integration_id);
        }
    }
};

class MailInfo {
    header?: string;
    message?: string;
    messageWithTags?: string;
    mails: string[] = [];
    mailsWithTags?: string[];
    healthStatus?: HealthStatus;
    mirror?: HealthStatusMirrorRel;
    snapshot?: SnapshotEntity;
    item?: PartialObjectItem;
}
@Injectable()
export class HealthStatusTask implements OnApplicationShutdown, OnModuleInit {

    private winstonLogger: winston.Logger;
    private cache: Cache<string, any>;
    private statusSubsystems: { [hwType: string]: string[]; };
    private hwAlertSubsystems = new Set<string>();
    private agentHwTypes = new Set<string>([HwTypeKey.LINUX, HwTypeKey.WINDOWS, HwTypeKey.SOLARIS, HwTypeKey.AS400]);
    private reloadThrottleTimer: NodeJS.Timeout | null = null;
    private reloadPending = false;
    private static readonly RELOAD_THROTTLE_MS = 5 * 60 * 1000;

    constructor(
        @InjectRepository(HealthStatusHistory) private healthStatusHistoryRepository: Repository<HealthStatusHistory>,
        @InjectRepository(ObjectItem) private objectItemRepository: Repository<ObjectItem>,
        @InjectRepository(HwEventDeviceGroup) private deviceGroupRepository: Repository<HwEventDeviceGroup>,
        @InjectRepository(HostCfg) private hostCfgRepository: Repository<HostCfg>,
        @InjectRepository(HostcfgRelation) private hostCfgRelationRepository: Repository<HostcfgRelation>,
        private readonly snmpHandler: SnmpHandler,
        private readonly serviceNowHandler: ServiceNowHandler,
        private readonly mailService: MailService
    ) {
        this.winstonLogger = LoggerFactory('hw_events');
        this.loadStatusHwTypes();
    }

    onApplicationShutdown(signal?: string) {
        if (this.reloadThrottleTimer) {
            clearTimeout(this.reloadThrottleTimer);
            this.reloadThrottleTimer = null;
        }
        this.winstonLogger.close();
    }

    onModuleInit() {
        this.cache = new Cache<string, any>();
        this.loadCacheItems().then(value => {
            this.cache.set(CacheKeys.HEALTH_STATUS, value);
        });
    }

    sendReload() {
        if (this.reloadThrottleTimer) {
            this.reloadPending = true;
            return;
        }
        this.emitReload();
        this.reloadThrottleTimer = setTimeout(() => {
            this.reloadThrottleTimer = null;
            if (this.reloadPending) {
                this.reloadPending = false;
                this.sendReload();
            }
        }, HealthStatusTask.RELOAD_THROTTLE_MS);
    }

    private emitReload() {
        try {
            PM.sendMessage('backend', {
                action: "refresh-health-status"
            });
        } catch (e) {
            this.winstonLogger.warn("Emit ws event failed");
        }
    }

    async snapshotMails(payload: HsSnapshotWiStates[]) {
        const { idMap, settings, snmpIdMap, servicenowIdMap, customIntegrationsMap, snapshotIdCustomIntegrationsIdArrayMap, snapshotMailsMap: mailIdMap } = this.getItemsFromCache();

        let mailQueue: MailInfo[] = [];
        for (const item of payload) {
            if (item.stateAfter && item.stateBefore && item.stateAfter !== item.stateBefore && (item.stateAfter === "ok" || item.stateBefore === "ok")) {
                let mail: MailInfo = {
                    snapshot: item,
                    mails: [],
                };
                mail.item = idMap[item.source_hostcfg_id] ? idMap[item.source_hostcfg_id] : null;
                if (mailIdMap[item.source_hostcfg_id]) {
                    mailIdMap[item.source_hostcfg_id].forEach(m => mail.mails.push(m));
                }
                if (mail.mails.length) {
                    [mail.header, mail.message] = this.getSnapshotMail(mail.item, item, settings);
                }
                mailQueue.push(mail);
            }
        }
        if (mailQueue.length) {
            if (!this.mailService.isTransportSetUp()) {
                await this.mailService.refreshTransport();
            }
            for (const mail of mailQueue) {
                if (mail.mails && mail.mails.length) {
                    const mailSet = new Set(mail.mails);
                    mail.mails = [...mailSet];
                    this.mailService.send(mail.mails, mail.header, mail.message);
                }
                if (mail.snapshot && !mail.item.disabled) {
                    if (snmpIdMap[mail.snapshot.source_hostcfg_id]) {

                    }
                    if (servicenowIdMap[mail.snapshot.source_hostcfg_id]) {

                    }
                    if (snapshotIdCustomIntegrationsIdArrayMap[mail.snapshot.source_hostcfg_id]) {
                        const integrationMap = {};
                        if (snapshotIdCustomIntegrationsIdArrayMap[mail.snapshot.source_hostcfg_id]) {
                            for (const integrationId of snapshotIdCustomIntegrationsIdArrayMap[mail.snapshot.source_hostcfg_id]) {
                                const integration = customIntegrationsMap[integrationId];
                                if (integration) {
                                    integrationMap[integrationId] = integration;
                                }
                            }
                        }
                        for (const integrationId in integrationMap) {
                            IntegrationSender.sendCustomIntegrationSnapshot(integrationMap[integrationId], mail.snapshot, mail.item);
                        }
                    }
                }
            }
        }
    }

    async mirrorMails(payload: HsMirrorRelWiStates[]) {
        const { idMap, settings, snmpIdMap, servicenowIdMap, customIntegrationsMap, mirrorMailsMap: mailIdMap, mirrorIdCustomIntegrationsIdArrayMap: itemIdCustomIntegrationsIdArrayMap } = this.getItemsFromCache();

        let mailQueue: MailInfo[] = [];
        for (const item of payload) {
            if (item.stateAfter && item.stateBefore && item.stateAfter !== item.stateBefore && (item.stateAfter === "ok" || item.stateBefore === "ok")) {
                let mail: MailInfo = {
                    mirror: item,
                    mails: [],
                };
                mail.item = idMap[item.source_hostcfg_id] ? idMap[item.source_hostcfg_id] : idMap[item.target_hostcfg_id] ? idMap[item.target_hostcfg_id] : null;
                if (mailIdMap[item.source_hostcfg_id]) {
                    mailIdMap[item.source_hostcfg_id].forEach(m => mail.mails.push(m));

                } if (mailIdMap[item.target_hostcfg_id]) {
                    mailIdMap[item.target_hostcfg_id].forEach(m => mail.mails.push(m));
                }
                if (mail.mails.length) {
                    [mail.header, mail.message] = this.getMirrorMail(mail.item, item, settings);
                }
                mailQueue.push(mail);
            }
        }
        if (mailQueue.length) {
            if (!this.mailService.isTransportSetUp()) {
                await this.mailService.refreshTransport();
            }
            for (const mail of mailQueue) {
                if (mail.mails && mail.mails.length) {
                    const mailSet = new Set(mail.mails);
                    mail.mails = [...mailSet];
                    this.mailService.send(mail.mails, mail.header, mail.message);
                }
                if (mail.mirror && !mail.item.disabled) {
                    if (snmpIdMap[mail.mirror.source_hostcfg_id] || snmpIdMap[mail.mirror.target_hostcfg_id]) {

                    }
                    if (servicenowIdMap[mail.mirror.source_hostcfg_id] || servicenowIdMap[mail.mirror.target_hostcfg_id]) {

                    }
                    if (itemIdCustomIntegrationsIdArrayMap[mail.mirror.source_hostcfg_id] || itemIdCustomIntegrationsIdArrayMap[mail.mirror.target_hostcfg_id]) {
                        const integrationMap = {};
                        if (itemIdCustomIntegrationsIdArrayMap[mail.mirror.source_hostcfg_id]) {
                            for (const integrationId of itemIdCustomIntegrationsIdArrayMap[mail.mirror.source_hostcfg_id]) {
                                const integration = customIntegrationsMap[integrationId];
                                if (integration) {
                                    integrationMap[integrationId] = integration;
                                }
                            }
                        }
                        if (itemIdCustomIntegrationsIdArrayMap[mail.mirror.target_hostcfg_id]) {
                            for (const integrationId of itemIdCustomIntegrationsIdArrayMap[mail.mirror.target_hostcfg_id]) {
                                const integration = customIntegrationsMap[integrationId];
                                if (integration) {
                                    integrationMap[integrationId] = integration;
                                }
                            }
                        }
                        for (const integrationId in integrationMap) {
                            IntegrationSender.sendCustomIntegrationMirror(integrationMap[integrationId], mail.mirror, mail.item);
                        }
                    }
                }
            }
        }
    }


    getItemsFromCache(): HsCacheItems {
        return this.cache.get(CacheKeys.HEALTH_STATUS);
    }

    async healthStatusInsert(payload: HealthStatus[]) {
        let cacheItem = this.cache.get(CacheKeys.HEALTH_STATUS);

        const { idMap, itemIdMailMap: mailIdMap, lastHealthStatusHistory: lastHsHistory, lastAlertedHealthStatusHistory: lastAlertedHsHistory, settings, snmpIdMap, servicenowIdMap, customIntegrationsMap, itemIdCustomIntegrationsIdArrayMap, dontSendOkMailsSet, zabbixIntegrationsMap, itemIdZabbixIntegrationsIdArrayMap, tagsMap, descriptionMap, sendTagsMailSet, portMode, osrColorMapping } = this.getItemsFromCache();
        const interval = settings["GLOB_EVENT_INTERVAL"] ? parseInt(settings["GLOB_EVENT_INTERVAL"]) || 60 : 60;

        const newHsHistory: Partial<HealthStatusHistory>[] = [];
        const hsHistoryToEnd: Partial<HealthStatusHistory>[] = [];
        const itemSendOkSet = new Set<string>();
        /*let mailQueue: MailInfo[] = [];
        for (const entity of payload) {
            let mail: MailInfo = {
                healthStatus: entity,
                mails: mailIdMap[entity.item_id] ? [...mailIdMap[entity.item_id]] : [],
                item: idMap[entity.item_id] ? idMap[entity.item_id] : null,
            }
            const lastHistory = lastHsHistory.find((history) => history.item_id === entity.item_id && history.type === entity.type);
            if (!mail.item) {
                continue;
            }
            if (entity.data === "No current data") {
                entity.status = Status.UNKNOWN;
            }
            if (lastHistory) {

            } else {

            }


        }*/

        //const start = performance.now();
        let mailQueue: MailInfo[] = [];
        for (const entity of payload) {
            let mail: MailInfo = {
                healthStatus: entity,
                mails: [],
            };

            if (mailIdMap[entity.item_id]) {
                if (sendTagsMailSet.size) {
                    mail.mails = [...mailIdMap[entity.item_id]].filter(m => !sendTagsMailSet.has(m));
                    mail.mailsWithTags = [...mailIdMap[entity.item_id]].filter(m => sendTagsMailSet.has(m));
                } else {
                    mailIdMap[entity.item_id].forEach(m => mail.mails.push(m));
                }
            }

            const lastHistory = lastHsHistory.find((history) => history.item_id === entity.item_id && history.type === entity.type && history.endedAt === null);

            const item = idMap[entity.item_id] ? idMap[entity.item_id] : null;
            mail.item = item;

            if (item) {
                if (item.disabled) {
                    // Disabled items (ignore_health_status) are skipped entirely:
                    // no Health Status History is created and nothing is sent.
                    continue;
                }
                if (item.subsystem === "sanport" && item.hw_type_entity.class === ClassKey.SAN && (portMode === SanPortAlertMode.OFFLINE || portMode === SanPortAlertMode.ANY_CHANGE)) {
                    if (SAN_PORT_STATUS_REGEX.test(entity?.data ?? "")) {
                        const derived = deriveSanPortAlertStatus(entity.data, portMode, osrColorMapping);
                        if (derived) {
                            entity.status = derived;
                        }
                        this.winstonLogger.info(`[HW Events]: Port status for item ${entity.item_id} with data: ${entity.data} determined as ${entity.status}`);
                    } else {
                        this.winstonLogger.warn(`[HW Events]: Port status regex did not match for item ${entity.item_id} with data: ${entity.data}`);
                    }
                } else if (item.subsystem === "sanport") {
                    continue;
                }

                if (entity.status === Status.UNKNOWN) {
                    // UNKNOWN never produces mail. Create a history record.
                    if (lastHistory && lastHistory.status !== Status.UNKNOWN) {
                        lastHistory.endedAt = new Date();
                        hsHistoryToEnd.push(lastHistory);
                        this.winstonLogger.log(
                            "info",
                            "[HW Events]: Ending old Health Status History (transitioning to UNKNOWN): [" + lastHistory.item_id + "] " + (item ? item.label : undefined)
                        );
                        newHsHistory.push({
                            item_id: entity.item_id,
                            status: Status.UNKNOWN,
                            reason: entity.data,
                            type: entity.type
                        });
                        this.winstonLogger.log(
                            "info",
                            "[HW Events]: Saving new UNKNOWN Health Status History: [" + entity.item_id + "] [" + entity.type + "] " + (item ? item.label : undefined)
                        );
                    } else if (!lastHistory) {
                        newHsHistory.push({
                            item_id: entity.item_id,
                            status: Status.UNKNOWN,
                            reason: entity.data,
                            type: entity.type
                        });
                        this.winstonLogger.log(
                            "info",
                            "[HW Events]: Saving new UNKNOWN Health Status History: [" + entity.item_id + "] [" + entity.type + "] " + (item ? item.label : undefined)
                        );
                    }
                    // else: lastHistory is already UNKNOWN — leave it alone
                } else if (lastHistory && lastHistory.status === Status.UNKNOWN) {
                    // coming from UNKNOWN. Decide mail by comparing against lastAlerted
                    const lastAlerted = lastAlertedHsHistory.find(h =>
                        h.item_id === entity.item_id && h.type === entity.type
                    );

                    lastHistory.endedAt = new Date();
                    hsHistoryToEnd.push(lastHistory);
                    this.winstonLogger.log(
                        "info",
                        "[HW Events]: Ending old UNKNOWN Health Status History: [" + lastHistory.item_id + "] " + (item ? item.label : undefined)
                    );

                    const wasAlerted = lastAlerted && (lastAlerted.type === "health" || lastAlerted.alerted);

                    if (wasAlerted && lastAlerted.status !== entity.status) {
                        [mail.header, mail.message, mail.messageWithTags] = this.getMail(item, entity, settings, tagsMap, descriptionMap, entity.status === Status.OK);
                        if (entity.status === Status.OK) {
                            itemSendOkSet.add(entity.item_id);
                        }
                    } else if (!wasAlerted && entity.type === "health" && entity.status !== Status.OK) {
                        // No prior alerted state
                        [mail.header, mail.message, mail.messageWithTags] = this.getMail(item, entity, settings, tagsMap, descriptionMap);
                    }
                    // else: same status as last alerted

                    if ([Status.WARNING, Status.ERROR].includes(entity.status)) {
                        // Carry forward alerted=true when the same status returns through UNKNOWN —
                        const carryAlerted = lastAlerted && lastAlerted.status === entity.status && lastAlerted.alerted
                            ? true
                            : undefined;
                        newHsHistory.push({
                            item_id: entity.item_id,
                            status: entity.status,
                            reason: entity.data,
                            type: entity.type,
                            alerted: carryAlerted
                        });
                        this.winstonLogger.log(
                            "info",
                            "[HW Events]: Saving new Health Status History: [" + entity.item_id + "] [" + entity.type + "] " + (item ? item.label : undefined)
                        );
                    }
                } else if (lastHistory) {
                    if (lastHistory.status === entity.status) {
                        if (lastHistory.type !== "health" && !lastHistory.alerted && new Date().getTime() - lastHistory.createdAt.getTime() >= interval * 60 * 1000) {
                            [mail.header, mail.message, mail.messageWithTags] = this.getMail(item, entity, settings, tagsMap, descriptionMap);
                            lastHistory.alerted = true;
                            newHsHistory.push(lastHistory);
                        } else {
                            continue;
                        }
                    } else {
                        // the status has changed, close the history
                        lastHistory.endedAt = new Date();
                        hsHistoryToEnd.push(lastHistory);
                        this.winstonLogger.log(
                            "info",
                            "[HW Events]: Ending old Health Status History: [" + lastHistory.item_id + "] " + (item ? item.label : undefined)
                        );
                        if (lastHistory.type === "health" || lastHistory.alerted) {
                            [mail.header, mail.message, mail.messageWithTags] = this.getMail(item, entity, settings, tagsMap, descriptionMap, entity.status === Status.OK);
                        }
                        if (entity.status === Status.OK) {
                            itemSendOkSet.add(entity.item_id);
                        }

                        if ([Status.WARNING, Status.ERROR].includes(entity.status)) {
                            newHsHistory.push({
                                item_id: entity.item_id,
                                status: entity.status,
                                reason: entity.data,
                                type: entity.type
                            });

                            this.winstonLogger.log(
                                "info",
                                "[HW Events]: Saving new Health Status History: [" + entity.item_id + "] [" + entity.type + "] " + (item ? item.label : undefined)
                            );
                        }
                    }
                } else {
                    if (entity.type === "health" && entity.status !== Status.OK) {
                        [mail.header, mail.message, mail.messageWithTags] = this.getMail(item, entity, settings, tagsMap, descriptionMap);
                    }
                    if ([Status.WARNING, Status.ERROR].includes(entity.status)) {
                        newHsHistory.push({
                            item_id: entity.item_id,
                            status: entity.status,
                            reason: entity.data,
                            type: entity.type
                        });

                        this.winstonLogger.log(
                            "info",
                            "[HW Events]: Saving new Health Status History: [" + entity.item_id + "] [" + entity.type + "] " + (item ? item.label : undefined)
                        );
                    }
                }
                // when status is warn or err
            }

            if (mail.header && mail.message) {
                mailQueue.push(mail);
                this.winstonLogger.log(
                    "info",
                    "[HW Events]: Health Status changed for: [" + entity.item_id + "] [" + entity.type + "] " + (item ? item.label : undefined) + ", changed to " + entity.status
                );
            }
        }
        if (newHsHistory.length || hsHistoryToEnd.length) {
            this.sendReload();
            // Everything the task writes is a real, alerted transition — make it
            // visible in the UI (flips any previously-silent baseline record too).
            for (const h of newHsHistory) {
                h.silent = false;
            }
            const endedIdMap: BoolMap = {};
            for (const item of hsHistoryToEnd) {
                if (item.endedAt) {
                    endedIdMap[item.health_status_history_id] = true;
                }
            }
            const itemsToSave = cacheItem.lastHealthStatusHistory.filter((val) => !endedIdMap[val.health_status_history_id]).concat(...newHsHistory);
            const activeUnknownKeys = new Set(
                itemsToSave
                    .filter(h => h.status === Status.UNKNOWN)
                    .map(h => `${h.item_id}:${h.type}`)
            );
            const lastAlertedToSave: HealthStatusHistory[] = (cacheItem.lastAlertedHealthStatusHistory || [])
                .filter(h => activeUnknownKeys.has(`${h.item_id}:${h.type}`));
            for (const newHist of newHsHistory) {
                if (newHist.status === Status.UNKNOWN) {
                    const predecessor = hsHistoryToEnd.find(h =>
                        h.item_id === newHist.item_id
                        && h.type === newHist.type
                        && h.status !== Status.UNKNOWN
                    );
                    if (predecessor) {
                        lastAlertedToSave.push(predecessor as HealthStatusHistory);
                    }
                }
            }

            this.cache.update(CacheKeys.HEALTH_STATUS, {
                ...cacheItem,
                lastHealthStatusHistory: itemsToSave,
                lastAlertedHealthStatusHistory: lastAlertedToSave
            });
        }
        let itemIdTriggerMap: Record<string, string[]> = {};
        if (mailQueue.length) {
            itemIdTriggerMap = await this.sendHs(mailQueue, itemSendOkSet, dontSendOkMailsSet, settings, snmpIdMap, servicenowIdMap, customIntegrationsMap, itemIdCustomIntegrationsIdArrayMap, zabbixIntegrationsMap, itemIdZabbixIntegrationsIdArrayMap, tagsMap, descriptionMap);
        }
        await this.healthStatusHistoryRepository.save(
            hsHistoryToEnd.map(h => this.addHsHistoryTriggers(h as HealthStatusHistory, itemIdTriggerMap, "end"))
                .concat(...newHsHistory
                    .map(h => this.addHsHistoryTriggers(h as HealthStatusHistory, itemIdTriggerMap, "start"))
                )
        );

        //this.winstonLogger.log(
        //    "info",
        //    "[HW Events]: healthStatus check took: " + (performance.now() - start) + " ms"
        //);

    }

    getMirrorMail(item: PartialObjectItem, entity: HsMirrorRelWiStates, settings: SettingsItem) {
        let link = URL.createHsLink(item.hw_type_entity.class, item.hw_type, item.label, item.item_id, settings);
        const header = `OpenStorMon HW Mirror Alert [${entity.severity}] ${entity.system_name}[${entity.source_vol_name}] -> ${entity.remote_system_name}[${entity.target_vol_name}]`;
        const message = `
                        <b>OpenStorMon Alert</b><br>
                        Health status mirror event for system ${entity.system_name} to remote system ${entity.remote_system_name}<br>
                        Source volume ${entity.source_vol_name} to target volume ${entity.target_vol_name}<br>
                        Status changed from ${entity.stateBefore} to ${entity.stateAfter}<br>
                        ${link ? "Check it out in the OpenStorMon UI: <a href='" + link + "'>" + link + "</a>" : ""}
                        `;
        return [header, message];
    }

    getSnapshotMail(storage: PartialObjectItem, entity: HsSnapshotWiStates, settings: SettingsItem) {
        let link = URL.createHsLink(storage.hw_type_entity.class, storage.hw_type, storage.label, storage.item_id, settings);
        const header = `OpenStorMon HW Snapshot Alert [${entity.severity}] "${entity.name}" [${storage.label}]`;
        const message = `
                        <b>OpenStorMon Alert</b><br>
                        Health status snapshot event ${entity.name} for storage ${storage.label}<br>
                        Status changed from ${entity.stateBefore} to ${entity.stateAfter}<br>
                        ${link ? "Check it out in the OpenStorMon UI: <a href='" + link + "'>" + link + "</a>" : ""}
                        `;
        return [header, message];
    }

    getMail(item: PartialObjectItem, entity: HealthStatus, settings: SettingsItem, tagsMap: { [item_id: string]: string[]; }, descriptionMap: { [item_id: string]: string; }, backTo: boolean = false) {
        if (item.disabled) return [null, null];

        let link = URL.createHsLink(item.hw_type_entity.class, item.hw_type, item.label, item.item_id, settings);
        const header = `OpenStorMon HW Alert [${entity.status}] "${item.label}" [${entity.type === "health" ? "Health status event" : entity.type === "data" ? "Performance data event" : "Connection test event"}]${item.parentLabel ? " (Parent device: " + item.parentLabel + ")" : ""}`;
        const message = `
                        <b>**OpenStorMon Alert**</b><br>
                        ${entity.type === "health" ? "Health status event" : entity.type === "data" ? "Performance data event" : "Connection test event"} for device: ${item.label}<br>
                        ${descriptionMap[item.item_id] ? "Description: " + descriptionMap[item.item_id] + "<br>" : ""}
                        Class: ${item.hw_type_entity.class.slice(0, 1).toUpperCase() + item.hw_type_entity.class.slice(1)}<br>
                        Device Type: ${item.hw_type_entity.label}<br>
                        <br>
                        Status changed ${backTo ? "back" : ""} to ${entity.status}<br>
                        <br>
                        ${item.parentLabel ? "Parent device: " + item.parentLabel + "<br>" : ""}
                        Reason: ${entity.data ? entity.data.replaceAll("\n", "<br>") : ''}<br>
                        ${link && entity.type === "health" ? "<br>Check it out in the OpenStorMon UI: <a href='" + link + "'>" + link + "</a>" : ""}
                        `;
        const messageWithTags = `
                        <b>**OpenStorMon Alert**</b><br>
                        ${entity.type === "health" ? "Health status event" : entity.type === "data" ? "Performance data event" : "Connection test event"} for device: ${item.label}<br>
                        ${descriptionMap[item.item_id] ? "Description: " + descriptionMap[item.item_id] + "<br>" : ""}
                        ${tagsMap[item.item_id] ? "Tags: " + Array.from(tagsMap[item.item_id]).join(", ") + "<br>" : ""}
                        Class: ${item.hw_type_entity.class.slice(0, 1).toUpperCase() + item.hw_type_entity.class.slice(1)}<br>
                        Device Type: ${item.hw_type_entity.label}<br>
                        <br>
                        Status changed ${backTo ? "back" : ""} to ${entity.status}<br>
                        <br>
                        ${item.parentLabel ? "Parent device: " + item.parentLabel + "<br>" : ""}
                        Reason: ${entity.data ? entity.data.replaceAll("\n", "<br>") : ''}<br>
                        ${link && entity.type === "health" ? "<br>Check it out in the OpenStorMon UI: <a href='" + link + "'>" + link + "</a>" : ""}
                        `;

        return [header, message, messageWithTags];
    }

    addHsHistoryTriggers(history: HealthStatusHistory, idTriggerMap: Record<string, string[]>, type: "start" | "end") {
        if (type === "start") {
            history.startTriggers = idTriggerMap[history.item_id];
        } else {
            history.endTriggers = idTriggerMap[history.item_id];
        }
        return history;
    }

    @Cron(CronExpression.EVERY_MINUTE)
    async reloadHsTaskCache() {
        this.cache.set(CacheKeys.HEALTH_STATUS, await this.loadCacheItems());
    }

    private loadStatusHwTypes() {
        this.statusSubsystems = findStatusSubsystemsPerHwtype();
        for (const hw_type in this.statusSubsystems) {
            for (const subsys of this.statusSubsystems[hw_type]) {
                this.hwAlertSubsystems.add(subsys);
            }
        }
    }

    async loadCacheItems(): Promise<HsCacheItems> {

        if (!this.statusSubsystems) {
            this.loadStatusHwTypes();
        }

        let settings = await Settings.get({
            keys: ['ALERTING_XORMON_URL', 'ALERTING_SAN_PORT_ALERT_MODE', 'SERVICENOW_INSTANCE', 'SERVICENOW_USER', 'SERVICENOW_PASS', 'SERVICENOW_TYPE', 'SERVICENOW_CLASS', 'SERVICENOW_CUSTOM', 'SERVICENOW_MESSAGE', 'GLOB_SNMP_TRAP_HOST', 'GLOB_SNMP_COMMUNITY', "GLOB_EVENT_INTERVAL"]
        });

        const isPortMode = settings["ALERTING_SAN_PORT_ALERT_MODE"] && settings["ALERTING_SAN_PORT_ALERT_MODE"] != SanPortAlertMode.DEFAULT;
        const portMode = settings["ALERTING_SAN_PORT_ALERT_MODE"] as SanPortAlertMode || SanPortAlertMode.DEFAULT;

        const osrColorMapping: { [label: string]: string; } = (isPortMode && portMode === SanPortAlertMode.ANY_CHANGE)
            ? await buildSanPortOsrColorMapping()
            : {};

        let [rootObjectItems, lastTs]: [ObjectItem[], number] = this.cache.get(CacheKeys.HS_OBJECT_ITEMS) || [null, 0];
        const subsysSet = new Set<string>([...this.hwAlertSubsystems.values(), "server"]);
        //if no items or 9 minutes andd 59 seconds passed, reload
        if (!rootObjectItems || (Date.now() - lastTs > (9 * 60 * 1000 + 59 * 1000))) {

            let timeStart = performance.now();

            rootObjectItems = await this.objectItemRepository.find({
                where: [
                    {
                        subsystem: Any([...subsysSet]),
                        parents: {
                            parent: IsNull()
                        },
                    }, {
                        subsystem: "device",
                        parents: {
                            _parent: {
                                subsystem: "fabric"
                            }
                        }
                    },
                    {
                        subsystem: Any([...subsysSet]),
                        parents: {
                            _parent: {
                                subsystem: "group"
                            }
                        }
                    },
                    isPortMode ? {
                        subsystem: "sanport",
                        hw_type_entity: {
                            class: ClassKey.SAN
                        }
                    } : null
                ],
                relations: {
                    hw_type_entity: true,
                }
            });

            const serverSpNested = await this.objectItemRepository.find({
                where: {
                    subsystem: Any([...subsysSet]),
                    hw_type_entity: {
                        class: ClassKey.SERVERSP
                    },
                    parents: {
                        parent: Not(IsNull())
                    }
                },
                relations: {
                    hw_type_entity: true,
                }
            });
            const loadedIds = new Set(rootObjectItems.map(oi => oi.item_id));
            rootObjectItems.push(...serverSpNested.filter(oi => !loadedIds.has(oi.item_id)));

            const idsForRelations = rootObjectItems.filter(oi => !this.agentHwTypes.has(oi.hw_type)).map(oi => oi.item_id);

            const hostcfgRelations = await this.hostCfgRelationRepository.find({
                where: {
                    item_id: Any(idsForRelations)
                }
            });
            const itemIdToHostcfgRelMap: { [key: string]: HostcfgRelation[]; } = {};
            for (const rel of hostcfgRelations) {
                if (!itemIdToHostcfgRelMap[rel.item_id]) {
                    itemIdToHostcfgRelMap[rel.item_id] = [];
                }
                itemIdToHostcfgRelMap[rel.item_id].push(rel);
            }

            for (const item of rootObjectItems) {
                item.hostcfg_relations = itemIdToHostcfgRelMap[item.item_id] || [];
            }

            console.log(`[HealthStatusTask] Loaded root object items in ${(performance.now() - timeStart).toFixed(2)} ms`);

            this.cache.set(CacheKeys.HS_OBJECT_ITEMS, [rootObjectItems, Date.now()]);
        }

        const tagsMap = await TagWrapper.getTagsWithCategoryForItemIds(rootObjectItems.map(oi => oi.item_id));
        const hostcfgs = await this.hostCfgRepository.find({ relations: { hw_type_entity: { _class: true } } });

        let idMap: { [key: string]: PartialObjectItem; } = {};
        let hwTypeMap: { [key: string]: string[]; } = {};
        let classMap: { [key: string]: string[]; } = {};
        let snmpIdMap: BoolMap = {};
        let servicenowIdMap: BoolMap = {};
        const itemIdMailMap: SetMap = {};
        const customIntegrationsMap: { [key: string]: HwEventDeviceGroupIntegration; } = {};
        const zabbixIntegrationsMap: { [key: string]: HwEventDeviceGroupZabbixIntegration; } = {};
        const itemIdCustomIntegrationsIdArrayMap: SetMap = {};
        const itemIdZabbixIntegrationsIdArrayMap: SetMap = {};
        const mirrorMailsMap: SetMap = {};
        const mirrorIdCustomIntegrationsIdArrayMap: SetMap = {};
        const snapshotIdCustomIntegrationsIdArrayMap: SetMap = {};
        const snapshotMailsMap: SetMap = {};
        const dontSendOkMailsSet = new Set<string>();
        const descriptionMap: { [item_id: string]: string; } = {};
        const sendTagsMailSet: Set<string> = new Set<string>();

        const addIntegrations = (group: HwEventDeviceGroup) => {
            if (checkIntegrations(group)) {
                for (const integration of group._alerting_integrations) {
                    if (!(integration.alerting_integration_id in customIntegrationsMap)) {
                        customIntegrationsMap[integration.alerting_integration_id] = integration;
                    }
                }
            }
            if (checkZabbixIntegrations(group)) {
                for (const integration of group._zabbix_integrations) {
                    if (!(integration.zabbix_integration_id in zabbixIntegrationsMap)) {
                        zabbixIntegrationsMap[integration.zabbix_integration_id] = integration;
                    }
                }
            }
        };

        for (const item of hostcfgs) {
            idMap[item.hostcfg_id] = {
                item_id: item.hostcfg_id,
                label: item.label,
                hw_type_entity: item.hw_type_entity,
                hw_type: item.hw_type,
                disabled: item.ignore_health_status,
                subsystem: "noneed"
            };
            descriptionMap[item.hostcfg_id] = item?.data?.description || "";
            if (item.hw_type in hwTypeMap) {
                hwTypeMap[item.hw_type].push(item.hostcfg_id);
            } else {
                hwTypeMap[item.hw_type] = [item.hostcfg_id];
            }
            if (item.hw_type_entity._class._class in classMap) {
                classMap[item.hw_type_entity._class._class].push(item.hostcfg_id);
            } else {
                classMap[item.hw_type_entity._class._class] = [item.hostcfg_id];
            }
            itemIdMailMap[item.hostcfg_id] = new Set<string>();
            mirrorMailsMap[item.hostcfg_id] = new Set<string>();
            snapshotMailsMap[item.hostcfg_id] = new Set<string>();
        }

        for (const item of rootObjectItems) {
            idMap[item.item_id] = {
                item_id: item.item_id,
                label: item.label,
                hw_type_entity: item.hw_type_entity,
                hw_type: item.hw_type,
                disabled: item.hostcfg_relations?.length && idMap[item.hostcfg_relations[0].hostcfg_id] ? idMap[item.hostcfg_relations[0].hostcfg_id].disabled : false,
                subsystem: item.subsystem,
                parentLabel: (item.subsystem === "sanport" || (item.hw_type_entity.class === ClassKey.SERVERSP && item.item_id !== item.hostcfg_relations?.[0]?.hostcfg_id)) && item.hostcfg_relations?.length && idMap[item.hostcfg_relations[0].hostcfg_id] ? idMap[item.hostcfg_relations[0].hostcfg_id].label : undefined
            };
            if (item.hw_type in hwTypeMap) {
                hwTypeMap[item.hw_type].push(item.item_id);
            } else {
                hwTypeMap[item.hw_type] = [item.item_id];
            }
            if (item.hw_type_entity.class in classMap) {
                classMap[item.hw_type_entity.class].push(item.item_id);
            } else {
                classMap[item.hw_type_entity.class] = [item.item_id];
            }
            itemIdMailMap[item.item_id] = new Set<string>();
            mirrorMailsMap[item.item_id] = new Set<string>();
            snapshotMailsMap[item.item_id] = new Set<string>();
        }

        let lastHealthStatusHistory = await this.healthStatusHistoryRepository.findBy({
            endedAt: IsNull()
        });;

        let lastAlertedHealthStatusHistory: HealthStatusHistory[] = [];
        const activeUnknowns = lastHealthStatusHistory.filter(h => h.status === Status.UNKNOWN);
        if (activeUnknowns.length) {
            const candidates = await this.healthStatusHistoryRepository
                .createQueryBuilder('h')
                .distinctOn(['h.item_id', 'h.type'])
                .where('h.item_id IN (:...itemIds)', { itemIds: [...new Set(activeUnknowns.map(au => au.item_id))] })
                .andWhere('h.status != :unknown', { unknown: Status.UNKNOWN })
                .andWhere('h.endedAt IS NOT NULL')
                .orderBy('h.item_id', 'ASC')
                .addOrderBy('h.type', 'ASC')
                .addOrderBy('h.endedAt', 'DESC')
                .getMany();

            //kdyby náhodou
            const GAP = 60 * 1000;
            for (const candidate of candidates) {
                const activeUnknown = activeUnknowns.find(au =>
                    au.item_id === candidate.item_id && au.type === candidate.type
                );
                if (activeUnknown
                    && candidate.endedAt
                    && Math.abs(candidate.endedAt.getTime() - activeUnknown.createdAt.getTime()) <= GAP) {
                    lastAlertedHealthStatusHistory.push(candidate);
                }
            }
        }

        const canUseServicenow = !(!settings.SERVICENOW_INSTANCE || !settings.SERVICENOW_USER || !settings.SERVICENOW_PASS);
        const canUseSnmpTrap = !(!settings.GLOB_SNMP_TRAP_HOST || !settings.GLOB_SNMP_COMMUNITY);

        const hwAlertDeviceGroups = await this.deviceGroupRepository.find({
            where: {
                enabled: true
            },
            relations: {
                mail_groups: true,
                _item_group: {
                    items: true
                },
                _alerting_integrations: {
                    _alerting_integration: true,
                    _device_group: {
                        _user: true
                    }
                },
                _zabbix_integrations: {
                    _zabbix_integration: true,
                    _device_group: {
                        _user: true
                    }
                }
            }
        });
        for (const group of hwAlertDeviceGroups) {
            addIntegrations(group);
            if (group.class === "all") {
                let groupExcludeItems: Set<string> = null;
                if (group._item_group?.items?.length) {
                    groupExcludeItems = new Set<string>(group._item_group.items.filter(({ exclude }) => exclude).map(({ item_id }) => item_id));
                }
                for (const key in itemIdMailMap) {
                    if (group._item_group?.exclude_regex) {
                        if (idMap[key] && idMap[key].label.match(group._item_group.exclude_regex[0])) {
                            continue;
                        }
                    }
                    if (groupExcludeItems?.has(key)) {
                        continue;
                    }
                    if (group.integrations) {
                        servicenowIdMap[key] = group.integrations.servicenow && canUseServicenow ? true : false;
                        snmpIdMap[key] = group.integrations.snmp && canUseSnmpTrap ? true : false;
                    }
                    addIntegrationsToMaps(key, group, itemIdCustomIntegrationsIdArrayMap, mirrorIdCustomIntegrationsIdArrayMap, snapshotIdCustomIntegrationsIdArrayMap, itemIdZabbixIntegrationsIdArrayMap);

                    for (const mailGroup of group.mail_groups) {
                        for (const mail of mailGroup.mails) {
                            itemIdMailMap[key].add(mail);
                            if (group.include_mirrors) {
                                mirrorMailsMap[key].add(mail);
                            }
                            if (!mailGroup.send_ok) {
                                dontSendOkMailsSet.add(mail);
                            }
                            if (mailGroup.include_tags) {
                                mailGroup.mails.forEach(m => sendTagsMailSet.add(m));
                            }
                        }
                    }
                }
            } else if (group.hw_type === "all") {
                if (classMap[group.class]) {
                    this.addMailsToItems(group, group.class, classMap, itemIdMailMap, snmpIdMap, servicenowIdMap, canUseSnmpTrap, canUseServicenow, itemIdCustomIntegrationsIdArrayMap, mirrorIdCustomIntegrationsIdArrayMap, snapshotIdCustomIntegrationsIdArrayMap, mirrorMailsMap, snapshotMailsMap, itemIdZabbixIntegrationsIdArrayMap, idMap);
                };
            } else if (!group._item_group.regex && !group._item_group.items) {
                if (group.hw_type) {
                    if (hwTypeMap[group.hw_type]) this.addMailsToItems(group, group.hw_type, hwTypeMap, itemIdMailMap, snmpIdMap, servicenowIdMap, canUseSnmpTrap, canUseServicenow, itemIdCustomIntegrationsIdArrayMap, mirrorIdCustomIntegrationsIdArrayMap, snapshotIdCustomIntegrationsIdArrayMap, mirrorMailsMap, snapshotMailsMap, itemIdZabbixIntegrationsIdArrayMap, idMap);
                } else {
                    if (classMap[group.class]) this.addMailsToItems(group, group.class, classMap, itemIdMailMap, snmpIdMap, servicenowIdMap, canUseSnmpTrap, canUseServicenow, itemIdCustomIntegrationsIdArrayMap, mirrorIdCustomIntegrationsIdArrayMap, snapshotIdCustomIntegrationsIdArrayMap, mirrorMailsMap, snapshotMailsMap, itemIdZabbixIntegrationsIdArrayMap, idMap);
                }
            } else if (group._item_group.regex) {
                let groupExcludeItems: Set<string> = null;
                if (group._item_group?.items?.length) {
                    groupExcludeItems = new Set<string>(group._item_group.items.filter(({ exclude }) => exclude).map(({ item_id }) => item_id));
                }
                for (const key in itemIdMailMap) {
                    if (idMap[key].hw_type === group.hw_type) {
                        let labelToCheck = idMap[key].label;
                        if (group._item_group?.exclude_regex) {
                            if (labelToCheck.match(group._item_group.exclude_regex[0])) {
                                continue;
                            }
                        }
                        if (groupExcludeItems?.has(key)) {
                            continue;
                        }
                        if (labelToCheck.match(group._item_group.regex[0])) {
                            if (group.integrations) {
                                servicenowIdMap[key] = group.integrations.servicenow && canUseServicenow ? true : false;
                                snmpIdMap[key] = group.integrations.snmp && canUseSnmpTrap ? true : false;
                            }
                            addIntegrationsToMaps(key, group, itemIdCustomIntegrationsIdArrayMap, mirrorIdCustomIntegrationsIdArrayMap, snapshotIdCustomIntegrationsIdArrayMap, itemIdZabbixIntegrationsIdArrayMap);
                            for (const mailGroup of group.mail_groups) {
                                for (const mail of mailGroup.mails) {
                                    itemIdMailMap[key].add(mail);
                                    if (group.include_mirrors) {
                                        mirrorMailsMap[key].add(mail);
                                    }
                                    if (group.include_snapshots) {
                                        snapshotMailsMap[key].add(mail);
                                    }
                                }
                            }
                        }
                    }
                }
            } else if (group._item_group.items && group._item_group.items.length) {

                for (const { item_id } of group._item_group.items.filter(({ exclude }) => !exclude)) {
                    let labelToCheck = idMap[item_id].label;
                    if (group._item_group?.exclude_regex) {
                        if (labelToCheck.match(group._item_group.exclude_regex[0])) {
                            continue;
                        }
                    }
                    if (group.integrations) {
                        servicenowIdMap[item_id] = group.integrations.servicenow && canUseServicenow ? true : false;
                        snmpIdMap[item_id] = group.integrations.snmp && canUseSnmpTrap ? true : false;
                    }
                    addIntegrationsToMaps(item_id, group, itemIdCustomIntegrationsIdArrayMap, mirrorIdCustomIntegrationsIdArrayMap, snapshotIdCustomIntegrationsIdArrayMap, itemIdZabbixIntegrationsIdArrayMap);
                    for (const mailGroup of group.mail_groups) {
                        for (const mail of mailGroup.mails) {
                            itemIdMailMap[item_id].add(mail);
                            if (group.include_mirrors) {
                                mirrorMailsMap[item_id].add(mail);
                            }
                            if (group.include_snapshots) {
                                snapshotMailsMap[item_id].add(mail);
                            }
                        }
                    }
                }
            }
        }


        if (settings['ALERTING_XORMON_URL'] && settings['ALERTING_XORMON_URL'][settings['ALERTING_XORMON_URL'].length - 1] !== '/') {
            settings['ALERTING_XORMON_URL'] = settings['ALERTING_XORMON_URL'] + '/';
        }

        return {
            idMap,
            itemIdMailMap,
            lastHealthStatusHistory,
            lastAlertedHealthStatusHistory,
            settings,
            snmpIdMap,
            servicenowIdMap,
            customIntegrationsMap,
            itemIdCustomIntegrationsIdArrayMap,
            mirrorMailsMap,
            mirrorIdCustomIntegrationsIdArrayMap,
            dontSendOkMailsSet,
            snapshotIdCustomIntegrationsIdArrayMap,
            snapshotMailsMap,
            zabbixIntegrationsMap,
            itemIdZabbixIntegrationsIdArrayMap,
            tagsMap,
            descriptionMap,
            sendTagsMailSet,
            portMode,
            osrColorMapping
        };

    }

    async sendHs(mailQueue: MailInfo[], itemSendOkSet: Set<string>, dontSendOkMailsSet: Set<string>, settings: SettingsItem, snmpIdMap: BoolMap, servicenowIdMap: BoolMap, customIntegrationsMap: { [key: string]: HwEventDeviceGroupIntegration; }, itemIdCustomIntegrationsIdArrayMap: SetMap, zabbixIntegrationsMap: { [key: string]: HwEventDeviceGroupZabbixIntegration; }, itemIdZabbixIntegrationsIdArrayMap: SetMap, tagsMap: { [item_id: string]: string[]; }, descriptionMap: { [item_id: string]: string; }) {
        const itemIdTriggerMap: Record<string, string[]> = {};
        for (const mail of mailQueue) {
            itemIdTriggerMap[mail.healthStatus.item_id] = [];
            const mailsString = mail.mails.join(", ");
            if (mail.mails && mail.mails.length) {
                this.winstonLogger.log(
                    "info",
                    "[HW Events]: Sending mail with header: " + mail.header + ", for mail adresses: " + mailsString
                );
                if (mail.healthStatus.status === "ok") {
                    mail.mails = mail.mails.filter(m => !dontSendOkMailsSet?.has(m));
                }
                this.mailService.send(mail.mails, mail.header, mail.message);
                itemIdTriggerMap[mail.healthStatus.item_id] = mail.mails;
            }
            if (mail.mailsWithTags && mail.mailsWithTags.length) {
                const mailsWithTagsString = mail.mailsWithTags.join(", ");
                this.winstonLogger.log(
                    "info",
                    "[HW Events]: Sending mail with tags with header: " + mail.header + ", for mail adresses: " + mailsWithTagsString
                );
                if (mail.healthStatus.status === "ok") {
                    mail.mailsWithTags = mail.mailsWithTags.filter(m => !dontSendOkMailsSet?.has(m));
                }
                this.mailService.send(mail.mailsWithTags, mail.header, mail.messageWithTags);
                itemIdTriggerMap[mail.healthStatus.item_id] = itemIdTriggerMap[mail.healthStatus.item_id].concat(mail.mailsWithTags);
            }
            if (mail.healthStatus && !mail.item.disabled) {
                if (snmpIdMap[mail.healthStatus.item_id]) {
                    itemIdTriggerMap[mail.healthStatus.item_id].unshift("SNMP");
                    this.snmpHandler.send(settings, mail.header, mail.message, mail.item, mail.healthStatus);
                }
                if (servicenowIdMap[mail.healthStatus.item_id]) {
                    if (settings.SERVICENOW_SEND_OK === "false" && itemSendOkSet.has(mail.healthStatus.item_id)) {
                        this.winstonLogger.log(
                            "info",
                            "[HW Events]: Not sending OK servicenow for: [" + mail.healthStatus.item_id + "] [" + mail.healthStatus.type + "] "
                        );
                        continue;
                    }
                    itemIdTriggerMap[mail.healthStatus.item_id].unshift("ServiceNow");
                    this.serviceNowHandler.send(settings, mail.header, mail.message, mail.item, mail.healthStatus);
                }
                if (itemIdCustomIntegrationsIdArrayMap[mail.item.item_id]) {
                    for (const integrationId of itemIdCustomIntegrationsIdArrayMap[mail.healthStatus.item_id]) {
                        const integration = customIntegrationsMap[integrationId];
                        if (!integration?._alerting_integration.send_ok_integrations && itemSendOkSet.has(mail.healthStatus.item_id)) {
                            this.winstonLogger.log(
                                "info",
                                "[HW Events]: Not sending OK integration for: [" + mail.healthStatus.item_id + "] [" + mail.healthStatus.type + "] "
                            );
                            continue;
                        }
                        if (integration) {
                            itemIdTriggerMap[mail.healthStatus.item_id].unshift(integration?._alerting_integration?.label);
                            IntegrationSender.sendCustomIntegration(integration, mail.healthStatus, mail.item, tagsMap[mail.item.item_id], descriptionMap[mail.item.item_id]);
                        }
                    }
                }
                if (itemIdZabbixIntegrationsIdArrayMap[mail.item.item_id]) {
                    for (const integrationId of itemIdZabbixIntegrationsIdArrayMap[mail.healthStatus.item_id]) {
                        const integration = zabbixIntegrationsMap[integrationId];
                        if (integration) {
                            itemIdTriggerMap[mail.healthStatus.item_id].unshift(integration?._zabbix_integration?.label);
                            IntegrationSender.sendZabbixIntegration(integration, mail.healthStatus, mail.item);
                        }
                    }
                }
            }
        }

        return itemIdTriggerMap;
    }

    addMailsToItems(group: HwEventDeviceGroup, mapKey: string, map: { [key: string]: string[]; }, mailMap: SetMap, snmpMap: BoolMap, snMap: BoolMap, snmp: boolean, servicenow: boolean, customIntegrationsIdArrayMap: SetMap, mirrorIdCustomIntegrationsIdArrayMap: SetMap, snapshotIdCustomIntegrationsIdArrayMap: SetMap, mirrorMailMap: SetMap, snapshotMailMap: SetMap, itemIdZabbixIntegrationsIdArrayMap: SetMap, idMap: { [key: string]: PartialObjectItem; }) {

        let groupExcludeItems: Set<string> = null;
        if (group._item_group?.items?.length) {
            groupExcludeItems = new Set<string>(group._item_group.items.filter(({ exclude }) => exclude).map(({ item_id }) => item_id));
        }

        for (const key of map[mapKey]) {
            if (group._item_group?.exclude_regex) {
                if (idMap[key] && idMap[key].label.match(group._item_group.exclude_regex[0])) {
                    continue;
                }
            }
            if (groupExcludeItems?.has(key)) {
                continue;
            }
            if (group.integrations) {
                snMap[key] = group.integrations.servicenow && servicenow ? true : false;
                snmpMap[key] = group.integrations.snmp && snmp ? true : false;
            }
            addIntegrationsToMaps(key, group, customIntegrationsIdArrayMap, mirrorIdCustomIntegrationsIdArrayMap, snapshotIdCustomIntegrationsIdArrayMap, itemIdZabbixIntegrationsIdArrayMap);
            for (const mailGroup of group.mail_groups) {
                for (const mail of mailGroup.mails) {
                    mailMap[key].add(mail);
                    if (group.include_mirrors) {
                        mirrorMailMap[key].add(mail);
                    }
                    if (group.include_snapshots) {
                        snapshotMailMap[key].add(mail);
                    }
                }
            }
        }
    }

    async checkOsAgentPerfStatus() {
        const { idMap, itemIdMailMap: mailIdMap, settings, snmpIdMap, servicenowIdMap, customIntegrationsMap, itemIdCustomIntegrationsIdArrayMap, dontSendOkMailsSet, zabbixIntegrationsMap, itemIdZabbixIntegrationsIdArrayMap, tagsMap, descriptionMap } = this.getItemsFromCache();

        const agentItems = Object.values(idMap).filter(item => [HwTypeKey.LINUX, HwTypeKey.WINDOWS, HwTypeKey.SOLARIS, HwTypeKey.AS400].includes(item.hw_type as HwTypeKey) && item.subsystem !== "domain");

        const agentItemMap: { [item_id: string]: PartialObjectItem; } = {};
        for (const item of agentItems) {
            agentItemMap[item.item_id] = item as PartialObjectItem;
        }

        const ids = agentItems.map(({ item_id }) => item_id);
        const runningHsHistory = await this.healthStatusHistoryRepository.findBy({
            endedAt: IsNull(),
            type: StatusType.DATA,
            item_id: In(ids)
        });
        const runningHsIdMap: { [item_id: string]: Partial<HealthStatusHistory>; } = {};
        for (const hs of runningHsHistory) {
            runningHsIdMap[hs.item_id] = hs;
        }

        const lastTimestamps = await (new MetricsWrapper([], ids)).getLastTimestamps();

        const threeHoursAgo = new Date(new Date().getTime() - 3 * 60 * 60 * 1000);

        const mailQueue: MailInfo[] = [];
        const itemSendOkSet = new Set<string>();
        for (const item of agentItems) {
            const lastTimestamp = lastTimestamps[item.item_id] ? new Date(lastTimestamps[item.item_id]) : null;
            if ((!lastTimestamp || lastTimestamp < threeHoursAgo) && !runningHsIdMap[item.item_id]) {
                runningHsIdMap[item.item_id] = {
                    item_id: item.item_id,
                    status: Status.ERROR,
                    reason: "No performance data received from OS Agent in the last 3 hours",
                    type: StatusType.DATA,
                    createdAt: new Date(),
                    alerted: false,
                };
                const [header, message, messageWithTags] = this.getMail(item as PartialObjectItem, { ...runningHsIdMap[item.item_id] as HealthStatus, data: runningHsIdMap[item.item_id].reason }, settings, tagsMap, descriptionMap);
                let mail: MailInfo = {
                    healthStatus: { ...runningHsIdMap[item.item_id] as HealthStatus, data: runningHsIdMap[item.item_id].reason },
                    mails: [],
                    item: item as PartialObjectItem,
                    header: header,
                    message: message,
                    messageWithTags: messageWithTags
                };
                if (mailIdMap[item.item_id]) {
                    mailIdMap[item.item_id].forEach(m => mail.mails.push(m));
                }
                mailQueue.push(mail);
            } else if (lastTimestamp && lastTimestamp >= threeHoursAgo) {
                if (runningHsIdMap[item.item_id]) {
                    runningHsIdMap[item.item_id].endedAt = new Date();
                    const [header, message, messageWithTags] = this.getMail(item as PartialObjectItem, { ...runningHsIdMap[item.item_id] as HealthStatus, status: Status.OK, data: "Performance data recieved." }, settings, tagsMap, descriptionMap);
                    let mail: MailInfo = {
                        healthStatus: { ...runningHsIdMap[item.item_id] as HealthStatus, status: Status.OK, data: "Performance data OK." },
                        mails: [],
                        item: item as PartialObjectItem,
                        header: header,
                        message: message,
                        messageWithTags: messageWithTags
                    };
                    if (mailIdMap[item.item_id]) {
                        mailIdMap[item.item_id].forEach(m => mail.mails.push(m));
                    }
                    mail.mails = [... new Set(mail.mails)];
                    itemSendOkSet.add(item.item_id);
                    mailQueue.push(mail);
                }
            }
        }
        if (mailQueue.length > 0) {
            let triggerIdMap = await this.sendHs(mailQueue, itemSendOkSet, dontSendOkMailsSet, settings, snmpIdMap, servicenowIdMap, customIntegrationsMap, itemIdCustomIntegrationsIdArrayMap, zabbixIntegrationsMap, itemIdZabbixIntegrationsIdArrayMap, tagsMap, descriptionMap);
            for (const id in triggerIdMap) {
                if (runningHsIdMap[id]) {
                    runningHsIdMap[id] = this.addHsHistoryTriggers(runningHsIdMap[id] as HealthStatusHistory, triggerIdMap, runningHsIdMap[id].endedAt ? "end" : "start");
                }
            }
        }
        await this.healthStatusHistoryRepository.save(Object.values(runningHsIdMap));
    }
}

export class IntegrationSender {

    static recursiveBodyWalk = (body: Record<string, any>, bodyMap: Record<string, any>) => {
        if (Array.isArray(body)) {
            return body.map((item) =>
                item && typeof item === "object" ? this.recursiveBodyWalk(item, bodyMap) : item
            );
        }
        let retBody: Record<string, any> = {};
        for (let [key, value] of Object.entries(body)) {
            if (value && typeof value === "object") {
                retBody[key] = this.recursiveBodyWalk(value, bodyMap);
            }
            else {
                if (value) {
                    for (const key in bodyMap) {
                        if (typeof value === "string") {
                            value = value.replaceAll(key, bodyMap[key]);
                        }
                    }
                }
                retBody[key] = value;
            }
        }
        return retBody;
    };

    static async sendCustomIntegrationMirror(integration: HwEventDeviceGroupIntegration, mirror: HealthStatusMirrorRel, item: PartialObjectItem) {
        const integrationData = integration._alerting_integration;

        const bodyMap = {
            "{STATUS}": mirror.severity,
            "{TIME}": mirror.createdAt ? mirror.createdAt.toISOString() : new Date().toISOString(),
            "{SYSTEM}": mirror.system_name,
            "{REMOTE_SYSTEM}": mirror.remote_system_name,
            "{SOURCE_VOL}": mirror.source_vol_name,
            "{TARGET_VOL}": mirror.target_vol_name,
            "{REASON}": mirror.type_state,
            "{HW_TYPE}": item.hw_type,
            "{CLASS}": item.hw_type_entity.class,
            "STATUS": mirror.severity,
            "TIME": mirror.createdAt ? mirror.createdAt.toISOString() : new Date().toISOString(),
            "SOURCE": mirror.system_name,
            "TARGET": mirror.remote_system_name,
            "SOURCE_VOL": mirror.source_vol_name,
            "TARGET_VOL": mirror.target_vol_name,
            "REASON": mirror.type_state,
            "HW_TYPE": item.hw_type,
            "CLASS": item.hw_type_entity.class,
        };
        await this.sendIntegrations(integrationData, "body3", bodyMap);
    }

    static async sendCustomIntegrationSnapshot(integration: HwEventDeviceGroupIntegration, snapshot: SnapshotEntity, item: PartialObjectItem) {
        const integrationData = integration._alerting_integration;

        //    '{STATUS}', '{TIME}', '{SNAPSHOT_NAME}', '{SYSTEM}', '{START_TIME}', '{PROGRESS}', '{HW_TYPE}', '{CLASS}'
        const bodyMap = {
            "{STATUS}": snapshot.severity,
            "{TIME}": new Date().toISOString(),
            "{SNAPSHOT_NAME}": snapshot.name,
            "{SYSTEM}": item.label,
            "{START_TIME}": snapshot.start_time ? new Date(snapshot.start_time).toISOString() : new Date().toISOString(),
            "{PROGRESS}": snapshot.progress.toString(),
            "{HW_TYPE}": item.hw_type,
            "{CLASS}": item.hw_type_entity.class,
            "STATUS": snapshot.severity,
            "TIME": new Date().toISOString(),
            "SNAPSHOT_NAME": snapshot.name,
            "SYSTEM": item.label,
            "START_TIME": snapshot.start_time ? new Date(snapshot.start_time).toISOString() : new Date().toISOString(),
            "PROGRESS": snapshot.progress.toString(),
            "HW_TYPE": item.hw_type,
            "CLASS": item.hw_type_entity.class,
        };
        await this.sendIntegrations(integrationData, "body4", bodyMap);
    }

    static async sendCustomIntegration(integration: HwEventDeviceGroupIntegration, health_status: HealthStatus, item: PartialObjectItem, tags: string[] = [], description: string = "") {
        const integrationData = integration._alerting_integration;

        function formatDate(date: Date | string): string {
            if (!integration?._device_group?._user?.timezone) {
                return date instanceof Date ? date.toISOString() : new Date(date).toISOString();
            }
            return new Intl.DateTimeFormat('sv-SE', {
                year: 'numeric',
                month: 'numeric',
                day: 'numeric',
                hour: 'numeric',
                minute: 'numeric',
                timeZone: integration._device_group._user.timezone,
            }).format(date instanceof Date ? date : date ? new Date(date) : new Date());
        }

        let bodyMap = {
            "{STATUS}": health_status.status,
            "{TIME}": formatDate(health_status.updatedAt || new Date()),
            "{DEVICE}": item.label,
            "{REASON}": health_status.data,
            "{HW_TYPE}": item.hw_type,
            "{CLASS}": item.hw_type_entity.class,
            "{TAGS}": tags?.join(", "),
            "{DESCRIPTION}": description ? description : "no description",
            "STATUS": health_status.status,
            "TIME": formatDate(health_status.updatedAt || new Date()),
            "DEVICE": item.label,
            "REASON": health_status.data,
            "HW_TYPE": item.hw_type,
            "CLASS": item.hw_type_entity.class,
            "TAGS": tags?.join(", "),
            "DESCRIPTION": description ? description : "no description",
        };

        await this.sendIntegrations(integrationData, "body2", bodyMap);
    }

    static async sendZabbixIntegration(integration: HwEventDeviceGroupZabbixIntegration, health_status: HealthStatus, item: PartialObjectItem) {
        const zabbixIntegration = integration._zabbix_integration;

        if (!zabbixIntegration) {
            console.error('Zabbix integration data not found');
            return;
        }

        if (health_status.status === "ok" && zabbixIntegration.send_ok_integrations === false) {
            console.log(`Skipping Zabbix alert for "${zabbixIntegration.label}" because status is OK and send_ok_integrations is false.`);
            return;
        }

        // Format the value string with health status information
        const value = JSON.stringify({
            status: health_status.status,
            device: item.label,
            reason: health_status.data,
            hw_type: item.hw_type,
            class: item.hw_type_entity.class,
            type: health_status.type,
            time: new Date().toISOString()
        });

        const zabbixConfig = {
            alerting_integration_id: zabbixIntegration.zabbix_integration_id,
            label: zabbixIntegration.label,
            zabbix_host: zabbixIntegration.zabbix_host,
            zabbix_port: zabbixIntegration.zabbix_port,
            zabbix_server: zabbixIntegration.zabbix_server,
            zabbix_key: zabbixIntegration.zabbix_key,
            zabbix_msg: zabbixIntegration.zabbix_msg,
        };

        try {
            const zabbixHandler = new ZabbixHandler();
            await zabbixHandler.sendZabbixAlert(zabbixConfig, value);
        } catch (error) {
            console.error(`Failed to send Zabbix alert for "${zabbixIntegration.label}":`, error);
        }
    }

    static async sendIntegrations(integrationDate: AlertingIntegration, bodyKey: string, bodyMap: Record<string, any>) {

        if (integrationDate[bodyKey]) {
            const body = this.recursiveBodyWalk(integrationDate[bodyKey], bodyMap);
            try {
                await RequestBuilder.simpleRequest({
                    protocol: integrationDate.url.startsWith("https") ? PROTO.HTTPS : PROTO.HTTP,
                    method: integrationDate.method as RequestMethod,
                    url: integrationDate.url,
                    body: JSON.stringify(body),
                    headers: integrationDate.headers,
                });
            } catch (error) {
                console.error(error);
            }
        }
    }


}
