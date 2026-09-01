import {
    OnGatewayConnection,
    SubscribeMessage,
    WebSocketGateway,
    WebSocketServer,
} from '@nestjs/websockets';
import { ITestSection } from '@xormon/common/microserviceResponse.dto';
import { Server } from 'socket.io';
import { App } from '../configuration/App';
import { ConfPorter } from './confporter';
import * as url from 'url';
import { MetricsTableService } from '../metrics/metricsTable.service';
import { Injectable } from '@nestjs/common';

@WebSocketGateway({
    cors: {
        origin: '*',
    },
    path: '/websocket/confimport'
})
@Injectable()
export class ConfporterGateway implements OnGatewayConnection {

    private readonly DEFAULT_TIMEOUT: number = 30 * 1000; // 30 seconds

    constructor(
        private readonly metricsTableService: MetricsTableService
    ){}

    @WebSocketServer()
    server: Server;

    async handleConnection(client: any, ...args: any[]) {

        const request = client.upgradeReq || args[0];
        const parsedUrl = url.parse(request.url || '', true); // Fallback if `request.url` is undefined
        const queryParams = parsedUrl.query;

        const password = queryParams.password as string;

        if (!password) {
            {
                client.send(JSON.stringify({
                    label: "Password",
                    success: false,
                    text: "No password was sent"
                }));
                client.close();
                return;
            }
        }

        const confPorter = new ConfPorter();
        try {
            await confPorter.import(password, client, this.metricsTableService);
        } catch (error) {
            console.error(error);
        }
        client.close();

    }

}
