import {
  OnGatewayConnection,
  WebSocketServer,
} from '@nestjs/websockets';
import { ITestSection } from '@dto/microserviceResponse.dto';
import { WsConTestEventsFromClient, WsConTestEventsFromServer, WS_NS_MSTEST } from '@dto/websocketMessage.dto';
import { Namespace, Socket } from 'socket.io';
import { App } from '../configuration/App';
import { WS_LOG } from '@xormon/gateway/WsLog';
import { wsUser } from '@xormon/gateway/WsAuth';
import { mayAdminister } from '../users/AdminRules';
import { Architecture } from '../architecture/Architecture';
import { Microservice } from './Microservice';
import { MicroservicesService } from './microservices.service';
import { NetworkSender } from './NetworkSender';
import { LoggerFactory } from '../log/WinstonLogger';
import { SOCKET_IO_OPTIONS, SocketIoGateway } from '../configuration/StickySession';

type ConTestSocket = Socket<WsConTestEventsFromClient, WsConTestEventsFromServer>;

@SocketIoGateway({
  ...SOCKET_IO_OPTIONS,
  namespace: WS_NS_MSTEST,
})
export class MicroservicesGateway implements OnGatewayConnection<ConTestSocket> {
  private log = LoggerFactory('conntest');

  private readonly DEFAULT_TIMEOUT: number = 30 * 1000; // 30 seconds

  private readonly TIMEOUT_PER_HW_TYPE: { [hwType: string]: number; } = {
    'vspg': 2 * 60 * 1000, // 2 minutes
    'power': 3 * 60 * 1000 // 3 minutes
  };

  private readonly isDemo: boolean = App.isDemo();

  constructor(
    private readonly microservicesService: MicroservicesService
  ) { }

  @WebSocketServer()
  server: Namespace<WsConTestEventsFromClient, WsConTestEventsFromServer>;

  private replySection(client: ConTestSocket, hostcfg_id: string, section: ITestSection) {
    if (!client.disconnected) {
      const fn = section.success ? this.log.info : this.log.error;
      fn.bind(this.log)(JSON.stringify({ hostcfg_id, data: JSON.stringify(section) }));
    }
    client.emit('replySection', section);
  }

