import { NestFactory } from "@nestjs/core";
import { createDataSource } from "@xormon/config/dataSource";
import { TaskServerModule } from "./app.module";
import { StorageDriver, initializeTransactionalContext } from "typeorm-transactional";

// Polyfills
import { polyfillAt } from '../polyfills/at';
polyfillAt();

async function bootstrap() {

  // Global data source variable
  await createDataSource();
  initializeTransactionalContext({ storageDriver: StorageDriver.AUTO });

  const app = await NestFactory.createApplicationContext(TaskServerModule);

  // Starts listening for shutdown hooks
  app.enableShutdownHooks();
}

bootstrap();
