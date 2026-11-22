import { ServiceFactory } from '../ts-modules/MicroServiceCore/factories/ServiceFactory';
import { ClientFactory } from '../ts-modules/MicroServiceCore/factories/ClientFactory';

import { FetchTask } from './FetchTask';  // Import FetchTask
import { TestTask } from './TestTask';  // Import TestTask
import { RegionsTask } from './RegionsTask';  // Import RegionsTask
//import { Microservice } from '../../src/service/microservices/Microservice';

// Signál pro ukončení dítěte (ignorování ukončení child procesů)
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
      fetch: FetchTask,
      regions: RegionsTask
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
