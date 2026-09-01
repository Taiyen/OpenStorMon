import { exit } from 'process';
import { Dump } from './service/configuration/Dump';
import { App } from './service/configuration/App';

export async function dump() {
  const LOGS_PATH = App.LOGS_PATH;
  const TMP_FILES_PATH = App.TMP_FILES_PATH
  
  const dump = new Dump(true);

  try {
    await dump.generate();
  } catch(e) {
    console.error("Failed to generate logs: " + e);
    exit(1);
  }
  
  console.log("\nTar archive with log created at " + TMP_FILES_PATH + "/logs.tar.gz")
  exit(0);
}

dump();
