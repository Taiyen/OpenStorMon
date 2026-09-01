import { execSync } from "node:child_process";
import fs from 'node:fs';

try {
  const nodeVersion = execSync('node -v', { encoding: "utf8" }).trim();
  console.info('node: ' + nodeVersion);
  const npmVersion = execSync('npm -v', { encoding: "utf8" }).trim();
  console.info('npm: ' + npmVersion);
  let version = "source";
  try {
    version = execSync('git describe --tags --always', { encoding: "utf8" }).trim();
  } catch (e) {
    // no git
    //console.debug(e);
  }
  console.info('appVersion: ' + version);
  fs.writeFileSync('./.env.production.local', `VITE_VERSION=${version}
VITE_BUILD_DATE=${new Date().toISOString()}`);
} catch (err) {
  console.error(err);
}