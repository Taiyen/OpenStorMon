import { App } from "./service/configuration/App";
import { LoggerFactory } from "./service/log/WinstonLogger";
import os from "os";
import fs from 'fs';

const logger = LoggerFactory('upgrade');

const log = (message: string) => {
  console.log(message);
  logger.log('info', message);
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
  }

  // cleanup binaries
  const binFolder = `${App.ROOT_PATH}/server-nest/microservices/linux-go/bin`;
  const filesToRemove = fs.readdirSync(binFolder).filter(file => file.includes('-amd64') || file.includes('-arm64') || file.includes('-ppc64le'));
  for (const file of filesToRemove) {
    try {
      fs.unlinkSync(`${binFolder}/${file}`);
      log(`[Agent] Removed binary: ${file}`);
    } catch (error) {
      log(`[Agent] Failed to remove binary ${file}: ${error}`);
    }
  }
}