import { ServiceFactory } from '../ts-modules/MicroServiceCore/factories/ServiceFactory';
import { ClientFactory } from '../ts-modules/MicroServiceCore/factories/ClientFactory';
import { TapeFetchTask } from '../tape-core/base/TapeFetchTask';
import { TapeTestTask } from '../tape-core/base/TapeTestTask';

process.on('SIGCHLD', () => {
  console.log('Ignoring child process exit.');
});

const service = ServiceFactory.createMicroservice();

service.setClientHandlerFactory((clientSocket: any) => {
  return ClientFactory.createClient(
    clientSocket,
    {
      test: TapeTestTask,
      fetch: TapeFetchTask
    }
  );
});

service.start();

process.on('exit', () => {
  if (service && typeof service.stop === 'function') {
    service.stop();
  }
});
