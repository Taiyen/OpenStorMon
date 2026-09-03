import { Injectable, OnApplicationShutdown } from "@nestjs/common";
import { LoggerFactory } from "@xormon/service/log/WinstonLogger";
import * as winston from 'winston';
import { execSync, execFile } from 'child_process';
import { promisify } from 'util';
// import { App } from "@xormon/service/configuration/App";

const execFileAsync = promisify(execFile);

const ZABBIX_SERVER_PATTERN = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}|(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)*[a-zA-Z](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)$/;
const ZABBIX_HOST_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
const ZABBIX_KEY_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._\-\[\],\/]*$/; // keys sometimes like vfs.fs.size[/,free]

@Injectable()
export class ZabbixHandler implements OnApplicationShutdown {

    constructor() {
        this.winstonLogger = LoggerFactory('zabbix');
    }

    private winstonLogger: winston.Logger;

    onApplicationShutdown(signal?: string) {
        this.winstonLogger.close();
    }

    private checkZabbixSenderInstalled(): boolean {
        try {
            execSync('which zabbix_sender');
            return true;
        } catch (error) {
            this.winstonLogger.error('zabbix_sender is not installed');
            return false;
        }
    }

    private validateConfig(zabbixConfig: {
        zabbix_server: string;
        zabbix_port: number;
        zabbix_host: string;
        zabbix_key: string;
        zabbix_msg?: string;
    }): void {
        if (!ZABBIX_SERVER_PATTERN.test(zabbixConfig.zabbix_server)) {
            throw new Error(`Invalid zabbix_server value`);
        }
        const port = Number(zabbixConfig.zabbix_port);
        if (!Number.isInteger(port) || port < 1 || port > 65535) {
            throw new Error(`Invalid zabbix_port value`);
        }
        if (!ZABBIX_HOST_PATTERN.test(zabbixConfig.zabbix_host)) {
            throw new Error(`Invalid zabbix_host value`);
        }
        if (!ZABBIX_KEY_PATTERN.test(zabbixConfig.zabbix_key)) {
            throw new Error(`Invalid zabbix_key value`);
        }
        if (zabbixConfig.zabbix_msg !== undefined && zabbixConfig.zabbix_msg.length > 255) {
            throw new Error(`zabbix_msg exceeds 255 characters`);
        }
    }

    public async sendZabbixAlert(zabbixConfig: {
        alerting_integration_id: string;
        label: string;
        zabbix_host: string;
        zabbix_port: number;
        zabbix_server: string;
        zabbix_key: string;
        zabbix_msg?: string;
    }, value: string): Promise<void> {
        try {
            if (!this.checkZabbixSenderInstalled()) {
                throw new Error(`zabbix_sender is not installed. Please install zabbix-sender package.`);
            }
            this.validateConfig(zabbixConfig);
            let finalValue = value;
            if (zabbixConfig.zabbix_msg) {
                try {
                    const parsed = JSON.parse(value);
                    parsed.msg = zabbixConfig.zabbix_msg;
                    finalValue = JSON.stringify(parsed);
                } catch { /* keep original value */ }
            }

            this.winstonLogger.debug(`zabbix_sender for "${zabbixConfig.label}"`);

            // Use execFile to pass args as array
            const { stdout } = await execFileAsync('zabbix_sender', [
                '-z', zabbixConfig.zabbix_server,
                '-p', String(zabbixConfig.zabbix_port),
                '-s', zabbixConfig.zabbix_host,
                '-k', zabbixConfig.zabbix_key,
                '-o', finalValue,
            ]);
            this.winstonLogger.info(`Zabbix alert sent successfully for "${zabbixConfig.label}": ${stdout.trim()}`);

        } catch (error) {
            const errorMessage = error?.stderr?.toString() || error?.message || (typeof error === 'string' ? error : JSON.stringify(error));
            this.winstonLogger.error(`Zabbix send failed for "${zabbixConfig.label}": ${errorMessage}`);
            throw new Error(`Zabbix integration "${zabbixConfig.label}" failed: ${errorMessage}`);
        }
    }

    public async testZabbixIntegration(zabbixConfig: {
        alerting_integration_id: string;
        label: string;
        zabbix_host: string;
        zabbix_port: number;
        zabbix_server: string;
        zabbix_key: string;
        zabbix_msg?: string;
    }): Promise<void> {
        await this.sendZabbixAlert(zabbixConfig, 'Test alert from OpenStorMon');
    }

}
