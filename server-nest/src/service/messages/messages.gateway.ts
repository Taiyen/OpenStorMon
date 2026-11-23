import { OnModuleInit } from '@nestjs/common';
import { MessageBody, OnGatewayConnection, SubscribeMessage, WebSocketServer, WsResponse } from '@nestjs/websockets';
import { AlertWS } from '@dto/websocketMessage.dto';
import { PM } from '../configuration/PM';
import { Namespace, Socket } from 'socket.io';
import { SOCKET_IO_OPTIONS, SocketIoGateway } from '../configuration/StickySession';
import { WS_LOG } from '@xormon/gateway/WsLog';
import { wsUserId } from '@xormon/gateway/WsAuth';

/** IPC action an alert travels under, so any worker can deliver it. */
export const ALERT_ACTION = 'alert';

@SocketIoGateway({ ...SOCKET_IO_OPTIONS, namespace: '/' })
export class MessagesGateway implements OnGatewayConnection, OnModuleInit {
  @WebSocketServer()
  server: Namespace;

  // alerts name microservices and hosts, so an anonymous socket must not get the broadcast
  async handleConnection(client: Socket) {
    if (!await wsUserId(client)) {
      WS_LOG.warn(`[MessagesGateway] rejected client ${client.id}, ws token unknown or expired`);
      client.disconnect();
    }
  }

  // tasks run on the master worker only, so the alert arrives over IPC and every
  // worker emits it to the sockets it holds — the in-memory adapter reaches no further
  onModuleInit() {
    PM.onAction(ALERT_ACTION, d => this.server.emit('message', d.data as AlertWS));
  }

  @SubscribeMessage('events')
  handleEvent(@MessageBody() data: unknown): WsResponse<unknown> {
    const event = 'events';
    return { event, data };
  }
}
