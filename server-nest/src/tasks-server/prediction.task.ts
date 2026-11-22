import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { ObjectItem } from '@entity/objectItem.entity';
import { Prediction } from '@xormon/service/metrics/Prediction';
import { In, Repository } from 'typeorm';

@Injectable()
export class PredictionTask {
    constructor(
        @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
    ) { }

    //@Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
    //@Cron(CronExpression.EVERY_MINUTE)
    async handle() {
        // capacity pools & sites
        try {
            await Prediction.reloadStorageCapacityTable();
        } catch(e) {
            console.error("[PredictionCapacityTableReload] error: " + e);
        }
        // VMWare storage capacity
        try {
            await Prediction.reloadVmwareStorageCapacityTable();
        } catch (e) {
            console.error("[PredictionVmwareStorageReload] error: " + e);
        }

        // Proxmox storage capacity
        try {
            await Prediction.reloadProxmoxStorageCapacityTable();
        } catch (e) {
            console.error("[PredictionProxmoxStorageReload] error: " + e);
        }

        // oVirt storage domain capacity
        try {
            await Prediction.reloadOvirtStorageDomainCapacityTable();
        } catch (e) {
            console.error("[PredictionOvirtStorageDomainReload] error: " + e);
        }

        // Xenserver storage capacity
        try {
            await Prediction.reloadXenserverStorageCapacityTable();
        } catch (e) {
            console.error("[PredictionXenserverStorageReload] error: " + e);
        }

        // Nutanix storage capacity
        try {
            await Prediction.reloadNutanixStorageCapacityTable();
        } catch (e) {
            console.error("[PredictionNutanixStorageReload] error: " + e);
        }

        // Trends: CPU utilization (cluster / node-server / VM-LPAR / CMC totals)
        try {
            await Prediction.reloadCpuTrendsTable();
        } catch (e) {
            console.error("[PredictionCpuTrendsReload] error: " + e);
        }

        // Trends: memory utilization (cluster / node-server / VM-LPAR / CMC totals)
        try {
            await Prediction.reloadMemoryTrendsTable();
        } catch (e) {
            console.error("[PredictionMemoryTrendsReload] error: " + e);
        }

    }
}
