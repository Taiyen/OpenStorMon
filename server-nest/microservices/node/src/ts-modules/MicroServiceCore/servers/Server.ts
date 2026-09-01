// Abstract base class for all types of servers
export abstract class Server {
    protected port: number;
    protected host: string;
    protected reusePort: boolean;
    protected listen: number;
    protected clientHandlerFactory?: (socket: any) => any;

    // Constructor to initialize basic server parameters
    constructor({
        port = 3999,  // Default port
        host = '0.0.0.0',  // Default host (listen on all interfaces)
        reusePort = true,  // Enable port reuse by default
        listen = 5,  // Default listen backlog
    }: {
        port?: number;
        host?: string;
        reusePort?: boolean;
        listen?: number;
    }) {
        this.port = port;
        this.host = host;
        this.reusePort = reusePort;
        this.listen = listen;
    }

    // Abstract method for starting the server (must be implemented by subclasses)
    abstract start(): void;

    // Abstract method for stopping the server (must be implemented by subclasses)
    abstract stop(): void;

    // Set the client handler factory to define how each client connection will be handled
    public setClientHandlerFactory(factory: (socket: any) => any): void {
        this.clientHandlerFactory = factory;
    }

    // Placeholder method to handle client connections (can be overridden in subclasses)
    protected handleClient(socket: any): void {
        // Default implementation can be provided here, if needed
    }

    // Placeholder method to log server events or activities (can be extended)
    protected log(message: string): void {
        console.log(`[Server]: ${message}`);
    }
}
