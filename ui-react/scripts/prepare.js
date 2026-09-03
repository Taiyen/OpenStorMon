import { execSync } from "node:child_process";
import fs from 'node:fs';

try {
  const nodeVersion = execSync('node -v', { encoding: "utf8" }).trim();
  console.info('node: ' + nodeVersion);
  const npmVersion = execSync('npm -v', { encoding: "utf8" }).trim();
  console.info('npm: ' + npmVersion);
  let version = process.env.OPENSTORMON_BUILD_VERSION || "source";
  if (!process.env.OPENSTORMON_BUILD_VERSION) {
    try {
      version = execSync('git describe --tags --always', { encoding: "utf8" }).trim();
    } catch (e) {
      // no git
      //console.debug(e);
    }
  }
  console.info('appVersion: ' + version);
  const buildDate = process.env.SOURCE_DATE_EPOCH
    ? new Date(Number(process.env.SOURCE_DATE_EPOCH) * 1000)
    : new Date();
  fs.writeFileSync('./.env.production.local', `VITE_VERSION=${version}
VITE_BUILD_DATE=${buildDate.toISOString()}`);
} catch (err) {
  console.error(err);
}
