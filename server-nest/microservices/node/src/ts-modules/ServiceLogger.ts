import { stdout, stderr } from 'process';

export enum LogChannel {
  Stdout = 'stdout',
  Stderr = 'stderr',
}

const fs = require('fs');
const path = require('path');

const COLORS = {
  GREEN: '\x1b[32m',
  RED: '\x1b[31m',
  RESET: '\x1b[0m',
};

/**
 * A service logger that handles logging for hardware devices, including stdout and stderr logs.
 * The logs are saved in separate files for standard output and errors, with optional color output.
 */
export class ServiceLogger {
  private hwType: string;
  private alias: string;
  private deviceUUID: string;
  private debugLevel?: number;
  private logDir: string;
  private stdoutStream: any;
  private stderrStream: any;
  private coloredOutput: boolean;

  /**
   * Close streams for this logger instance
   */
  public close(): void {
    if (this.stdoutStream) {
      this.stdoutStream.end();
      this.stdoutStream = null;
    }
    if (this.stderrStream) {
      this.stderrStream.end();
      this.stderrStream = null;
    }
  }

  /**
   * Initializes the ServiceLogger instance with hardware type, device UUID, and alias.
   *
   * @param hwType - Hardware type (e.g., device type).
   * @param deviceUUID - Unique identifier for the device.
   * @param alias - Alias for the device.
   * @param coloredOutput - Boolean flag to enable colored log output.
   * @param debugLevel - Optional object to set debug level. If undefined, debugging is off.
   */
  constructor(hwType: string, deviceUUID: string, alias: string, coloredOutput = false, debugLevel?: string) {
    this.hwType = hwType;
    this.alias = alias;
    this.deviceUUID = deviceUUID;
    this.debugLevel = debugLevel ? parseInt(debugLevel, 10) : undefined;
    this.coloredOutput = coloredOutput;
    this.logDir = process.env.pm_err_log_path
      ? this.getValidatedDirPath(path.dirname(process.env.pm_err_log_path), hwType)
      : this.getValidatedDirPath(__dirname, 'logs', hwType);

    // Create alias file if it doesn't exist
    this.createAliasFile(deviceUUID, alias);

    // Open log files for stdout and stderr
    const stdoutPath = path.join(this.logDir, `${deviceUUID}.out.log`);
    const stderrPath = path.join(this.logDir, `${deviceUUID}.err.log`);
    this.stdoutStream = fs.createWriteStream(stdoutPath, { flags: 'a' });
    this.stderrStream = fs.createWriteStream(stderrPath, { flags: 'a' });
  }

  /**
   * Validates and returns a directory path. If the directory doesn't exist, it creates it.
   * @param baseDir Base directory path
   * @param subDirs Additional subdirectories to append to the base path
   * @returns Validated directory path
   */
  private getValidatedDirPath(baseDir: string, ...subDirs: string[]): string {
    //console.log("PATH", baseDir, ' ', subDirs);


    const fullPath = path.join(baseDir, ...subDirs);
    if (!fs.existsSync(fullPath)) {
      try {
        fs.mkdirSync(fullPath, { recursive: true });
      } catch (error) {
        throw new Error(`Failed to create directory at ${fullPath}: ${error.message}`);
      }
    }
    return fullPath;
  }

  /**
   * Creates an alias file in the log directory.
   * @param deviceUUID Unique identifier for the device.
   * @param alias Alias for the device.
   */
  private createAliasFile(deviceUUID: string, alias: string): void {
    const aliasFilePath = path.join(this.logDir, `${deviceUUID}_${alias}.alias`);
    if (!fs.existsSync(aliasFilePath)) {
      try {
        fs.writeFileSync(aliasFilePath, '');
      } catch (error) {
        console.error(`Failed to create alias file at ${aliasFilePath}: ${error.message}`);
      }
    }
  }

  /**
   * Logs a message to the specified channel (either 'stdout' or 'stderr').
   * Optionally applies color formatting to the output.
   *
   * @param message - The message to log.
   * @param channel - The channel to write to ('stdout' or 'stderr').
   */
  private logMessage(message: string, channel: LogChannel): void {
    const timestamp = new Date().toLocaleString();
    const logStream = channel === LogChannel.Stdout ? this.stdoutStream : this.stderrStream;
    const pid = process.pid;

    try {
      // colored output
      if (this.coloredOutput) {
        const color = channel === LogChannel.Stdout ? COLORS.GREEN : COLORS.RED;
        logStream.write(`${color}${timestamp} [PID ${pid}]: ${message}${COLORS.RESET}\n`);
      } else {
        logStream.write(`${timestamp} [PID ${pid}]: ${message}\n`);
      }

      // also log to console.
      const output = channel === LogChannel.Stdout ? stdout : stderr;
      output.write(`[${this.alias}] ${message}\n`);
    } catch (error) {
      console.error(`Failed to log message: ${error.message}`);
    }
  }

  /**
   * Logs an informational message to stdout.
   *
   * @param message - The informational message to log.
   */
  public info(message: string): void {
    this.logMessage(message, LogChannel.Stdout);
  }

  /**
   * Logs a debug message to stdout if the debug level allows it.
   *
   * @param message - The debug message to log.
   * @param messageLevel - Optional level of the debug message. Defaults to 0 if not provided.
   */
  public debug(message: string, messageLevel: number = 0): void {
    // Log the message only if debugLevel is set and messageLevel is greater than 0 and within the allowed range
    if (this.debugLevel !== undefined && !isNaN(this.debugLevel) && messageLevel > 0 && messageLevel <= this.debugLevel) {
      this.logMessage(`DEBUG [Level ${messageLevel}]: ${message}`, LogChannel.Stdout);
    }
  }
  /**
   * Logs an error message to stderr.
   *
   * @param message - The error message to log.
   */
  public error(message: string): void {
    this.logMessage(message, LogChannel.Stderr);
  }
}
