/**
 * SNMP Client wrapper for tape library monitoring
 * Provides typed interface for SNMP operations
 */

import * as snmp from 'net-snmp';
import { ServiceLogger } from './ServiceLogger';

export interface SNMPConfig {
  host: string;
  port: number;
  community: string;
  version: snmp.Version;
  timeout?: number;
  retries?: number;
  maxRepetitions?: number;
}

export interface SNMPGetResult {
  oid: string;
  type: number;
  value: any;
}

export interface SNMPTableResult {
  [key: string]: any;
}

/**
 * SNMP Client for interacting with SNMP-enabled devices
 */
export class SNMPClient {
  private session: snmp.Session;
  private config: SNMPConfig;
  private logger?: ServiceLogger;

  constructor(config: SNMPConfig, logger?: ServiceLogger) {
    this.config = {
      timeout: 10000, // 10 seconds default per SNMP request
      retries: 0,     // No retries for faster detection of missing tables
      maxRepetitions: 10, // Conservative default for slow devices (lower = more requests but faster each)
      ...config
    };
    this.logger = logger;

    // Create SNMP session
    const options: snmp.SessionOptions = {
      port: this.config.port,
      retries: this.config.retries,
      timeout: this.config.timeout,
      version: this.config.version
    };

    this.session = snmp.createSession(this.config.host, this.config.community, options);

    // Handle session errors
    this.session.on('error', (error) => {
      this.logger?.error(`SNMP session error: ${error.message}`);
    });
  }

  /**
   * Perform SNMP GET operation
   */
  async get(oid: string): Promise<SNMPGetResult> {
    return new Promise((resolve, reject) => {
      this.logger?.debug(`SNMP GET: ${oid}`, 2);

      this.session.get([oid], (error, varbinds) => {
        if (error) {
          this.logger?.error(`SNMP GET error for ${oid}: ${error.message}`);
          reject(error);
          return;
        }

        if (varbinds.length === 0) {
          reject(new Error(`No data returned for OID: ${oid}`));
          return;
        }

        const varbind = varbinds[0];

        // Check for SNMP errors
        if (snmp.isVarbindError(varbind)) {
          reject(new Error(`SNMP error for ${oid}: ${snmp.varbindError(varbind)}`));
          return;
        }

        resolve({
          oid: varbind.oid,
          type: varbind.type,
          value: varbind.value
        });
      });
    });
  }

  /**
   * Perform SNMP WALK operation (get all OIDs under a base OID)
   * Uses net-snmp library for reliable SNMP operations
   */
  async walk(baseOid: string): Promise<SNMPGetResult[]> {
    return this.walkNetSnmp(baseOid);
  }

  /**
   * Perform SNMP WALK using net-snmp library
   * Internal method that implements the actual walk operation
   */
  private async walkNetSnmp(baseOid: string): Promise<SNMPGetResult[]> {
    return new Promise((resolve, reject) => {
      const startTime = Date.now();
      this.logger?.debug(`SNMP WALK (net-snmp): ${baseOid}`, 2);

      const results: SNMPGetResult[] = [];
      let batchCount = 0;

      const feedCb = (varbinds: snmp.VarBind[]) => {
        batchCount++;
        this.logger?.debug(`SNMP WALK batch ${batchCount}: received ${varbinds.length} varbinds (total: ${results.length + varbinds.length})`, 3);

        for (const varbind of varbinds) {
          if (snmp.isVarbindError(varbind)) {
            this.logger?.debug(`SNMP walk error for ${varbind.oid}: ${snmp.varbindError(varbind)}`, 3);
            continue;
          }

          results.push({
            oid: varbind.oid,
            type: varbind.type,
            value: varbind.value
          });
        }
      };

      const doneCb = (error?: Error) => {
        const elapsed = Date.now() - startTime;

        if (error) {
          this.logger?.error(`SNMP WALK (net-snmp) error for ${baseOid}: ${error.message} (after ${elapsed}ms, ${batchCount} batches)`);
          reject(error);
          return;
        }

        this.logger?.debug(`SNMP WALK (net-snmp) completed for ${baseOid}: ${results.length} results in ${elapsed}ms (${batchCount} batches)`, 2);
        resolve(results);
      };

      // Use subtree() with configurable maxRepetitions
      // Lower values (5-10) work better for slow devices, higher (50-100) for fast devices
      const maxRepetitions = this.config.maxRepetitions || 10;
      this.logger?.debug(`SNMP WALK using maxRepetitions=${maxRepetitions}`, 3);
      this.session.subtree(baseOid, maxRepetitions, feedCb, doneCb);
    });
  }


