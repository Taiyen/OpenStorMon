/**
 * VeeamBR Microservice Entry Point
 * Veeam Backup & Replication v13 Collector
 */

import { ServiceFactory } from '../ts-modules/MicroServiceCore/factories/ServiceFactory';
import { ClientFactory } from '../ts-modules/MicroServiceCore/factories/ClientFactory';
import { TestTask } from './TestTask';
import { FetchTask } from './FetchTask';

// Ignore SIGCHLD signal to prevent zombie processes
process.on('SIGCHLD', () => {
  console.log('Ignoring child process exit.');
});

// Create Server
const service = ServiceFactory.createMicroservice();

// Set handler for client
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
