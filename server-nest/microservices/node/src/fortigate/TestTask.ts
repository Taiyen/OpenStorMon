import { MicroserviceTaskDataDTO } from '@dto/microserviceTaskData.dto';
import { RequestMethod } from '@xormon/request/request.builder';
import { Task } from '../ts-modules/MicroServiceCore/tasks/Task';
import { Client } from '../ts-modules/MicroServiceCore/factories/ClientFactory';
import { TestManager } from '../ts-modules/TestManager';
import { ServiceClient } from '../ts-modules/ServiceClient';
import { ServiceLogger } from '../ts-modules/ServiceLogger';
import { UtilityFunctions } from '../ts-modules/UtilityFunctions';
import { ConnectionTester } from './helpers/ConnectionTester';
import { FortigateEndpoints } from './FortigateEndpoints';
import { ENDPOINT_FALLBACK_PATHS, pathsForOperation } from './helpers/EndpointFallback';
import type { AuthHeaders, FortigateProps, TaskInfo } from './Types';

const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

/** Small read-only probe set — covers status, topology, and perf without hammering the device. */
const PROBE_ENDPOINTS: ReadonlyArray<{ id: string; label: string; skipWhenAuthOk?: boolean }> = [
  { id: 'systemStatus', label: 'System status', skipWhenAuthOk: true },
  { id: 'interfaceSelect', label: 'Interfaces' },
  { id: 'cmdbInterface', label: 'CMDB interfaces' },
  { id: 'systemFirmware', label: 'System firmware' },
  { id: 'cmdbVdom', label: 'VDOM list' },
  { id: 'performanceStatus', label: 'Performance' },
  { id: 'resourceUsageGlobal', label: 'Resource usage' },
];

function probeHeaders(auth?: AuthHeaders): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (auth?.Authorization) headers.Authorization = auth.Authorization;
  if (auth?.Cookie) headers.Cookie = auth.Cookie;
  return headers;
}

/**
 * FortiGate connection test sections rendered in the UI test modal:
 *   1. Authentication mode (info-only)
 *   2. TCP host network connection
 *   3. API authorization status
 *   4. Authentication info (masked token / session summary)
 *   5. API endpoint probe (small read-only subset)
 *
 * Session mode releases the FortiGate admin slot via POST /logout in
 * `finally` so a flap-test does not exhaust the device's admin pool.
 */
export class TestTask extends Task {
  constructor(data: MicroserviceTaskDataDTO, client: Client) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    const taskInfo: TaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: this.data.data as unknown as FortigateProps,
    };
    const logger = new ServiceLogger(
      taskInfo.data.microservice,
      taskInfo.data.hostcfg_id,
      taskInfo.data.hostalias,
      true,
      taskInfo.data.debug,
    );
    const testManager = new TestManager((section: unknown) => {
      this.client.sendResponse(section);
    });
    const serviceClient = new ServiceClient(this.client.getClientAddress(), taskInfo as never, logger);

    const authMode = (taskInfo.data.authType || 'token') as 'token' | 'session';
    testManager.addSection(
      'Authentication mode',
      true,
      authMode === 'token'
        ? 'Token mode (Bearer API token)'
        : 'Session mode (logincheck + ccsrftoken cookie)',
    );
    await sleep(150);

    const result = await ConnectionTester.performConnectionTests(serviceClient, taskInfo, logger);
    testManager.addSection('TCP host network connection', result.tcpSuccess, result.tcpMessage);
    await sleep(150);
    testManager.addSection('API authorization status', result.authSuccess, result.authMessage);
    await sleep(150);

    if (!result.authSuccess) {
      if (result.sessionEstablished && result.authHeaders?.Cookie) {
        const port = taskInfo.data.port || 443;
        const baseUrl = `https://${taskInfo.data.host}:${port}`;
        await ConnectionTester.logoutSession(serviceClient, logger, baseUrl, result.authHeaders);
      }
      this.client.shutdown();
      logger.close?.();
      return;
    }

    const summary = result.tokenSummary
      ? `Authentication info: ${result.tokenSummary}`
      : 'Authentication info: ok';
    testManager.addSection('Authentication info', true, summary);
    await sleep(150);

    const port = taskInfo.data.port || 443;
    const baseUrl = `https://${taskInfo.data.host}:${port}`;
    const headers = probeHeaders(result.authHeaders);
    let ok = 0;
    let unavailable = 0;
    let failed = 0;
    const okLabels: string[] = [];
    const problemLines: string[] = [];

    for (const probe of PROBE_ENDPOINTS) {
      if (probe.skipWhenAuthOk) {
        ok++;
        okLabels.push(probe.label);
        continue;
      }
      const endpoint = FortigateEndpoints[probe.id];
      if (!endpoint || endpoint.method !== RequestMethod.GET) continue;
      try {
        const fallbackPaths = ENDPOINT_FALLBACK_PATHS[probe.id]
          ? pathsForOperation(probe.id, endpoint.url)
          : [endpoint.url];
        let probeOk = false;
        let lastStatusCode: number | undefined;

        for (const path of fallbackPaths) {
          const url = `${baseUrl}${path}`;
          const apiResult = await serviceClient.apiTest(url, endpoint.method, headers);
          const statusCode = apiResult.statusCode;
          lastStatusCode = statusCode;
          if (UtilityFunctions.isSuccessStatusCode(statusCode)) {
            probeOk = true;
            break;
          }
          if (statusCode !== 404) break;
        }

        if (probeOk) {
          ok++;
          okLabels.push(probe.label);
        } else if (lastStatusCode === 403 || lastStatusCode === 404) {
          unavailable++;
          problemLines.push(`${probe.label} (HTTP ${lastStatusCode})`);
        } else {
          failed++;
          problemLines.push(`${probe.label} (HTTP ${lastStatusCode || 'no response'})`);
        }
      } catch (err: unknown) {
        failed++;
        problemLines.push(`${probe.label} (${err instanceof Error ? err.message : String(err)})`);
      }
    }

    await sleep(150);
    const probeSummary = [
      `Probed ${PROBE_ENDPOINTS.length} endpoints: ${ok} OK` +
        (unavailable ? `, ${unavailable} unavailable` : '') +
        (failed ? `, ${failed} failed` : ''),
      okLabels.length ? `OK: ${okLabels.join(', ')}` : '',
      problemLines.length
        ? `${failed ? 'Failed' : 'Unavailable'}:\n${problemLines.map(line => ` - ${line}`).join('\n')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');
    testManager.addSection('API endpoint probe', failed === 0, probeSummary, true);

    if (result.sessionEstablished && result.authHeaders?.Cookie) {
      await ConnectionTester.logoutSession(serviceClient, logger, baseUrl, result.authHeaders);
    }

    this.client.shutdown();
    logger.close?.();
    this.log(`FortiGate test for ${taskInfo.data.hostalias} completed.`);
  }
}
