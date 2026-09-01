import { Socket } from 'socket.io';
import { BaseClient } from './BaseClient';

export class SocketIOClient extends BaseClient<Socket> {

  constructor(client: Socket, tasks: { [key: string]: any }) {
    super(client, tasks);  // Call the BaseClient constructor
  }

  // Send a response back to the Socket.IO client
  public sendResponse(responseData: any): void {
    this.client.emit('response', JSON.stringify(responseData));
    //this.client.disconnect();
  }

  // Method to get client address
  public getClientAddress(): string {
    // console.log(this.client)
    const address = this.client.request.socket.remoteAddress || this.client.handshake.address;
    return address || '';
    //return this.client.handshake.address;
  }

  // shutdown client
  public shutdown(): void {
    this.client.disconnect();
    console.log("Socket.IO client connection closed.");
  }
}
