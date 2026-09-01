import { Server } from '../servers/Server';
import { TCPServer } from '../servers/TCPServer';
import { SocketIOServer } from '../servers/SocketIOServer';
import { WSServer } from '../servers/WSServer';
import { NetworkType } from '@dto/networkTypes.dto';
import { UtilityFunctions } from '../../UtilityFunctions';

export class ServiceFactory {
    static createMicroservice(): Server {
        //console.log(process);
        const microserviceType = process.env.NETWORK_TYPE || NetworkType.TCP;
        const defaultPort = parseInt(process.env.PORT || '3999', 10);

        // Checprefix
        const port = UtilityFunctions.checkPrefixPort(defaultPort);
        const host = process.env.HOST || '127.0.0.1';

        //console.log('NETWORK_TYPE:', microserviceType, "Port", port, "Host", host);

        switch (microserviceType) {
            case NetworkType.TCP:
                return new TCPServer({ port: port, host: host });
            case NetworkType.WS:
                return new WSServer(port);
            case NetworkType.SocketIO:
                return new SocketIOServer(port);
            default:
                console.warn(`Unsupported server type: ${microserviceType}. Falling back to TCP.`);
                return new TCPServer({ port: port });
        }
    }
}