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
  // Merge into .env.production.local: keep any existing keys (e.g. local VITE_SERVER override),
  // only refresh VITE_VERSION and VITE_BUILD_DATE.
  const envFile = './.env.production.local';
  const keep = fs.existsSync(envFile) ?
    fs.readFileSync(envFile, 'utf8').split('\n').filter(line => line.trim() && !/^\s*(VITE_VERSION|VITE_BUILD_DATE)=/.test(line)) : [];

  const merged = [
    ...keep,
    `VITE_VERSION=${version}`,
    `VITE_BUILD_DATE=${new Date().toISOString()}`,
  ].join('\n') + '\n';
  fs.writeFileSync(envFile, merged);
} catch (err) {
  console.error(err);
}