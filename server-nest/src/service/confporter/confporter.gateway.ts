import {
    OnGatewayConnection,
    WebSocketServer,
} from '@nestjs/websockets';
import { Namespace, Socket } from 'socket.io';
import { ConfPorter } from './confporter';
import { MetricsTableService } from '../metrics/metricsTable.service';
import { Injectable } from '@nestjs/common';
import { SOCKET_IO_OPTIONS, SocketIoGateway } from '../configuration/StickySession';
import { WS_NS_CONFIMPORT } from '@dto/websocketMessage.dto';
import { WS_LOG } from "@xormon/gateway/WsLog";
import { wsGlobalAdmin } from "@xormon/gateway/WsAuth";

@SocketIoGateway({
    ...SOCKET_IO_OPTIONS,
    namespace: WS_NS_CONFIMPORT,
})
@Injectable()
export class ConfporterGateway implements OnGatewayConnection {

    private readonly DEFAULT_TIMEOUT: number = 30 * 1000; // 30 seconds

    constructor(
        private readonly metricsTableService: MetricsTableService
    ){}

    @WebSocketServer()
    server: Namespace;

    async handleConnection(client: Socket) {

        if (!await wsGlobalAdmin(client)) {
            WS_LOG.warn(`[ConfporterGateway] rejected client ${client.id}, not an admin session`);
            client.emit('message', {
                label: "Authorization",
                success: false,
                text: "Administrator privileges are required to import a configuration"
            });
            client.disconnect();
            return;
        }

        // namespaces share one engine.io query, auth travels per namespace
        const password = client.handshake.auth.password as string | undefined;

        if (!password) {
            WS_LOG.debug(`[ConfporterGateway] client ${client.id} sent no password`);
            client.emit('message', {
                label: "Password",
                success: false,
                text: "No password was sent"
            });
            client.disconnect();
            return;
        }

        WS_LOG.debug(`[ConfporterGateway] client ${client.id} starting configuration import`);
        const confPorter = new ConfPorter();
        try {
            await confPorter.import(password, client, this.metricsTableService);
        } catch (error) {
            WS_LOG.error('[ConfporterGateway] configuration import failed', error);
        }
        client.disconnect();

    }

}
