import { resolve } from "path";
import { Upgrade } from "./service/configuration/Upgrade";
import { exit } from "process";
import { createDataSource, getDataSource } from "./config/dataSource";
import { initializeTransactionalContext, StorageDriver } from "typeorm-transactional";

async function rollback() {
  const fs = require('fs');
  const FILES_PATH = resolve('./files');

  const previousVersion = fs.existsSync(FILES_PATH + '/previous-version.tar.gz') && FILES_PATH + '/previous-version.tar.gz';

  if (previousVersion) {
    console.log("Rollback to previous version...")

    if (getDataSource() === undefined) {
      await createDataSource();
      initializeTransactionalContext({ storageDriver: StorageDriver.AUTO });
    }

    const status = await Upgrade.install(previousVersion, true, true, false, true);
    if (status.success) {
      console.log("The rollback was successful")
      exit(0);
    } else {
      console.log(status.message);
      exit(1);
    }
  } else {
    console.error("Rollback failed. Version for rollback not found.");
    exit(1);
  }
}

rollback();
