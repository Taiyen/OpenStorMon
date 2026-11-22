import { ServiceFactory } from '../ts-modules/MicroServiceCore/factories/ServiceFactory';
import { ClientFactory } from '../ts-modules/MicroServiceCore/factories/ClientFactory';
import { FetchTask } from './FetchTask';
import { RegionsTask } from './RegionsTask';
import { TestTask } from './TestTask';

process.on("SIGCHLD", () => {
  console.log("Ignoring child process exit.");
});

// Create Server
const service = ServiceFactory.createMicroservice();
// Set handler for client
service.setClientHandlerFactory((clientSocket: any) => {
  return ClientFactory.createClient(clientSocket, {
    fetch: FetchTask,
    regions: RegionsTask,
    test: TestTask,
  });
});

// Start microservice server
service.start();

// Cleanup
process.on('exit', () => {
  if (service && typeof service.stop === 'function') {
    service.stop();
  }
});