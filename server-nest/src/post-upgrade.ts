import { App } from "./service/configuration/App";
import { LoggerFactory } from "./service/log/WinstonLogger";
import os from "os";
import fs from 'fs';
import { execSync, spawn } from 'child_process';

const logger = LoggerFactory('upgrade');

const log = (message: string) => {
  console.log(message);
  logger.log('info', message);
};

// Returns true when upgrading via "xormon.sh upgrade" (CLI) from a legacy PM2-based installation.
// In this case the old upgrade_start (still in shell memory) would start the app via PM2,
// so we need to spawn the new upgrade_start after a delay to take over correctly.
const isLegacyCliUpgrade = (): boolean => {
  try {
    const psOutput = execSync('ps ux', { encoding: 'utf8' });
    const cliUpgrade = psOutput.split('\n').some(line =>
      line.includes('xormon.sh') && line.includes(' upgrade ') && !line.includes('upgrade_start')
    );
    if (!cliUpgrade) return false;

    const pm2PidFile = `${process.env.HOME}/.pm2/pm2.pid`;
    return fs.existsSync(pm2PidFile);
  } catch {
    return false;
  }
};

const detectArch = () => {
  const arch = process.arch;
  const endian = os.endianness(); // 'LE' or 'BE'

  if (arch === "x64") return "amd64";
  if (arch === "arm64") return "arm64";
  if (arch === "ppc64" && endian === "LE") return "ppc64le";

  return "unknown";
}

if (process.env.NODE_ENV === 'production') {
  log('Post-upgrade script running');

  const currentArch = detectArch();
  log(`[Agent] Detected architecture: ${currentArch}`);

  if (currentArch === "unknown") {
    log(`[Agent] Unsupported architecture: ${process.arch} with endianness ${os.endianness()}`);
  } else {
    const files = [`agent-${currentArch}`, `linux-service-${currentArch}`, `linux-router-${currentArch}`];
    const binFolder = `${App.ROOT_PATH}/server-nest/microservices/linux-go/bin`;
    for (const file of files) {
      const isAgentFile = file === `agent-${currentArch}`;
      if (fs.existsSync(`${binFolder}/${file}`)) {
        log(`[Agent] Found binary: ${file}`);
        if (isAgentFile) {
          fs.copyFileSync(`${binFolder}/${file}`, `${binFolder}/xormon-${file.replace(`-${currentArch}`, '')}`);
        } else {
          fs.copyFileSync(`${binFolder}/${file}`, `${binFolder}/${file.replace(`-${currentArch}`, '')}`);
        }
        log(`[Agent] Successfully copied ${file} to ${isAgentFile ? `xormon-${file.replace(`-${currentArch}`, '')}` : file.replace(`-${currentArch}`, '')}`);
      } else {
        log(`[Agent] Binary not found: ${file}`);
      }
    }

    const otelBinFolder = `${App.ROOT_PATH}/server-nest/microservices/otel-exporter/bin`;
    const otelSource = `${otelBinFolder}/otel-exporter-${currentArch}`;
    if (fs.existsSync(otelSource)) {
      fs.copyFileSync(otelSource, `${otelBinFolder}/otel-exporter`);
      log(`[OTel] Successfully copied otel-exporter-${currentArch} to otel-exporter`);
    } else {
      log(`[OTel] Binary not found: otel-exporter-${currentArch}`);
    }
  }

  // cleanup binaries
  const binFolders = [
    `${App.ROOT_PATH}/server-nest/microservices/linux-go/bin`,
    `${App.ROOT_PATH}/server-nest/microservices/otel-exporter/bin`,
  ];
  for (const binFolder of binFolders) {
    if (!fs.existsSync(binFolder)) {
      continue;
    }
    const filesToRemove = fs.readdirSync(binFolder).filter(file => file.includes('-amd64') || file.includes('-arm64') || file.includes('-ppc64le'));
    for (const file of filesToRemove) {
      try {
        fs.unlinkSync(`${binFolder}/${file}`);
        //log(`[Agent] Removed binary: ${file}`); // not necessary to log every removal
      } catch (error) {
        log(`[Agent] Failed to remove binary ${file}: ${error}`);
      }
    }
  }

  // When upgrading via "xormon.sh upgrade" from a legacy PM2 installation, the old upgrade_start
  // (already loaded in shell memory) will run after this script and start the app via PM2.
  // We schedule the new upgrade_start to run 30 seconds later so it can properly take over.
  if (isLegacyCliUpgrade()) {
    log('=============================================================================');
    log('Note: XorMon will be restarted once more automatically to finish the upgrade in 30 seconds.');
    log('=============================================================================');
    const child = spawn('bash', ['-c', `sleep 30 && ${App.ROOT_PATH}/xormon.sh upgrade_start`], {
      cwd: App.ROOT_PATH,
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
  }
}