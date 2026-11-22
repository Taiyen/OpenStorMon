/**
 * Cloudian Microservice Entry Point
 * Cloudian HyperStore collector (Prometheus data source)
 */

import { ServiceFactory } from '../ts-modules/MicroServiceCore/factories/ServiceFactory';
import { ClientFactory } from '../ts-modules/MicroServiceCore/factories/ClientFactory';
import { TestTask } from './TestTask';
import { FetchTask } from './FetchTask';

// Ignore SIGCHLD signal to prevent zombie processes
process.on('SIGCHLD', () => {
  console.log('Ignoring child process exit.');
});

// Create server
const service = ServiceFactory.createMicroservice();

// Set handler for client (routing table: job name -> task)
service.setClientHandlerFactory((clientSocket: any) => {
  return ClientFactory.createClient(
    clientSocket,
    {
      test: TestTask,
      fetch: FetchTask
    }
  );
});

// Start microservice server
service.start();

// Cleanup
process.on('exit', () => {
  if (service && typeof service.stop === 'function') {
    service.stop();
  }
});
