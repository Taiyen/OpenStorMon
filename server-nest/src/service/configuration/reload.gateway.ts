import { BeforeApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsResponse,
} from '@nestjs/websockets';
import { WebsocketGrafanaData, WebsocketLicenseData, WebsocketLLMData, WebsocketMessage, WebsocketReloadData, WebsocketSessionTimeoutData, WS_TOKEN_PARAM } from '@xormon/common/websocketMessage.dto';
import { Server } from 'socket.io';
import { PM2, PM2Message } from './PM2';
import { Grafana } from '../dashboard/Grafana';
import { IncomingMessage } from 'http';
import { User } from '../users/User';
import { LLMService } from '../llm/llm.service';

@WebSocketGateway({
  cors: {
    origin: '*',
  },
  path: '/websocket/reload'
})
export class ReloadGateway implements OnGatewayConnection, OnGatewayDisconnect, OnGatewayInit, OnModuleInit, BeforeApplicationShutdown {

  constructor(
    private readonly llmService: LLMService
  ) { }

  private readonly TOKEN_KEY = 'token';

  @WebSocketServer()
  server: Server;

  private readonly wsClients = new Map<number, Map<string, WebSocket>>();

  afterInit() {
    // for testing, every 5 minutes
    setInterval(async () => {
      this.broadcast(undefined, {
        event: 'reload',
        data: {
          type: 'health-status'
        }
      });
    }, 5 * 60 * 1000);
  }

  async onModuleInit() {
    // listen
    process.on('message', (data: PM2Message) => {
      const parsed = PM2.parseMessage(data);

      switch (parsed.action) {
        case 'refresh-menu':
          this.handleReloadEvent({
            type: 'menu'
          }, data.data.userId);
          break;
        case 'refresh-top-menu':
          this.handleReloadEvent({
            type: 'top-menu'
          });
          break;
        case 'refresh-dashboard':
          this.handleReloadEvent({
            type: 'dashboard'
          }, data.data.userId, data.data.excludeWsToken);
          break;
        case 'refresh-health-status':
          this.handleReloadEvent({
            type: 'health-status'
          }, data.data.userId);
          break;
        case 'limit':
          const limitData = data.data.data as WebsocketLicenseData;
          this.handleLimitEvent({
            status: limitData.status,
            type: limitData.type
          })
          break;
        case 'grafana':
          this.handleGrafanaEvent({
            active: (data.data.data as WebsocketGrafanaData).active
          })
          break;
        case 'llm':
          this.handleLLMEvent({
            active: (data.data.data as WebsocketLLMData).active
          })
          break;
        case 'session-timeout':
          const timeoutData = data.data.data as WebsocketSessionTimeoutData;
          console.log("[ReloadGateway] session-timeout message received:", timeoutData);
          process.env['SESSION_TIMEOUT'] = timeoutData.timeout.toString();
          break;
        default:
          break;
      }
    });
  }

  beforeApplicationShutdown(signal?: string) {
    this.handleReloadEvent({
      type: 'session'
    });
  }

  @OnEvent('reload')
  handleReloadEvent(payload: WebsocketReloadData, userId?: number, excludeWsToken?: string) {
    if (userId) {
      this.sendMessage(userId, {
        event: 'reload',
        data: payload
      }, excludeWsToken);
    } else {
      this.broadcast(undefined, {
        event: 'reload',
        data: payload
      });
    }
  }

  // @OnEvent('logout')
  // handleLogoutEvent(token: string) {
  //   for (const userClients of this.wsClients.values()) {
  //     const tokenClients = userClients.filter(c => c[this.TOKEN_KEY] === token)
  //     if (tokenClients.length) {
  //       tokenClients.forEach(c => c.close());
  //       break;
  //     }
  //   }
  // }

  handleConnection(client: WebSocket, data: IncomingMessage) {
    const wsToken = new URL(data.url, 'http://localhost').searchParams.get(WS_TOKEN_PARAM);
    User.getUserIdByWsToken(wsToken).then(userId => {
      if (!userId) {
        client.close(1003, 'Invalid token');
        return;
      }

      let userClients = this.wsClients.get(userId);
      if (userClients) {
        userClients.set(wsToken, client);
      } else {
        const newUserClients = new Map<string, WebSocket>();
        newUserClients.set(wsToken, client);
        this.wsClients.set(userId, newUserClients);
      }

      // send grafana status after connection
      Grafana.check().then((status) => {
        client.send(JSON.stringify({
          event: 'grafana',
          data: {
            active: status
          }
        }));
      });

      // send AI Chat status after connection
      this.llmService.checkLLM().then((isConfigured) => {
        client.send(JSON.stringify({
          event: 'llm',
          data: {
            active: isConfigured
          }
        }));
      });

    }).catch(e => {
      console.error(`[ReloadGateway] handleConnection error: ${e}`);
      client.close(1003, 'Error');
      return;
    })
  }

  handleDisconnect(client) {
    for (const userClients of this.wsClients.values()) {
      for (const [wsToken, wsClient] of userClients) {
        if (wsClient === client) {
          userClients.delete(wsToken);
        }
      }
    }
  }

  private broadcast(event, message: WebsocketMessage) {
    const broadCastMessage = JSON.stringify(message);
    for (let uc of this.wsClients.values()) {
      uc.forEach(c => c.send(broadCastMessage));
    }
  }

  private sendMessage(userId: number, message: any, excludeWsToken?: string) {
    const userClients = this.wsClients.get(userId);
    console.log("[ReloadGateway] sendMessage to userId:", userId, "excludeWsToken:", excludeWsToken, "message:", message);
    if (userClients) {
      for (const [wsToken, wsClient] of userClients) {
        if (excludeWsToken && excludeWsToken === wsToken) {
          continue
        }
        wsClient.send(JSON.stringify(message));
      }
    }
  }

  @SubscribeMessage('events')
  handleEvent(@MessageBody() data: unknown): WsResponse<unknown> {
    const event = 'events';
    return { event, data };
  }

  @OnEvent('limit')
  handleLimitEvent(payload: WebsocketLicenseData) {
    this.broadcast(undefined, {
      event: 'license',
      data: payload
    });
  }

  @OnEvent('grafana')
  handleGrafanaEvent(payload: WebsocketGrafanaData) {
    this.broadcast(undefined, {
      event: 'grafana',
      data: payload
    });
  }

  @OnEvent('llm')
  handleLLMEvent(payload: WebsocketLLMData) {
    this.broadcast(undefined, {
      event: 'llm',
      data: payload
    });
  }
}


