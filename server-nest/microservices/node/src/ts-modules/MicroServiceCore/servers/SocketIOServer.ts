import { createServer, Server as HTTPServer } from 'http';
import { Server as SocketIOServerInstance, Socket } from 'socket.io';
import { Server } from './Server';  // Abstract base class for servers
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";

export class SocketIOServer extends Server {
  private io: SocketIOServerInstance;
  private httpServer: HTTPServer;

  constructor(port: number) {
    super({ port });  // Call the parent class constructor

    // Create an HTTP server to attach Socket.IO
    this.httpServer = createServer();

    // Initialize Socket.IO instance and attach to the HTTP server
    this.io = new SocketIOServerInstance(this.httpServer, {
      cors: {
        origin: "*",  // Allow all origins
      },
      transports: ['websocket']
    });

    // Set up connection event for handling client connections
    this.io.on('connection', (socket: Socket) => {
      console.log('Socket.IO client connected');
      this.handleClient(socket);  // Call handleClient method for client logic
    });
  }

  // Implement the start method to listen on the specified port
  public start(): void {
    this.httpServer.listen(this.port, () => {
      console.log(`Socket.IO Server listening on port ${this.port}`);
    });
  }

  // Implement the stop method to close the server
  public stop(): void {
    this.io.close(() => {
      console.log('Socket.IO Server closed');
    });
  }

  // Handle client connections
  protected handleClient(socket: Socket): void {
    if (this.clientHandlerFactory) {
      const client = this.clientHandlerFactory(socket);

      socket.on('message', (data) => {
        try {
          // Parse the incoming JSON message
          const jsonData = typeof data === 'string' ? JSON.parse(data) : data;

          // Process the request without waiting
          client.processRequest(jsonData as MicroserviceTaskDataDTO);

          // Handle connection based on mode, similar to TCP server
          if (!jsonData.mode) {
            console.warn('Missing mode in incoming Socket.IO message, closing connection by default.');
            socket.disconnect();
          } else if (jsonData.mode === 'oneway') {
            socket.disconnect();
          }
          // For 'twoway' mode, keep the connection open

        } catch (error) {
          console.error('Error processing data:', error);
          socket.disconnect();
        }
      });

      socket.on('disconnect', () => {
        console.log('Socket.IO client disconnected');
      });

      socket.on('error', (err: Error) => {
        console.error(`Socket.IO client error: ${err.message}`);
        if (!socket.disconnected) {
          socket.disconnect();
        }
      });
    }
  }
}
