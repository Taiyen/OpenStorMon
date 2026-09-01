import { ServiceLogger } from "../../ServiceLogger";
import * as fs from 'fs/promises';
import * as path from 'path';

export class FileService {
  private logdir: string;
  private retentionPeriod: number; // Retention time in milliseconds

  /**
   * Create instance of FileService
   * @param logger - Instance of logger
   */
  constructor(private logger: ServiceLogger) {
    this.logdir = path.dirname(process.env['pm_err_log_path'] || '/var/log/pm_err_log');

    // Set file retention time based on logger debug level
    const debugLevel = logger?.['debugLevel'] ?? undefined;
    if (debugLevel !== undefined && !isNaN(debugLevel) && debugLevel > 0) {
      this.retentionPeriod = 24 * 60 * 60 * 1000; // 24 hours in debug mode
    } else {
      this.retentionPeriod = 15 * 60 * 1000; // 15 minutes otherwise
    }
  }

  /**
   * Saves data in JSON or plain text format and ensures the directory structure exists.
   * @param type - The type of data being saved (e.g., 'conf', 'perf', 'arch', 'hs').
   * @param format - The format in which data is being saved ('json' or 'txt').
   * @param data - The actual data to be saved.
   * @param hwType - The hardware type identifier.
   * @param hostCfgId - The host configuration ID.
   */
  async keepLastFile(
    type: string,
    format: string,
    data: any,
    hwType: string,
    hostCfgId: string
  ): Promise<boolean> {
    const timestamp = Date.now();
    const filename = `${type}-${timestamp.toFixed(6)}.${format}`;
    const dirPath = path.join(this.logdir, hwType, hostCfgId);
    const filePath = path.join(dirPath, filename);

    try {
      // Ensure directory structure exists
      await this.createDirectoryIfNotExists(path.join(this.logdir, hwType));
      await this.createDirectoryIfNotExists(dirPath);

      // Save the file in the specified format
      if (format === 'json') {
        await this.saveAsJson(filePath, data);
      } else {
        await fs.writeFile(filePath, data, 'utf8');
      }

      // Check if it's time to remove old files
      const lastCheckFile = path.join(dirPath, 'last_check');
      const timeSinceLastCheck = await this.fileTimeDiff(lastCheckFile);

      if (timeSinceLastCheck > this.retentionPeriod) {
        // Update last_check file
        await fs.writeFile(lastCheckFile, '', 'utf8');
        // Remove old files
        await this.removeOldFiles(dirPath);
      }

      return true;
    } catch (error) {
      this.logger.error(`Error in keepLastFile: ${error.message}`);
      return false;
    }
  }

  /**
   * Saves data to a file with a static name when API calls fail.
   * This overwrites any existing file with the same name.
   * @param type - The type of data being saved (e.g., 'conf', 'perf', 'arch', 'hs').
   * @param format - The format in which data is being saved ('json' or 'txt').
   * @param data - The actual data to be saved.
   * @param hwType - The hardware type identifier.
   * @param hostCfgId - The host configuration ID.
   * @param statusCode - The error status code from the API call.
   * @returns A boolean indicating whether the file was successfully saved.
   */
  async keepErrorFile(
    type: string,
    format: string,
    data: any,
    hwType: string,
    hostCfgId: string,
    statusCode: number
  ): Promise<boolean> {
    const filename = `${type}_error_${statusCode}.${format}`;
    const dirPath = path.join(this.logdir, hwType, hostCfgId, 'errors');
    const filePath = path.join(dirPath, filename);

    try {
      // Ensure directory structure exists
      await this.createDirectoryIfNotExists(path.join(this.logdir, hwType));
      await this.createDirectoryIfNotExists(path.join(this.logdir, hwType, hostCfgId));
      await this.createDirectoryIfNotExists(dirPath);

      // Save the file in the specified format
      if (format === 'json') {
        await this.saveAsJson(filePath, data);
      } else {
        await fs.writeFile(filePath, data, 'utf8');
      }

      this.logger.info(`Error data saved to ${filePath} for failed API call with status ${statusCode}`);
      return true;
    } catch (error) {
      this.logger.error(`Error in keepErrorFile: ${error.message}`);
      return false;
    }
  }

