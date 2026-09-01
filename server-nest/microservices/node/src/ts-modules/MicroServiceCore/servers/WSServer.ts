import * as WebSocket from 'ws';
import { Server } from './Server';  // Abstract base class for servers
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";

// WebSocket server implementation that extends the abstract Server class
export class WSServer extends Server {
  private wsServer: WebSocket.Server;

  constructor(port: number) {
    super({ port });

    // Initialize WebSocket server instance
    this.wsServer = new WebSocket.Server({ port });

    // Set up connection event for handling client connections
    this.wsServer.on('connection', (socket: WebSocket) => {
      console.log('WebSocket client connected');
      this.handleClient(socket);  // Call handleClient method for client logic
    });
  }

  public start(): void {
    console.log(`WebSocket Server is listening on port ${this.port}`);
  }

  public stop(): void {
    this.wsServer.close(() => {
      console.log('WebSocket Server closed');
    });
  }

  protected handleClient(socket: WebSocket): void {
    if (this.clientHandlerFactory) {
      const client = this.clientHandlerFactory(socket);  // Create a new client instance

      // Listen for incoming messages from the client
      socket.on('message', (data) => {
        try {
          const jsonData = JSON.parse(data.toString());
          // console.log('Received data:', jsonData);
          client.processRequest(jsonData as MicroserviceTaskDataDTO);
        } catch (error) {
          console.error('Error processing data:', error);
        }
      });

      // Handle client disconnection
      socket.on('close', () => {
        console.log('WebSocket client disconnected');
      });
    }
  }
}