  async handleConnection(client: ConTestSocket) {
    // namespaces share one engine.io query, auth travels per namespace
    const hostcfg_id = client.handshake.auth['hostcfg_id'] as string;
    WS_LOG.debug(`[MicroservicesGateway] client ${client.id} testing hostcfg_id=${hostcfg_id}`);

    const user = await wsUser(client);
    if (!user) {
      WS_LOG.warn(`[MicroservicesGateway] rejected client ${client.id}, ws token unknown or expired`);
      this.replySection(client, hostcfg_id, {
        label: "Authorization",
        success: false,
        text: "Not signed in"
      });
      client.disconnect();
      return;
    }

    if (this.isDemo) {
      this.replySection(client, hostcfg_id, {
        label: "Demo mode",
        success: false,
        text: "Microservices testing is not available in demo mode"
      });
      client.disconnect();
      return;
    }

    if (!hostcfg_id) {
      this.replySection(client, hostcfg_id, {
        label: "Host configuration",
        success: false,
        text: "No hostcfg_id was sent"
      });
      client.disconnect();
      return;
    }

    const cfg = await this.microservicesService.getCfg(hostcfg_id);
    if (!cfg) {
      this.replySection(client, hostcfg_id, {
        label: "Host configuration",
        success: false,
        text: "Host configuration was not found"
      });
      client.disconnect();
      return;
    }

    const hwTypeClass = (await Architecture.getHwType(cfg.hw_type))?.class?.toString();
    if (!await mayAdminister(user, hwTypeClass, cfg.hw_type)) {
      WS_LOG.warn(`[MicroservicesGateway] rejected user ${user.user_id}, may not administer ${cfg.hw_type}`);
      this.replySection(client, hostcfg_id, {
        label: "Authorization",
        success: false,
        text: `You may not administer ${cfg.hw_type} devices`
      });
      client.disconnect();
      return;
    }

    const TIMEOUT = this.TIMEOUT_PER_HW_TYPE[cfg.hw_type] !== undefined
      ? this.TIMEOUT_PER_HW_TYPE[cfg.hw_type]
      : this.DEFAULT_TIMEOUT;

    const secret = App.getSecret();
    const ms = new Microservice();
    await ms.init(cfg.hw_type, true);

    if (!ms.isRegistered()) {
      this.replySection(client, hostcfg_id, {
        label: "Microservice test",
        success: false,
        text: "Microservice is not registered"
      });
      client.disconnect();
      return;
    }

    if (ms.perlPrerequisitesSatisfied !== true) {
      this.replySection(client, hostcfg_id, {
        label: "Microservice prerequisites",
        success: false,
        text: `Microservice Perl prerequisites not satisfied:\n${ms.perlPrerequisitesSatisfied}`
      });
      client.disconnect();
      return;
    }
    this.replySection(client, hostcfg_id, {
      label: "Microservice prerequisites",
      success: true
    });

    if (!ms.isActive()) {
      this.replySection(client, hostcfg_id, {
        label: "Microservice test",
        success: false,
        text: "Microservice is not active"
      });
      client.disconnect();
      return;
    }
    this.replySection(client, hostcfg_id, {
      label: "Microservice active",
      success: true
    });

    const testData = cfg.data;
    testData['hostcfg_id'] = cfg.hostcfg_id;
    testData['hostalias'] = cfg.label;
    const msVariables = await this.microservicesService.getMicroserviceVariables(cfg.hw_type, testData["hostcfg_id"]);

    const sender = new NetworkSender(ms.network_type, ms.host, ms.port, ms.microservice);

    const jwt = require('jsonwebtoken');
    const token = await jwt.sign({ microservice: ms.microservice }, secret);
    const message = {
      jwt: token,
      task: 'test',
      data: {
        ...msVariables,
        ...testData,
        microservice: cfg.hw_type
      },
    };

    // idle timeout: a microservice that answers once and then stalls would otherwise hold the socket open
    let timeoutHandler: NodeJS.Timeout | null = null;

    const clearTestTimeout = () => {
      if (!timeoutHandler) return;
      clearTimeout(timeoutHandler);
      timeoutHandler = null;
    };

    const armTestTimeout = () => {
      clearTestTimeout();
      timeoutHandler = setTimeout(() => {
        timeoutHandler = null;
        this.replySection(client, hostcfg_id, {
          label: "Microservice data result",
          success: false,
          text: "Timeouted"
        });
        client.disconnect();
        sender.destroyClient();
      }, TIMEOUT);
    };

    sender.on('data', (receivedData) => {
      const result = JSON.parse(receivedData);
      if (result && Array.isArray(result)) {
        result.forEach((item: any) => {
          if (item.success !== undefined && item.label) {
            this.replySection(client, hostcfg_id, {
              label: item.label,
              success: item.success,
              text: item.text || undefined,
              acceptable: item.acceptable || undefined,
            });
          }
        });
      } else if (result && result.label && result.success !== undefined) {
        this.replySection(client, hostcfg_id, {
          label: result.label,
          success: result.success,
          text: result.text || undefined,
          acceptable: result.acceptable || undefined,
        });
      } else if (result && result.connected !== undefined) {
        this.replySection(client, hostcfg_id, {
          label: "Data test",
          success: result.connected,
          text: result.message ? result.message.join('\n') : undefined
        });
      }

      armTestTimeout();
    });

    sender.on('error', (error) => {
      this.replySection(client, hostcfg_id, {
        label: "Microservice data result",
        success: false,
        text: "Error: " + error.message
      });
      client.disconnect();
      sender.destroyClient();

      clearTestTimeout();
    });

    sender.on('close', () => {
      client.disconnect();
      sender.destroyClient();

      clearTestTimeout();
    });

    armTestTimeout();

    // Use two-way communication for handleConnection...
    sender.sendDataTwoWay(JSON.stringify(message));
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
