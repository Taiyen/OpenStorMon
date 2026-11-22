import { BeforeApplicationShutdown, OnModuleInit } from '@nestjs/common';
import {
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketServer,
  WsResponse,
} from '@nestjs/websockets';
import { WebsocketGrafanaData, WebsocketLicenseData, WebsocketLLMData, WebsocketMessage, WebsocketReloadData, WsReloadEventsFromServer, WebsocketSessionTimeoutData, WS_NS_RELOAD, WS_TOKEN_PARAM } from '@dto/websocketMessage.dto';
import { DefaultEventsMap, Namespace, Socket } from 'socket.io';
import { PM } from './PM';
import { Grafana } from '../dashboard/Grafana';
import { SOCKET_IO_OPTIONS, SocketIoGateway } from './StickySession';
import { LLMService } from "../llm/llm.service";
import { User } from "../users/User";
import { WS_LOG } from "@xormon/gateway/WsLog";

type ReloadSocket = Socket<DefaultEventsMap, WsReloadEventsFromServer>;

@SocketIoGateway({
  ...SOCKET_IO_OPTIONS,
  namespace: WS_NS_RELOAD,
})
export class ReloadGateway implements OnGatewayConnection<ReloadSocket>, OnModuleInit, BeforeApplicationShutdown {

  constructor(
    private readonly llmService: LLMService
  ) { }

  @WebSocketServer()
  server: Namespace<DefaultEventsMap, WsReloadEventsFromServer>;

  /** Replayed on connect, since nothing recomputes the status between cron ticks. */
  private lastLicense?: WebsocketLicenseData;

  private static userRoom(userId: number) {
    return `user:${userId}`;
  }

  private static tokenRoom(wsToken: string) {
    return `token:${wsToken}`;
  }

  async onModuleInit() {
    PM.onAction('refresh-menu', (d) => this.handleReloadEvent({ type: 'menu' }, d.userId));
    PM.onAction('refresh-top-menu', () => this.handleReloadEvent({ type: 'top-menu' }));
    PM.onAction('refresh-dashboard', (d) => this.handleReloadEvent({ type: 'dashboard' }, d.userId, d.excludeWsToken));
    PM.onAction('refresh-health-status', (d) => this.handleReloadEvent({ type: 'health-status' }, d.userId));
    PM.onAction('limit', (d) => {
      const limitData = d.data as WebsocketLicenseData;
      this.handleLimitEvent({
        status: limitData.status,
        type: limitData.type
      });
    });
    PM.onAction('grafana', (d) => this.handleGrafanaEvent({
      active: (d.data as WebsocketGrafanaData).active
    }));
    PM.onAction('llm', (d) => this.handleLLMEvent({
      active: (d.data as WebsocketLLMData).active
    }));
    PM.onAction('session-timeout', (d) => {
      const timeoutData = d.data as WebsocketSessionTimeoutData;
      WS_LOG.info(`[ReloadGateway] session timeout set to ${timeoutData.timeout}`);
      process.env['SESSION_TIMEOUT'] = timeoutData.timeout.toString();
    });
  }

  beforeApplicationShutdown(signal?: string) {
    this.handleReloadEvent({
      type: 'session'
    });
  }

  handleReloadEvent(payload: WebsocketReloadData, userId?: number, excludeWsToken?: string) {
    this.sendMessage({
      event: 'reload',
      data: payload
    }, userId, excludeWsToken);
  }

  // @OnEvent('logout')
  // handleLogoutEvent(wsToken: string) {
  //   this.server.in(ReloadGateway.tokenRoom(wsToken)).disconnectSockets(true);
  // }

  async handleConnection(client: ReloadSocket) {
    try {
      // namespaces share one engine.io query, auth travels per namespace
      const wsToken = client.handshake.auth[WS_TOKEN_PARAM] as string;
      const userId = await User.getUserIdByWsToken(wsToken);
      if (!userId) {
        WS_LOG.warn(`[ReloadGateway] rejected client ${client.id}, ws token unknown or expired`);
        client.disconnect();
        return;
      }

      await client.join([ReloadGateway.userRoom(userId), ReloadGateway.tokenRoom(wsToken)]);
      WS_LOG.debug(`[ReloadGateway] client ${client.id} joined as user ${userId}`);

      // send grafana status after connection
      Grafana.check().then((status) => {
        client.emit('message', {
          event: 'grafana',
          data: {
            active: status
          }
        });
      });

      // send AI Chat status after connection
      this.llmService.checkLLM().then((isConfigured) => {
        client.emit('message', {
          event: 'llm',
          data: {
            active: isConfigured
          }
        });
      });

      // nothing recomputes the status between cron ticks
      if (this.lastLicense) {
        client.emit('message', {
          event: 'license',
          data: this.lastLicense
        });
      }

    } catch (e) {
      WS_LOG.error(`[ReloadGateway] connection of client ${client.id} failed`, e);
      client.disconnect();
    }
  }

  /**
   * Emits message to all clients, or to all clients of a user when userId is given,
   * optionally excluding the connection identified by excludeWsToken
   */
  private sendMessage(message: WebsocketMessage, userId?: number, excludeWsToken?: string) {
    this.server
      .to(userId ? [ReloadGateway.userRoom(userId)] : [])
      .except(excludeWsToken ? [ReloadGateway.tokenRoom(excludeWsToken)] : [])
      .emit('message', message);
  }

  @SubscribeMessage('events')
  handleEvent(@MessageBody() data: unknown): WsResponse<unknown> {
    const event = 'events';
    return { event, data };
  }

  handleLimitEvent(payload: WebsocketLicenseData) {
    this.lastLicense = payload;
    this.sendMessage({
      event: 'license',
      data: payload
    });
  }

  handleGrafanaEvent(payload: WebsocketGrafanaData) {
    this.sendMessage({
      event: 'grafana',
      data: payload
    });
  }

  handleLLMEvent(payload: WebsocketLLMData) {
    this.sendMessage({
      event: 'llm',
      data: payload
    });
  }
}
