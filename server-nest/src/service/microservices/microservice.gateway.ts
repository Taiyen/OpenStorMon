import {
    OnGatewayConnection,
    WebSocketGateway,
    WebSocketServer,
} from '@nestjs/websockets';
import { ITestSection } from '@xormon/common/microserviceResponse.dto';
import { Server } from 'socket.io';
import { App } from '../configuration/App';
import { Microservice } from './Microservice';
import { MicroservicesService } from './microservices.service';
import { NetworkSender } from './NetworkSender';
import { LoggerFactory } from '../log/WinstonLogger';

@WebSocketGateway({
    cors: {
        origin: '*',
    },
    path: '/websocket/mstest'
})
export class MicroservicesGateway implements OnGatewayConnection {
    private log = LoggerFactory('conntest');

    private readonly DEFAULT_TIMEOUT: number = 30 * 1000; // 30 seconds

    private readonly TIMEOUT_PER_HW_TYPE: { [hwType: string]: number; } = {
        'vspg': 2 * 60 * 1000, // 2 minutes
        'power': 3 * 60 * 1000 // 3 minutes
    };

    constructor(
        private readonly microservicesService: MicroservicesService
    ) { }

    @WebSocketServer()
    server: Server;

    async handleConnection(socket: any, data: any) {
        const hostcfg_id = data.url.split("hostcfg_id=")[1];

        let closed = false;
        socket.on("close", () => {
            closed = true;
        });

        const savesend = socket.send;
        socket.send = (data) => {
            try {
                if (!closed) {
                    let fn = this.log.info;
                    try {
                        const parsed = JSON.parse(data);
                        if (!parsed.success) {
                            fn = this.log.error;
                        }
                    } catch (err) {
                        if (!(err instanceof SyntaxError)) {
                            throw err;
                        }
                    }
                    fn.bind(this.log)(JSON.stringify({ hostcfg_id, data }));
                }
            } finally {
                return savesend.bind(socket)(data);
            }
        };

        if (hostcfg_id) {
            let cfg = await this.microservicesService.getCfg(hostcfg_id);
            if (!cfg) {
                socket.send(JSON.stringify({
                    label: "Host configuration",
                    success: false,
                    text: "Host configuration was not found"
                } as ITestSection));
                socket.close();
                return;
            }

            const TIMEOUT = this.TIMEOUT_PER_HW_TYPE[cfg.hw_type] !== undefined
                ? this.TIMEOUT_PER_HW_TYPE[cfg.hw_type]
                : this.DEFAULT_TIMEOUT;

            const secret = App.getSecret();
            let ms = new Microservice();
            await ms.init(cfg.hw_type, true);

            if (ms.isRegistered()) {
                if (ms.perlPrerequisitesSatisfied !== true) {
                    socket.send(JSON.stringify({
                        label: "Microservice prerequisites",
                        success: false,
                        text: `Microservice Perl prerequisites not satisfied:\n${ms.perlPrerequisitesSatisfied}`
                    } as ITestSection));
                    socket.close();
                    return;
                } else {
                    socket.send(JSON.stringify({
                        label: "Microservice prerequisites",
                        success: true
                    } as ITestSection));
                }
                if (ms.isActive()) {
                    socket.send(JSON.stringify({
                        label: "Microservice active",
                        success: true
                    } as ITestSection));

                    const testData = cfg.data;
                    testData['hostcfg_id'] = cfg.hostcfg_id;
                    testData['hostalias'] = cfg.label;
                    const msVariables = await this.microservicesService.getMicroserviceVariables(cfg.hw_type, testData["hostcfg_id"]);

                    const sender = new NetworkSender(ms.network_type, ms.host, ms.port, ms.microservice);

                    const jwt = require('jsonwebtoken');
                    let token = await jwt.sign({ microservice: ms.microservice }, secret);
                    let message = {
                        jwt: token,
                        task: 'test',
                        data: {
                            ...msVariables,
                            ...testData,
                            microservice: cfg.hw_type
                        },
                    };

                    sender.on('data', (receivedData) => {
                        const result = JSON.parse(receivedData);
                        if (result && Array.isArray(result)) {
                            result.forEach((item: any) => {
                                if (item.success !== undefined && item.label) {
                                    socket.send(JSON.stringify({
                                        label: item.label,
                                        success: item.success,
                                        text: item.text || undefined,
                                        acceptable: item.acceptable || undefined,
                                    } as ITestSection));
                                }
                            });
                        } else if (result && result.label && result.success !== undefined) {
                            socket.send(JSON.stringify({
                                label: result.label,
                                success: result.success,
                                text: result.text || undefined,
                                acceptable: result.acceptable || undefined,
                            } as ITestSection));
                        } else if (result && result.connected !== undefined) {
                            socket.send(JSON.stringify({
                                label: "Data test",
                                success: result.connected,
                                text: result.message ? result.message.join('\n') : undefined
                            } as ITestSection));
                        }

                        // Clear the timeout handler when data is received
                        if (timeoutHandler) {
                            clearTimeout(timeoutHandler);
                            timeoutHandler = null;
                        }
                    });

                    sender.on('error', (error) => {
                        socket.send(JSON.stringify({
                            label: "Microservice data result",
                            success: false,
                            text: "Error: " + error.message
                        } as ITestSection));
                        socket.close();
                        sender.destroyClient();

                        // Clear the timeout handler when an error occurs
                        if (timeoutHandler) {
                            clearTimeout(timeoutHandler);
                            timeoutHandler = null;
                        }
                    });

                    sender.on('close', () => {
                        socket.close();
                        sender.destroyClient();

                        // Clear the timeout handler when connection is closed
                        if (timeoutHandler) {
                            clearTimeout(timeoutHandler);
                            timeoutHandler = null;
                        }
                    });

                    // Use two-way communication for handleConnection...
                    sender.sendDataTwoWay(JSON.stringify(message));

                    // Timeout handler
                    let timeoutHandler = setTimeout(() => {
                        socket.send(JSON.stringify({
                            label: "Microservice data result",
                            success: false,
                            text: "Timeouted"
                        } as ITestSection));
                        socket.close();
                        sender.destroyClient();
                    }, TIMEOUT);
                } else {
                    socket.send(JSON.stringify({
                        label: "Microservice test",
                        success: false,
                        text: "Microservice is not active"
                    } as ITestSection));
                    socket.close();
                };
            } else {
                socket.send(JSON.stringify({
                    label: "Microservice test",
                    success: false,
                    text: "Microservice is not registered"
                } as ITestSection));
                socket.close();
            }
        } else {
            socket.send(JSON.stringify({
                label: "Host configuration",
                success: false,
                text: "No hostcfg_id was sent"
            } as ITestSection));
            socket.close();
        }
    }


    async connTest(protocol: string, host: string, port: number): Promise<void> {
        const net = require('net');
        return new Promise((resolve, reject) => {
            const timeout = 5000;  // 5 seconds
            const sock = net.createConnection({ host, port }, () => {
                sock.destroy();
                resolve();
            });

            sock.on('error', (err) => {
                reject(err);
            });

            setTimeout(() => {
                sock.end();
                reject(new Error('Connection timeout'));
            }, timeout);
        });
    }
}
