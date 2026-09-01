import { ServiceFactory } from '../ts-modules/MicroServiceCore/factories/ServiceFactory';
import { ClientFactory } from '../ts-modules/MicroServiceCore/factories/ClientFactory';
import { FetchTask } from "../kubernetes/FetchTask";
import { PerformanceTask } from "../kubernetes/PerformanceTask";
import { NamespaceTask } from "../kubernetes/NamespaceTask";
import { TestTask } from "../kubernetes/TestTask";

process.on("SIGCHLD", () => {
  console.log("Ignoring child process exit.");
});

// Create Server
const service = ServiceFactory.createMicroservice();
// Set handler for client
service.setClientHandlerFactory((clientSocket: any) => {

  // use tasks from Kubernetes microservice for Openshift as well

  return ClientFactory.createClient(clientSocket, {
    fetch: FetchTask,
    performance: PerformanceTask,
    namespaces: NamespaceTask,
    projects: NamespaceTask,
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