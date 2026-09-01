import { OnEvent } from '@nestjs/event-emitter';
import { MessageBody, OnGatewayConnection, OnGatewayDisconnect, OnGatewayInit, SubscribeMessage, WebSocketGateway, WebSocketServer, WsResponse } from '@nestjs/websockets';
import { WebsocketMessage } from '@xormon/common/websocketMessage.dto';
import { Server } from 'ws';

@WebSocketGateway({ path: '/websocket' })
export class MessagesGateway implements OnGatewayConnection, OnGatewayDisconnect, OnGatewayInit {
  @WebSocketServer()
  server: Server;

  private wsClients = [];
  afterInit() {
    //setInterval(async ()=> {
    //  this.broadcast('interval',{});
    //}, 30 * 1000);
  }

  @OnEvent('message.created')
  handleWebsocketMessageEvent(payload: WebsocketMessage) {
    this.broadcast(payload.event, payload);
  }

  handleConnection(client: any) {
    this.wsClients.push(client);
  }

  handleDisconnect(client) {
    for (let i = 0; i < this.wsClients.length; i++) {
      if (this.wsClients[i] === client) {
        this.wsClients.splice(i, 1);
        break;
      }
    }
  }

  private broadcast(event, message: any) {
    const broadCastMessage = JSON.stringify(message);
    for (let c of this.wsClients) {
      c.send(broadCastMessage);
    }
  }

  @SubscribeMessage('events')
  handleEvent(@MessageBody() data: unknown): WsResponse<unknown> {
    const event = 'events';
    return { event, data };
  }
}
