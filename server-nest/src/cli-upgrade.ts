import { exit } from 'process';
import { Upgrade } from './service/configuration/Upgrade';
import { createDataSource, getDataSource } from './config/dataSource';
import { initializeTransactionalContext, StorageDriver } from 'typeorm-transactional';

if (!process.argv[2]) {
  console.error("The archive path is not specified");
  exit(1);
}

const archivePath = process.argv[2];

async function upgrade() {
  const fs = require('fs');
  const fse = require('fs-extra');

  try {
    if (!await fs.existsSync(archivePath)) {
      console.error("The archive does not exist");
      exit(1);
    }

    let extension = '';
    if (archivePath.endsWith(".tar.gz")) {
      extension = '.tar.gz';
    } else if (archivePath.endsWith(".tar")) {
      extension = '.tar';
    } else {
      console.error("The archive does not have a .tar or .tar.gz extension");
      exit(1);
    }

    let cliUpgradePath = Upgrade.TMP_PATH + "/cli-upgrade" + extension;

    // remove residual files from previous upgrades
    if (fs.existsSync(cliUpgradePath)) {
      fse.removeSync(cliUpgradePath);
    }

    if (!await fs.existsSync(Upgrade.TMP_PATH)) {
      await fs.mkdirSync(Upgrade.TMP_PATH);
    }

    await fse.copySync(archivePath, cliUpgradePath, { overwrite: true });

    if (getDataSource() === undefined) {
      await createDataSource();
      initializeTransactionalContext({ storageDriver: StorageDriver.AUTO });
    }

    const upgraded = await Upgrade.install("cli-upgrade" + extension, true, false, false, true);
    if (upgraded.success) {
      console.log("The upgrade was successful")
      exit(0);
    } else {
      console.log(upgraded.message);
      exit(1);
    }
  } catch (e) {
    console.error("Error during upgrade: " + e);
    exit(1);
  }
}

upgrade();
