/**
 * IBM TS3500 Tape Library Microservice
 * Entry point for TS3500 monitoring service
 * Port: 3805
 */

import { ServiceFactory } from '../ts-modules/MicroServiceCore/factories/ServiceFactory';
import { ClientFactory } from '../ts-modules/MicroServiceCore/factories/ClientFactory';
import { TapeFetchTask } from '../tape-core/base/TapeFetchTask';
import { TapeTestTask } from '../tape-core/base/TapeTestTask';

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
      test: TapeTestTask,
      fetch: TapeFetchTask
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

