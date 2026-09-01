import { ServiceFactory } from '../ts-modules/MicroServiceCore/factories/ServiceFactory';
import { ClientFactory } from '../ts-modules/MicroServiceCore/factories/ClientFactory';
import { ConfigurationService } from '../ts-modules/MicroServiceCore/services/ConfigurationService';

import { FetchTask } from './FetchTask';
import { TestTask } from './TestTask';
process.on('SIGCHLD', () => {
  console.log('Ignoring child process exit.');
});

const service = ServiceFactory.createMicroservice();

service.setClientHandlerFactory((clientSocket: any) => {
  return ClientFactory.createClient(
    clientSocket,
    {
      fetch: FetchTask,
      test: TestTask
    }
  );
});

service.start();

process.on('exit', () => {
  if (service && typeof service.stop === 'function') {
    service.stop();
  }
});