  /**
   * Calculates the time difference in milliseconds since the file was last modified.
   * @param filePath - The path to the file.
   * @returns Time difference in milliseconds.
   */
  private async fileTimeDiff(filePath: string): Promise<number> {
    try {
      const stats = await fs.stat(filePath);
      const now = Date.now();
      return now - stats.mtimeMs; // Return in milliseconds
    } catch (error) {
      if (error.code === 'ENOENT') {
        // File does not exist
        return Infinity;
      } else {
        throw error;
      }
    }
  }


  /**
   * Saves data as JSON to the specified file path.
   * @param filePath - The path to the file where the data should be saved.
   * @param data - The data to be saved in JSON format.
   */
  private async saveAsJson(filePath: string, data: any): Promise<boolean> {
    const tempFilePath = `${filePath}-tmp`;

    // Check if data is an object or an array
    if (typeof data !== 'object' || data === null) {
      this.logger.info(`Object or array expected, got: ${data} (Type: ${typeof data})`);
      return false;
    }

    try {
      // Serialize data into JSON format
      const jsonData = JSON.stringify(data, null, 2);

      // Write to temporary file first
      await fs.writeFile(tempFilePath, jsonData, 'utf8');

      // Rename the temporary file to the final file
      await fs.rename(tempFilePath, filePath);

      return true;
    } catch (error) {
      this.logger.error(`Error writing file ${tempFilePath}: ${error.message}`);
      return false;
    }
  }

  /**
   * Removes old files based on certain criteria.
   * This method cleans up old performance, configuration, and architecture files.
   * @param dirPath - The directory path where the files are stored.
   */
  private async removeOldFiles(dirPath: string): Promise<void> {
    try {
      const files = await fs.readdir(dirPath);

      // Filter files based on type
      const perfFiles = files.filter(file => file.startsWith('perf-'));
      const confFiles = files.filter(file => file.startsWith('conf-'));
      const archFiles = files.filter(file => file.startsWith('arch-'));
      const hsFiles = files.filter(file => file.startsWith('hs-'));

      // Remove performance files older than 15 minutes
      const now = Date.now();
      for (const file of perfFiles) {
        const filePath = path.join(dirPath, file);
        try {
          const stats = await fs.stat(filePath);
          if ((now - stats.mtimeMs) > this.retentionPeriod) {
            await fs.unlink(filePath);
          }
        } catch (err) {
          if (err.code !== 'ENOENT') {
            this.logger.error(`Error processing file ${filePath}: ${err.message}`);
          } else {
            this.logger.info(`File ${filePath} does not exist.`);
          }
        }
      }

      // Keep only the most recent configuration file
      await this.keepLatestFile(dirPath, confFiles);

      // Keep only the most recent architecture file
      await this.keepLatestFile(dirPath, archFiles);

      // Keep only the most recent health status file
      await this.keepLatestFile(dirPath, hsFiles);
    } catch (error) {
      this.logger.error(`Error in removeOldFiles: ${error.message}`);
    }
  }

  /**
   * Keeps only the most recent file in a list of files.
   * @param dirPath - The directory path where the files are stored.
   * @param files - The list of files to check.
   */
  private async keepLatestFile(dirPath: string, files: string[]): Promise<void> {
    if (files.length <= 1) {
      return; // Nothing to delete
    }

    const sortedFiles = files.sort().reverse();
    for (let i = 1; i < sortedFiles.length; i++) {
      const filePath = path.join(dirPath, sortedFiles[i]);
      try {
        await fs.unlink(filePath);
      } catch (err) {
        if (err.code !== 'ENOENT') {
          this.logger.error(`Error deleting file ${filePath}: ${err.message}`);
        } else {
          this.logger.info(`File ${filePath} does not exist.`);
        }
      }
    }
  }

  /**
   * Creates a directory if it does not already exist.
   * @param dirPath - The directory path.
   */
  private async createDirectoryIfNotExists(dirPath: string): Promise<void> {
    try {
      await fs.mkdir(dirPath, { recursive: true });
    } catch (error) {
      this.logger.error(`Error creating directory ${dirPath}: ${error.message}`);
    }
  }
}
