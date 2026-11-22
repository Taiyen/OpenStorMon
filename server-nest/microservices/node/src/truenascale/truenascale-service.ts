import { ServiceFactory } from '../ts-modules/MicroServiceCore/factories/ServiceFactory';
import { ClientFactory } from '../ts-modules/MicroServiceCore/factories/ClientFactory';
import { FetchTask } from './FetchTask';
import { TestTask } from './TestTask';

/**
 * TrueNAS microservice entry point (JSON-RPC 2.0 over WebSocket API).
 * Serves TrueNAS >= 25.04 (and is mandatory for TrueNAS 26+, where REST is gone).
 */
process.on('SIGCHLD', () => {
  console.log('Ignoring child process exit.');
});

const service = ServiceFactory.createMicroservice();
service.setClientHandlerFactory((clientSocket: unknown) => {
  return ClientFactory.createClient(clientSocket, {
    test: TestTask,
    fetch: FetchTask,
  });
});
service.start();

process.on('exit', () => {
  if (service && typeof service.stop === 'function') {
    service.stop();
  }
});
