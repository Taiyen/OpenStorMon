import { Injectable, OnApplicationShutdown } from "@nestjs/common";
import { PROTO } from "@xormon/common/hostcfgs/hostcfgData.types";
import { SettingsItem } from "@xormon/common/settings.dto";
import { HealthStatus } from "@xormon/entity/healthStatus.entity";
import { RequestBuilder, RequestMethod, RequestResponse } from "@xormon/request/request.builder";
import { LoggerFactory } from "@xormon/service/log/WinstonLogger";
import { PartialObjectItem } from "@xormon/tasks-server/healthStatus.task";
import * as winston from 'winston';

@Injectable()
export class ServiceNowHandler implements OnApplicationShutdown {

    constructor() {
        this.winstonLogger = LoggerFactory('serviceNow');
    }

    private winstonLogger: winston.Logger;

    onApplicationShutdown(signal?: string) {
        this.winstonLogger.close();
    }

    public async sendserviceNow(
        settings: SettingsItem,
        body: Record<string, any>,
    ): Promise<void> {

        const baseUrl = `${PROTO.HTTPS}://${settings.SERVICENOW_INSTANCE}.service-now.com`;
        const url = (settings.SERVICENOW_CUSTOM?.trim())
            ? `${baseUrl}/${settings.SERVICENOW_CUSTOM}`
            : `${baseUrl}/api/global/em/jsonv2`;

        const credentials = {
            user: settings.SERVICENOW_USER,
            password: settings.SERVICENOW_PASS
        };

        //  load proxy config from settings if SERVICENOW_PROXY = true
        const proxyConfig = settings.SERVICENOW_PROXY === 'true' && settings.SERVICENOW_PROXY_HOST
            ? {
                host: settings.SERVICENOW_PROXY_HOST,
                port: parseInt(settings.SERVICENOW_PROXY_PORT as string),
                protocol: (settings.SERVICENOW_PROXY_SSL === 'true' ? "https" : "http") as "http" | "https",
                auth: settings.SERVICENOW_PROXY_USER
                    ? {
                        username: settings.SERVICENOW_PROXY_USER,
                        password: settings.SERVICENOW_PROXY_PASS
                    }
                    : undefined
            }
            : undefined;

        // console.log('[sendserviceNow] SERVICENOW_PROXY:', settings.SERVICENOW_PROXY);
        // console.log('[sendserviceNow] SERVICENOW_PROXY_HOST:', settings.SERVICENOW_PROXY_HOST);
        // console.log('[sendserviceNow] proxyConfig:', JSON.stringify(proxyConfig));
        // console.log('[sendserviceNow] Sending to:', url);

        try {
            this.winstonLogger.debug(`Sending POST request to ${url} with body: ${JSON.stringify(body)}`);

            const response: RequestResponse = await RequestBuilder.simpleRequest({
                url,
                method: RequestMethod.POST,
                protocol: PROTO.HTTPS,
                body: JSON.stringify(body),
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                    'authorization': 'Basic ' + Buffer.from(`${credentials.user}:${credentials.password}`).toString('base64'),
                },
                timeout: 5000,
                proxy: proxyConfig || undefined
            });

            // console.log('[sendserviceNow] response.statusCode:', response.statusCode);
            // console.log('[sendserviceNow] response.error:', response.error);
            // console.log('[sendserviceNow] response.body:', response.body?.substring(0, 500));

            if (response.statusCode && response.statusCode >= 200 && response.statusCode < 300) {
                this.winstonLogger.info(`POST request to ${url} succeeded with status code: ${response.statusCode}`);
            } else {
                this.winstonLogger.error(`POST request to ${url} returned status code: ${response.statusCode}`);
            }
            if (response.error) {
                throw new Error(`Failed request with error: ${response.error}`);
            }
        } catch (error) {
            // console.log('[sendserviceNow] ERROR caught:', error?.message || error);
            // console.log('[sendserviceNow] ERROR type:', error?.constructor?.name);
            throw error;
        }
    }

    public async testServiceNow(
        settings: SettingsItem
    ): Promise<{ success: boolean, message: string }> {
        try {
            const baseUrl = `${PROTO.HTTPS}://${settings.SERVICENOW_INSTANCE}.service-now.com`;
            const customUrl = settings.SERVICENOW_CUSTOM;
            const url = (customUrl?.trim())
                ? `${baseUrl}/${customUrl}`
                : `${baseUrl}/api/global/em/jsonv2`;

            // console.log('[testServiceNow] test to:', url);
            this.winstonLogger.debug(`Testing ServiceNow connection to: ${url}`);

            const testBody = {
                'records': [{
                    'source': 'xormon-ng-test',
                    'event_class': 'test',
                    'resource': 'connection-test',
                    'type': 'test',
                    'severity': '1',
                    'description': 'ServiceNow connection test',
                }]
            };

            const credentials = {
                user: settings.SERVICENOW_USER,
                password: settings.SERVICENOW_PASS
            };

            //  load proxy config from settings if SERVICENOW_PROXY = true
            // console.log('[testServiceNow] SERVICENOW_PROXY:', settings.SERVICENOW_PROXY);
            // console.log('[testServiceNow] SERVICENOW_PROXY_HOST:', settings.SERVICENOW_PROXY_HOST);
            const proxyConfig = settings.SERVICENOW_PROXY === 'true' && settings.SERVICENOW_PROXY_HOST
                ? {
                    host: settings.SERVICENOW_PROXY_HOST,
                    port: parseInt(settings.SERVICENOW_PROXY_PORT as string),
                    protocol: (settings.SERVICENOW_PROXY_SSL === 'true' ? "https" : "http") as "http" | "https",
                    auth: settings.SERVICENOW_PROXY_USER
                        ? {
                            username: settings.SERVICENOW_PROXY_USER,
                            password: settings.SERVICENOW_PROXY_PASS
                        }
                        : undefined
                }
                : undefined;

            // console.log('[testServiceNow] proxyConfig:', JSON.stringify(proxyConfig));

            const response: RequestResponse = await RequestBuilder.simpleRequest({
                url,
                method: RequestMethod.POST,
                protocol: PROTO.HTTPS,
                body: JSON.stringify(testBody),
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                    'authorization': 'Basic ' + Buffer.from(`${credentials.user}:${credentials.password}`).toString('base64'),
                },
                timeout: 5000,
                proxy: proxyConfig || undefined
            });

            // console.log('[testServiceNow] response.statusCode:', response.statusCode);
            // console.log('[testServiceNow] response.error:', response.error);
            // console.log('[testServiceNow] response.body:', response.body?.substring(0, 500));

            if (response.error) {
                if (response.error.code === 'ENOTFOUND') {
                    return {
                        success: false,
                        message: `DNS lookup failed: Cannot resolve hostname ${settings.SERVICENOW_INSTANCE}.service-now.com`
                    };
                }
                return {
                    success: false,
                    message: `Connection failed: ${JSON.stringify(response.error)}`
                };
            }

            if (response.statusCode === 401) {
                return {
                    success: false,
                    message: 'Authentication failed: Invalid credentials'
                };
            }

            if (!response.statusCode || response.statusCode < 200 || response.statusCode >= 300) {
                return {
                    success: false,
                    message: `Unexpected status code: ${response.statusCode || 'undefined'}`
                };
            }

            return {
                success: true,
                message: 'Successfully connected to ServiceNow'
            };

        } catch (error) {
            const errorMessage = error?.message || (typeof error === 'string' ? error : JSON.stringify(error));
            // console.log('[testServiceNow] ERROR:', errorMessage);
            // console.log('[testServiceNow] ERROR type:', error?.constructor?.name);
            return {
                success: false,
                message: `Test connection failed: ${errorMessage}`
            };
        }
    }
    async send(settings: SettingsItem, header: string, message: string, item: PartialObjectItem, healthStatus: HealthStatus) {
        const body = {
            'records': [
                {
                    'source': 'xormon-ng',
                    'event_class': "health_status",
                    'resource': item.label,
                    'node': item.hw_type,
                    'metric_name': "health",
                    'type': settings.SERVICENOW_TYPE,
                    'severity': healthStatus.status,
                    'description': message,
                }
            ]
        };
        await this.sendserviceNow(settings, body).catch(error => {
            this.winstonLogger.error(`[HS ${header}] Error sending ServiceNow: ${error.message}`);
        });
    }

}