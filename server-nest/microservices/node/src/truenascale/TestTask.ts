import { MicroserviceTaskDataDTO } from '@dto/microserviceTaskData.dto';
import { Task } from '../ts-modules/MicroServiceCore/tasks/Task';
import { Client } from '../ts-modules/MicroServiceCore/factories/ClientFactory';
import { TestManager } from '../ts-modules/TestManager';
import { ServiceClient } from '../ts-modules/ServiceClient';
import { ServiceLogger } from '../ts-modules/ServiceLogger';
import { ConnectionTester } from './helpers/ConnectionTester';
import { resolveTruenasCreds, truenasAuthModeLabel } from './helpers/TruenasApiFactory';
import type { TaskInfo, TruenasProps } from './Types';

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * `test` task — validates configuration, TCP reachability and WS authentication.
 * Sections are streamed back to the backend via TestManager.
 */
export class TestTask extends Task {
  constructor(data: MicroserviceTaskDataDTO, client: Client) {
    super(data, client);
  }

  async execute(): Promise<void> {
    const taskInfo: TaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: this.data.data as unknown as TruenasProps,
    };

    const testManager = new TestManager((section: unknown) => {
      this.client.sendResponse(section);
    });

    const logger = new ServiceLogger(
      taskInfo.data.microservice,
      taskInfo.data.hostcfg_id,
      taskInfo.data.hostalias,
      true,
      taskInfo.data.debug
    );
    const serviceClient = new ServiceClient(this.client.getClientAddress(), taskInfo as never, logger);
    this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} successfully started.`);

    // Configuration check (apiPort is optional — it defaults from the protocol).
    // Only the credentials of the configured auth mode count, so a device switched to
    // username/password is not reported as fine just because a stale key is still stored.
    const creds = resolveTruenasCreds(taskInfo.data);
    const hasAuth = creds.mode === 'api_key'
      ? !!creds.apiKey
      : (!!creds.username && !!creds.password);
    const keyOverHttp = creds.mode === 'api_key' && taskInfo.data.proto === 'http';
    let configMessage = '';
    if (!hasAuth) {
      configMessage = creds.mode === 'api_key' ? 'Missing API key' : 'Missing username or password';
    } else if (keyOverHttp) {
      configMessage = 'API key authentication requires https — TrueNAS revokes keys sent over plain http/ws';
    } else if (creds.fallbackFrom) {
      // Not an error: the connection will work, but the saved configuration disagrees with
      // what is actually used, so say so rather than letting it pass silently.
      configMessage = `Configured ${truenasAuthModeLabel(creds.fallbackFrom)} authentication has no credential stored`
        + ` — using ${truenasAuthModeLabel(creds.mode)} instead`;
    }
    testManager.addSection(
      'Configuration check',
      taskInfo.data.apiHost && hasAuth && !keyOverHttp ? true : false,
      configMessage
    );
    await sleep(200);

    const result = await ConnectionTester.performConnectionTests(serviceClient, taskInfo, logger, true);
    testManager.addSection('TCP host network connection', result.tcpSuccess, result.tcpMessage);
    await sleep(200);
    testManager.addSection('WebSocket API authentication', result.authSuccess, result.authMessage, true);
    await sleep(200);

    // Server vs device clock comparison — a large skew distorts metric timestamps.
    // Reported as a warning (acceptable), never a hard connection failure.
    if (result.authSuccess && result.conn) {
      const THRESHOLD_SEC = 60;
      const fmt = (ms: number) => new Date(ms).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC');
      try {
        const info = await result.conn.api.systemInfo();
        const deviceMs = info.datetime?.$date;
        if (typeof deviceMs === 'number' && deviceMs > 0) {
          const serverMs = Date.now();
          const diffSec = Math.round((serverMs - deviceMs) / 1000);
          const absSec = Math.abs(diffSec);
          const rel = diffSec === 0 ? 'in sync' : `device ${absSec}s ${diffSec > 0 ? 'behind' : 'ahead of'} server`;
          const withinThreshold = absSec <= THRESHOLD_SEC;
          const msg =
            `Server time: ${fmt(serverMs)}\n` +
            `Device time: ${fmt(deviceMs)}\n` +
            `Difference: ${absSec}s (${rel})` +
            (withinThreshold
              ? ''
              : `\nWARNING: clock differs by more than ${THRESHOLD_SEC}s — this can distort metric timestamps. Sync the TrueNAS clock (NTP).`);
          testManager.addSection('Server / device time', withinThreshold, msg, true);
        } else {
          testManager.addSection('Server / device time', false, 'Could not read device time from system.info', true);
        }
      } catch (err) {
        testManager.addSection('Server / device time', false, `Time check failed: ${(err as Error).message}`, true);
      } finally {
        result.conn.close();
      }
    }

    this.client.shutdown();
    logger.close();
    this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} is done.`);
  }
}
