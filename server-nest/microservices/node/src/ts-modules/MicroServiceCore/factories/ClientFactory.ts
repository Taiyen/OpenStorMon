import { TCPClient } from '../clients/TCPClient';
import { WSClient } from '../clients/WSClient';
import { SocketIOClient } from '../clients/SocketIOClient';
import { NetworkType } from '@dto/networkTypes.dto';
import { Socket } from 'net';
import { WebSocket } from 'ws';

export type Client = TCPClient | WSClient | SocketIOClient;

export class ClientFactory {
    static createClient(clientSocket: any, tasks: { [key: string]: any }): Client {
        const microserviceType = process.env.NETWORK_TYPE || NetworkType.TCP;

        switch (microserviceType) {
            case NetworkType.TCP:
                return new TCPClient(clientSocket as Socket, tasks);
            case NetworkType.WS:
                return new WSClient(clientSocket as WebSocket, tasks);
            case NetworkType.SocketIO:
                return new SocketIOClient(clientSocket, tasks);
            default:
                throw new Error(`Unsupported client type: ${microserviceType}`);
        }
    }
}
