import { Injectable, OnApplicationShutdown } from "@nestjs/common";
import { PROTO } from "@xormon/common/hostcfgs/hostcfgData.types";
import { RequestBuilder, RequestMethod, RequestResponse } from "@xormon/request/request.builder";
import { App } from "@xormon/service/configuration/App";
import { LoggerFactory } from "@xormon/service/log/WinstonLogger";
import * as winston from 'winston';
@Injectable()
export class CustomIntegrationsHandler implements OnApplicationShutdown {

    constructor() {
        this.winstonLogger = LoggerFactory('customIntegrations');
    }

    private winstonLogger:winston.Logger;

    onApplicationShutdown(signal?: string) {
        this.winstonLogger.close();
    }

    public async sendCustomIntegration(integration: {
        alerting_integration_id: string;
        label: string;
        method: string;
        url: string;
        headers: {};
        body: any;
    }): Promise<void> {
        try {
            const url = integration.url;

            const response: RequestResponse = await RequestBuilder.simpleRequest({
                url,
                method: RequestMethod[integration.method],
                protocol: url.startsWith('https') ? PROTO.HTTPS : PROTO.HTTP,
                body: JSON.stringify(integration.body),
                headers: integration.headers,
                timeout: 5000
            });

            if (response.error) {
                const error = response.error;
                if (error.code === 'ENOTFOUND') {
                    throw new Error(`DNS lookup failed: Cannot resolve hostname ${error.hostname}`);
                } else if (error.code === 'ETIMEDOUT') {
                    throw new Error(`Request timed out for ${url}`);
                } else {
                    throw new Error(`Request failed: ${JSON.stringify(error)}`);
                }
            }

            if (response.statusCode && response.statusCode >= 200 && response.statusCode < 300) {
                this.winstonLogger.info(`Request to ${url} succeeded with status code: ${response.statusCode}`);
            } else {
                this.winstonLogger.error(
                    `Request to ${url} returned status code: ${response.statusCode}` +
                    (response.body ? `, Response: ${JSON.stringify(response.body)}` : '') +
                    (response.error ? `, Error: ${response.error}` : '')
                );
            }

            // Advanced settings -> APP_DEBUG=1
            if (await App.isDebug()) {
                this.winstonLogger.info(`Full response: ${JSON.stringify(response, null, 2)}`);
            }
        } catch (error) {
            const errorMessage = error?.message || (typeof error === 'string' ? error : JSON.stringify(error));
            this.winstonLogger.error(`Request failed: ${errorMessage}`);
            throw new Error(`Integration "${integration.label}" failed: ${errorMessage}`);
        }
    }

}