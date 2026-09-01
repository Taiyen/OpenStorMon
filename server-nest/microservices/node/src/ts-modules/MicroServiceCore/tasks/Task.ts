import { Client } from '../factories/ClientFactory';
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";

/**
 * Abstract base class representing a generic task in the microservice architecture.
 *
 * This class defines the structure and common functionalities for all task types.
 * Subclasses must implement the `execute` method to perform specific tasks.
 */
export abstract class Task {
    /**
     * Data transfer object containing task-specific data.
     */
    protected data: MicroserviceTaskDataDTO;

    /**
     * Client instance used for communication.
     * Can be a Socket, WebSocket, or Socket.IO client.
     */
    protected client: Client;

    /**
     * Creates an instance of the Task.
     *
     * @param data - The data transfer object containing task-specific information.
     * @param client - The client instance used for communication.
     */
    constructor(data: MicroserviceTaskDataDTO, client: Client) {
        this.data = data;
        this.client = client;

        // Keep compatibility with task wrappers that pass only taskInfo.data further.
        const taskData = this.data.data as any;
        if (this.data.destinations && !taskData?.destinations) {
            taskData.destinations = this.data.destinations;
        }
        if (!this.data.destinations && taskData?.destinations) {
            this.data.destinations = taskData.destinations;
        }

        if (this.data.mode && !taskData?.mode) {
            taskData.mode = this.data.mode;
        }
        if (!this.data.mode && taskData?.mode) {
            this.data.mode = taskData.mode;
        }
    }

    /**
     * Executes the task.
     *
     * This abstract method must be implemented by all subclasses to define the
     * specific actions the task should perform. It is asynchronous to support
     * operations that may involve I/O or other asynchronous processes.
     *
     * @returns A promise that resolves when the task execution is complete.
     */
    abstract execute(): Promise<void>;

    /**
     * Logs a message for debugging or informational purposes.
     *
     * This method currently uses `console.log` for simplicity. It is recommended
     * to replace this with a more robust logging system in a production environment.
     *
     * @param message - The message to be logged.
     */
    log(message: string): void {
        console.log(message); // Improvement: Replace with a proper logging system (TODO:Xormon.pm)
    }

    /**
     * Shuts down the client connection gracefully.
     *
     * This method checks if the client instance exists and calls its `shutdown` method
     * to terminate the connection. It ensures that resources are released properly
     * after task completion.
     */
    shutdown(): void {
        if (this.client) {
            this.client.shutdown();
        }
    }
}
