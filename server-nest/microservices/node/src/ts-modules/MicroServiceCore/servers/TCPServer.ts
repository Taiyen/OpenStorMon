import { createServer, Server as NetServer, Socket } from 'net';
import { Server } from './Server';  // Abstract base class for servers
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";

export class TCPServer extends Server {
    private server: NetServer;

    constructor({
        port,
        host,
        reusePort = true,
        listen
    }: {
        port: number;
        host?: string;
        reusePort?: boolean;
        listen?: number;
    }) {
        super({ port, host, reusePort, listen });

        // Create the TCP server
        this.server = createServer((socket: Socket) => {
            console.log('TCP Client connected');
            this.handleClient(socket);
        });
        // Mozna zbytecne.
        // if (this.reusePort) {
        //     this.server.on('listening', () => {
        //         console.log(`Server is reusing port ${this.port}`);
        //     });
        // }
    }

    // Start the server
    public start(): void {
        this.server.listen(this.port, this.host, () => {
            console.log(`TCP Server listening on ${this.host}:${this.port}`);
        });
    }

    // Stop the server
    public stop(): void {
        this.server.close(() => {
            console.log('TCP Server closed');
        });
    }

    // Specific client handling logic
    protected handleClient(socket: Socket): void {
        if (this.clientHandlerFactory) {
            const client = this.clientHandlerFactory(socket);

            socket.on('data', (data) => {
                // Convert buffer to string and log the received data
                const message = data.toString();
                //console.log("Received message: ", message);

                try {
                    // Parse the incoming JSON message
                    const jsonData = JSON.parse(message);
                    client.processRequest(jsonData as MicroserviceTaskDataDTO);
                    // If mode is missing or 'oneway', close the connection
                    if (!jsonData.mode) {
                        console.warn('Missing mode in incoming TCP message, closing connection by default.');
                        socket.end();
                    } else if (jsonData.mode === 'oneway') {
                        socket.end();
                    }
                } catch (error) {
                    console.error('Error processing data:', error);
                    socket.end();
                }
            });

            socket.on('end', () => {
                console.log('TCP Client disconnected');
            });

            socket.on('error', (err: Error) => {
                console.error(`TCP Client error: ${err.message}`);
            });
        }
    }
}
