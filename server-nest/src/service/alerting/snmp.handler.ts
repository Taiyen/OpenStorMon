import { Injectable, OnApplicationShutdown } from "@nestjs/common";
import { SettingsItem } from "@xormon/common/settings.dto";
import { HealthStatus } from "@xormon/entity/healthStatus.entity";
import { LoggerFactory } from "@xormon/service/log/WinstonLogger";
import { App } from "@xormon/service/configuration/App";
import { PartialObjectItem } from "@xormon/tasks-server/healthStatus.task";
import * as snmp from "net-snmp";
import * as winston from 'winston';

@Injectable()
export class SnmpHandler implements OnApplicationShutdown {

    constructor() {
        this.winstonLogger = LoggerFactory('snmp');
    }

    private winstonLogger: winston.Logger;

    onApplicationShutdown(signal?: string) {
        this.winstonLogger.close();
    }

    public async sendSNMPTrap(
        host: string,
        communityString: string,
        oidValues: Record<string, string>
    ): Promise<void> {
        return new Promise((resolve, reject) => {

            const agentAddr = App.getIp();
            const session = snmp.createSession(host, communityString);
            const varbinds = Object.entries(oidValues).map(([oid, value]) => ({
                oid,
                type: snmp.ObjectType.OctetString,
                value,
            }));
            varbinds.forEach((varbind) => {
                this.winstonLogger.debug(`OID: ${varbind.oid}, Type: ${varbind.type}, Value: ${varbind.value}`);
                //     console.log('OID:', varbind.oid, 'Type:', varbind.type, 'Value:', varbind.value);
            });

            session.trap("1.3.6.1.4.1.40540.3.0.1.0.7", varbinds, { agentAddr }, (error: any) => {
                session.close();
                if (error) {
                    this.winstonLogger.error(error);
                    reject(error);
                }
                else {
                    this.winstonLogger.info(`SNMP trap sent to ${host}`);
                }
                resolve();
            });
        });
    }

    async send(settings: SettingsItem, header: string, message: string, item: PartialObjectItem, healthStatus: HealthStatus) {
        const enterpriseOid = '1.3.6.1.4.1.40540';
        const plainMessage = message.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
        const oidValues = {
            [`${enterpriseOid}.1.1`]: header,
            [`${enterpriseOid}.1.2`]: (item as any).subsystem ? (item as any).subsystem : 'device',
            [`${enterpriseOid}.1.3`]: item.label,
            [`${enterpriseOid}.1.4`]: plainMessage,
            [`${enterpriseOid}.1.5`]: "Severity: " + healthStatus.status
        };

        const snmpHosts = settings.GLOB_SNMP_TRAP_HOST.split(',').map(host => host.trim());

        const promiseArray = [];
        for (const host of snmpHosts) {
            promiseArray.push(this.sendSNMPTrap(host, settings.GLOB_SNMP_COMMUNITY ?? '', oidValues).catch(error => {
                this.winstonLogger.error(`[AG ${host}] Error sending SNMP trap: ${error.message}`);
            }));
        }

        for (const p of promiseArray) {
            await p;
        }
    }

}