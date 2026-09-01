import { exit } from 'process';
import * as fs from 'fs';
import { initializeTransactionalContext, StorageDriver } from 'typeorm-transactional';
import { createDataSource, getDataSource } from './config/dataSource';
import { ConfPorter } from './service/confporter/confporter';
import { MetricsTableService } from './service/metrics/metricsTable.service';
import { HostCfg } from '@xormon/entity/hostcfg.entity';

const args = process.argv.slice(2);

if (args.length < 2) {
  console.error('Usage: cli-confporter <archive.tar.gz.gpg> <password>');
  exit(1);
}

const archivePath = args[0];
const password = args[1];

// Minimal stand-in for the WebSocket client the import() method reports progress to.
const cliClient = {
  send: (message: string) => {
    try {
      const { label, success, text } = JSON.parse(message);
      console.log(`[${success ? 'OK' : 'FAIL'}] ${label}: ${text}`);
    } catch {
      console.log(message);
    }
  },
};

async function importConfiguration() {
  if (!fs.existsSync(archivePath)) {
    console.error('The archive does not exist: ' + archivePath);
    exit(1);
  }
  if (!archivePath.endsWith('.gpg')) {
    console.error('The archive must be a .gpg encrypted file');
    exit(1);
  }

  if (getDataSource() === undefined) {
    await createDataSource();
    initializeTransactionalContext({ storageDriver: StorageDriver.AUTO });
  }

  try {
    const confPorter = new ConfPorter();
    // Stage the encrypted archive where import() expects to find it,
    // reusing the same public method the HTTP upload endpoint uses.
    confPorter.saveFile({ buffer: fs.readFileSync(archivePath) });

    const metricsTableService = new MetricsTableService(
      getDataSource().manager,
      getDataSource().getRepository(HostCfg),
    );

    await confPorter.import(password, cliClient, metricsTableService);

    console.log('Configuration import finished');
    exit(0);
  } catch (e) {
    console.error('Error during configuration import: ' + e);
    exit(1);
  }
}

importConfiguration();
