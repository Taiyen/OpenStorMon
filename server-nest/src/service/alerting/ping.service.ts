import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { AlertingGroup } from '@xormon/entity/alertingGroup.entity';
import { PingStatus } from '@xormon/entity/pingStatus.entity';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { In, Repository } from 'typeorm';
import * as winston from 'winston';
import { LoggerFactory } from '@xormon/service/log/WinstonLogger';
import { AlertType } from '@xormon/common/constants/alerting.constants';
import { OneMinutePingClasses } from '@xormon/common/elements/alert.elements';
import { Status } from '@xormon/entity/healthStatus.entity';
import { filterIpPerSubnet } from '@xormon/service/menu/menu/HealthStatus';
import { CustomGroupWrapper } from '@xormon/service/custom_group/CustomGroupWrapper';
import { ItemGroupWrapper } from '@xormon/service/custom_group/ItemGroupWrapper';
import { Item } from '../configuration/Item';
import { IMetric, Item as ItemInterface } from '@xormon/common/architecture.dto';

interface AlertingGroupItems {
    source: string;
    itemIds: string[];
    items: ItemInterface[];
    metricSpecifications: IMetric[];
}

@Injectable()
export class PingService implements OnApplicationShutdown {
    private pingLogger: winston.Logger;

    constructor(
        @InjectRepository(AlertingGroup) private alertingGroupRepository: Repository<AlertingGroup>,
        @InjectRepository(PingStatus) private pingStatusRepository: Repository<PingStatus>,
        @InjectRepository(ItemProperty) private itemPropertyRepository: Repository<ItemProperty>,
    ) {
        this.pingLogger = LoggerFactory('pingstatus');
    }

    onApplicationShutdown(signal?: string) {
        this.pingLogger.close();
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

    private async getAlertingGroupsLight(alertType: AlertType = AlertType.PERFORMANCE, classes: string[] = undefined): Promise<AlertingGroup[]> {
        return this.alertingGroupRepository.find({
            where: {
                class: classes ? In(classes) : undefined,
                alertType: alertType,
                disabled: false
            },
            relations: {
                alerts: true
            }
        });
    }

    async getIPsForAlertGroup(alertingGroups: AlertingGroup[], itemIds: string[] = []) {
        let ipAddresses: ItemProperty[] = [];
        for (const alertingGroup of alertingGroups) {

            const loadedItems = await this.loadAlertingGroupItems(alertingGroup);
            itemIds = loadedItems.itemIds;

            let currentIpAddresses = await this.itemPropertyRepository.find({
                select: ['item_id', 'property_value'],
                where: {
                    item_id: In(itemIds),
                    property_name: 'ip_address'
                },
            });

            for (const itemProperty of currentIpAddresses) {
                let newIps: string[] = [];
                const ips: string[] = itemProperty.property_value.split(",");
                itemProperty.property_value = "";
                for (const ip of ips) {
                    let canUseIp = filterIpPerSubnet(ip, alertingGroup.excludeSubnets);
                    if (canUseIp) {
                        newIps.push(ip);
                    }
                }
                itemProperty.property_value = newIps.join(",");

                currentIpAddresses = currentIpAddresses.filter(ip => ip.property_value && ip.property_value !== "");
            }
            ipAddresses.push(...currentIpAddresses);
        }

        return ipAddresses;
    }

    async getPingStatus() {
        let alertingGroups: AlertingGroup[] = [];
        if (new Date().getMinutes() % 5 !== 0) {
            // Not interested in the whole alerting group table until necessary
            alertingGroups = await this.getAlertingGroupsLight(AlertType.PING, OneMinutePingClasses);
            alertingGroups = alertingGroups.filter(ag => ag.alerts.length > 0 && ag.alerts[0].repeat < 5);
        } else {
            alertingGroups = await this.getAlertingGroupsLight(AlertType.PING);
        }
        if (alertingGroups.length === 0) {
            return;
        }
        let ipAddresses: ItemProperty[] = await this.getIPsForAlertGroup(alertingGroups);

        const bundleSize = 40;
        const startTime = new Date().toISOString();
        let statusesToSave = [];
        this.pingLogger.info(`${startTime} STARTS Pings`);
        let itemIds = new Map();
        if (ipAddresses.length >= 1) {
            let repetitions = (ipAddresses.length / bundleSize);
            this.pingLogger.info(`${startTime}
            INCOMING stats
            ipAddresses.length ${ipAddresses.length}   bundleSize ${bundleSize}  repetitions ${repetitions}
            `);

            for (let index = 0; index <= repetitions; index++) {
                this.pingLogger.info(`${startTime} START of a bundle ${index}`);

                const bundle = this.getBundle(ipAddresses, index, bundleSize);

                this.pingLogger.info(`${startTime} START of spawn`);
                let pings = [];
                for (const itemToTest of bundle) {
                    if (!itemIds.get(itemToTest.item_id)) {
                        itemIds.set(itemToTest.item_id, 1);
                    } else {
                        continue;
                    }

                    const ips = (itemToTest.property_value.split(','));
                    for (const ip of ips) {
                        if (ip && ip !== "") {
                            const execFile = require('child_process').execFile;
                            try {
                                pings.push(new Promise((resolve, reject) => {
                                    execFile('ping', ['-c', '3', '-W', '1', ip]).on('close', function (exitCode: number) {
                                        resolve({ item_id: itemToTest.item_id, ip: ip, return_code: exitCode });
                                    });
                                }));
                            } catch (e) {
                                this.pingLogger.error(`${startTime} ${e}`);
                            }
                        }
                    }
                }

                this.pingLogger.info(`${startTime} END of spawn`);

                this.pingLogger.info(`${startTime} Start of collection`);

                let bundledStatusesToSave = await Promise.all(pings).then((pingResponses) => {
                    let statuses: PingStatus[] = [];
                    for (const ping of pingResponses) {
                        let status: PingStatus = {
                            item_id: ping.item_id,
                            ip_address: ping.ip,
                            status: Status.OK,
                            updatedAt: new Date()
                        };
                        if (ping.return_code === 0) {
                            status.status = Status.OK;
                        } else {
                            status.status = Status.ERROR;
                        }
                        statuses.push(status);
                    }
                    return statuses;
                });
                this.pingLogger.info(`${startTime} END of collection`);
                try {
                    await this.pingStatusRepository.save(bundledStatusesToSave);
                    this.pingLogger.info(`${startTime} END of a bundle with OK:${bundledStatusesToSave.filter(status => status.status == Status.OK).length} ERROR: ${bundledStatusesToSave.filter(status => status.status == Status.ERROR).length} TOTAL:${bundledStatusesToSave.length}`);
                } catch (e) {
                    this.pingLogger.error(`${startTime} ERROR: ${e}`);
                }
            }
        }
        this.pingLogger.info(`${startTime} END Pings`);
    }

    getBundle(items: any[], index: number, multiplier: number): any[] {
        let start = index * multiplier;
        let end = (index + 1) * multiplier;

        let bundle = items.slice(start, end < items.length ? end : items.length);

        return bundle;
    }
}
