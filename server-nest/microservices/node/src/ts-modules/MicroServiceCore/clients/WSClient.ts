import WebSocket from 'ws';
import { BaseClient } from './BaseClient';

export class WSClient extends BaseClient<WebSocket> {
  constructor(client: WebSocket, tasks: { [key: string]: any }) {
    super(client, tasks);  // Call the BaseClient constructor
  }

  // Send a response back to the WebSocket client
  public sendResponse(responseData: any): void {
    this.client.send(JSON.stringify(responseData));
    //this.client.close();
  }

  // Method to get client address
  public getClientAddress(): string {
    const socket = this.client as any;
    // je adresa je skryta, nenasel jsem jiny zpusob jak ziskat adresu ;[
    return socket._socket.remoteAddress || '';
  }

  // shutdown client
  public shutdown(): void {
    this.client.close();
    console.log("WebSocket client connection closed.");
  }
}
