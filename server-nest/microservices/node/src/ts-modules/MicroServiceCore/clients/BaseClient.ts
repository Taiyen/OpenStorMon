import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
export abstract class BaseClient<T> {
  protected client: T;
  protected tasks: { [key: string]: any };

  constructor(client: T, tasks: { [key: string]: any }) {
    this.client = client;
    this.tasks = tasks;
  }

  // Process the incoming request and execute the corresponding task
  public processRequest(data: MicroserviceTaskDataDTO): void {
    try {
      const taskType = data.task;
      // console.log("Process-----", this);
      // console.log(this.constructor.name);
      // console.log(this.client.constructor.name);
      if (this.tasks[taskType]) {
        const task = new this.tasks[taskType](data, this);
        task.execute();
      } else {
        this.sendResponse({ error: 'Undefined task' });
      }
    } catch (error) {
      console.error('Error processing request:', error);
      this.sendResponse({ error: 'Invalid task format' });
    }
  }

  // Abstract method to send a response (implementation will depend on the type of client)
  public abstract sendResponse(responseData: any): void;

  // Abstract method to get the client address (implementation will depend on the type of client)
  public abstract getClientAddress(): string;

  // Abstract method to shutdown client (implementation will depend on the type of client)
  public abstract shutdown(): void;
}