  /**
   * Perform SNMP TABLE operation (structured table data)
   */
  async table(baseOid: string, columnOids: string[]): Promise<SNMPTableResult[]> {
    return new Promise((resolve, reject) => {
      this.logger?.debug(`SNMP TABLE: ${baseOid}`, 2);

      // Use maxRepetitions=50 for better performance on large tables
      this.session.table(baseOid, columnOids, 50, (error, table) => {
        if (error) {
          this.logger?.error(`SNMP TABLE error for ${baseOid}: ${error.message}`);
          reject(error);
          return;
        }

        const results: SNMPTableResult[] = [];

        for (const index in table) {
          const row: SNMPTableResult = { index };

          for (const columnOid in table[index]) {
            const varbind = table[index][columnOid];

            if (!snmp.isVarbindError(varbind)) {
              row[columnOid] = varbind.value;
            }
          }

          results.push(row);
        }

        this.logger?.debug(`SNMP TABLE completed for ${baseOid}: ${results.length} rows`, 2);
        resolve(results);
      });
    });
  }

  /**
   * Perform SNMP GETBULK operation (wrapper for net-snmp session.getBulk)
   *
   * @param columnOids - Array of starting column OIDs to fetch (e.g., ['.13.3.1.3', '.13.3.1.10'])
   * @param maxRepetitions - Number of rows to fetch per column
   * @returns Map of full OID -> value (e.g., '.13.3.1.3.1' -> 4, '.13.3.1.10.1' -> 1)
   *
   * Example: getBulk([LOC_TYPE, LOC_MEDIA_PRESENT], 16)
   *   -> Map { '.13.3.1.3.1': 4, '.13.3.1.3.2': 4, ..., '.13.3.1.10.1': 1, ... }
   *   Total: 1 UDP request for all columns
   *
   * Note: Only returns OIDs that exist. Missing OIDs (e.g., barcode on empty drive) are not in result.
   */
  async getBulk(columnOids: string[], maxRepetitions: number): Promise<Map<string, any>> {
    this.logger?.debug(`SNMP GETBULK: ${columnOids.length} columns, maxRepetitions=${maxRepetitions}`, 2);

    return new Promise((resolve, reject) => {
      this.session.getBulk(columnOids, 0, maxRepetitions, (error: any, varbinds: any) => {
        if (error) {
          this.logger?.error(`SNMP GETBULK error: ${error.message}`);
          reject(error);
          return;
        }

        const resultMap = new Map<string, any>();

        // net-snmp getBulk returns varbinds grouped by column:
        // varbinds[colIdx] = array of varbinds for that column
        for (let col = 0; col < columnOids.length; col++) {
          const columnVarbinds = varbinds[col];

          if (Array.isArray(columnVarbinds)) {
            for (const vb of columnVarbinds) {
              if (snmp.isVarbindError(vb)) {
                // Stop this column on error (end of table)
                break;
              }
              // Verify OID still belongs to the requested column subtree
              if (!vb.oid.startsWith(columnOids[col])) {
                break; // Overflowed into next column
              }
              resultMap.set(vb.oid, vb.value);
            }
          }
        }

        this.logger?.debug(`SNMP GETBULK completed: ${resultMap.size} OIDs`, 2);
        resolve(resultMap);
      });
    });
  }

  /**
   * Perform multiple SNMP GET operations and return results as Map for easy lookup
   * Failed OIDs are silently skipped (returns null for that OID)
   * This is optimized for bulk collection where some OIDs may not exist
   */
  async getMultipleAsMap(oids: string[]): Promise<Map<string, any>> {
    this.logger?.debug(`SNMP GET MULTIPLE: ${oids.length} OIDs`, 2);

    return new Promise((resolve) => {
      const resultMap = new Map<string, any>();

      // Initialize all OIDs with null (for missing values)
      for (const oid of oids) {
        resultMap.set(oid, null);
      }

      this.session.get(oids, (error, varbinds) => {
        if (error) {
          this.logger?.debug(`SNMP GET MULTIPLE error (returning nulls): ${error.message}`, 2);
          resolve(resultMap);
          return;
        }

        for (const varbind of varbinds) {
          if (snmp.isVarbindError(varbind)) {
            this.logger?.debug(`SNMP error for ${varbind.oid}: ${snmp.varbindError(varbind)}`, 3);
            continue;
          }

          resultMap.set(varbind.oid, varbind.value);
        }

        resolve(resultMap);
      });
    });
  }

  /**
   * Parse buffer value to string
   */
  parseBufferValue(value: any): string {
    if (Buffer.isBuffer(value)) {
      return value.toString('utf8').replace(/\0/g, '').trim();
    }
    return String(value || '');
  }

  /**
   * Parse integer value
   */
  parseIntValue(value: any): number {
    if (typeof value === 'number') {
      return value;
    }
    const parsed = parseInt(String(value), 10);
    return isNaN(parsed) ? 0 : parsed;
  }

  /**
   * Close SNMP session
   */
  close(): void {
    this.logger?.debug('Closing SNMP session', 2);
    this.session.close();
  }

  /**
   * Test SNMP connectivity
   */
  async testConnection(): Promise<boolean> {
    try {
      // Try to get system description (standard SNMP OID)
      await this.get('1.3.6.1.2.1.1.1.0');
      return true;
    } catch (error) {
      this.logger?.error(`SNMP connection test failed: ${error.message}`);
      return false;
    }
  }
}

