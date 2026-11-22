import { MicroserviceTaskDataDTO } from '@dto/microserviceTaskData.dto';
import { Task } from '../ts-modules/MicroServiceCore/tasks/Task';
import { Client } from '../ts-modules/MicroServiceCore/factories/ClientFactory';
import { TestManager } from '../ts-modules/TestManager';
import { ServiceClient } from '../ts-modules/ServiceClient';
import { ServiceLogger } from '../ts-modules/ServiceLogger';
import { UtilityFunctions } from '../ts-modules/UtilityFunctions';
import { ConnectionTester } from './helpers/ConnectionTester';
import { F5Endpoints } from './F5Endpoints';
import { F5ApiHandler } from './F5ApiHandler';
import { F5Collector } from './F5Collector';
import { f5BaseUrl, type AuthHeaders, type F5Props, type TaskInfo } from './Types';

const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

function probeHeaders(auth?: AuthHeaders): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (auth?.['X-F5-Auth-Token']) headers['X-F5-Auth-Token'] = auth['X-F5-Auth-Token'];
  return headers;
}

/**
 * F5 connection test sections rendered in the UI test modal:
 *   1. TCP host network connection
 *   2. API authorization status (the login call)
 *   3. Authentication info (masked token)
 *   4. Device discovery (BIG-IP version, model, hostname, serial, HA / sync state)
 *   5. API endpoint probe (version, LTM node/pool, CPU and memory endpoints)
 *
 * Invalidates the auth token via DELETE in `finally` so a flap-test doesn't
 * leak tokens on the device.
 */
export class TestTask extends Task {
  constructor(data: MicroserviceTaskDataDTO, client: Client) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    const taskInfo: TaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: this.data.data as unknown as F5Props,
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

    const baseUrl = f5BaseUrl(taskInfo.data);

    const result = await ConnectionTester.performConnectionTests(serviceClient, taskInfo, logger);
    testManager.addSection('TCP host network connection', result.tcpSuccess, result.tcpMessage);
    await sleep(150);
    testManager.addSection('API authorization status', result.authSuccess, result.authMessage);
    await sleep(150);

    if (!result.authSuccess) {
      this.client.shutdown();
      logger.close?.();
      return;
    }

    const summary = result.tokenSummary ? `Authentication info: ${result.tokenSummary}` : 'Authentication info: ok';
    testManager.addSection('Authentication info', true, summary);
    await sleep(150);

    const discovery = await this.discoverDevice(taskInfo, serviceClient, logger, result.authHeaders || {});
    testManager.addSection('Device discovery', discovery.success, discovery.text, true);
    await sleep(150);

    const headers = probeHeaders(result.authHeaders);
    const probes: Array<{ id: string; label: string }> = [
      { id: 'version', label: 'System version' },
      { id: 'nodeStats', label: 'LTM node stats' },
      { id: 'poolList', label: 'LTM pool list' },
      { id: 'poolStats', label: 'LTM pool stats' },
      { id: 'cpu', label: 'CPU utilization' },
      { id: 'memory', label: 'Memory utilization' },
    ];
    let ok = 0;
    const problemLines: string[] = [];
    for (const probe of probes) {
      const endpoint = F5Endpoints[probe.id];
      try {
        const url = `${baseUrl}${endpoint.url}`;
        const apiResult = await serviceClient.apiTest(url, endpoint.method, headers);
        if (UtilityFunctions.isSuccessStatusCode(apiResult.statusCode)) {
          ok++;
        } else {
          problemLines.push(`${probe.label} (HTTP ${apiResult.statusCode || 'no response'})`);
        }
      } catch (err: unknown) {
        problemLines.push(`${probe.label} (${err instanceof Error ? err.message : String(err)})`);
      }
    }
    const probeSummary = [
      `Probed ${probes.length} endpoints: ${ok} OK` + (problemLines.length ? `, ${problemLines.length} failed` : ''),
      problemLines.length ? `Failed:\n${problemLines.map(line => ` - ${line}`).join('\n')}` : '',
    ].filter(Boolean).join('\n');
    testManager.addSection('API endpoint probe', problemLines.length === 0, probeSummary, true);

    if (result.authHeaders) {
      await ConnectionTester.logoutToken(serviceClient, logger, baseUrl, result.authHeaders);
    }

    this.client.shutdown();
    logger.close?.();
    this.log(`F5 test for ${taskInfo.data.hostalias} completed.`);
  }

  /** BIG-IP version, model, hostname and HA / sync state - lets support see right away what the customer runs. */
  private async discoverDevice(
    taskInfo: TaskInfo,
    serviceClient: ServiceClient,
    logger: ServiceLogger,
    authHeaders: AuthHeaders,
  ): Promise<{ success: boolean; text: string }> {
    try {
      const api = new F5ApiHandler(taskInfo, serviceClient, logger, authHeaders);
      const { version, cmDevice, syncStatus } = await new F5Collector(api, logger).collectDeviceInfo();
      const join = (...parts: Array<string | undefined>) => parts.filter(Boolean).join(', ');
      const versionDetail = join(version?.build && `build ${version.build}`, version?.edition);
      const lines = [
        version?.version ? `BIG-IP ${version.version}${versionDetail ? ` (${versionDetail})` : ''}` : '',
        cmDevice?.marketingName || cmDevice?.platformId
          ? `Model: ${cmDevice.marketingName || cmDevice.platformId}${cmDevice.marketingName && cmDevice.platformId ? ` (${cmDevice.platformId})` : ''}`
          : '',
        cmDevice?.hostname ? `Hostname: ${cmDevice.hostname}` : '',
        cmDevice?.serial ? `Serial number: ${cmDevice.serial}` : '',
        cmDevice?.managementIp ? `Management IP: ${cmDevice.managementIp}` : '',
        cmDevice?.failoverState ? `HA state: ${cmDevice.failoverState}` : '',
        syncStatus?.status ? `Sync status: ${join(syncStatus.status, syncStatus.mode)}` : '',
      ].filter(Boolean);
      const failed = api.stats.failed;
      if (failed.length) lines.push(`Not available: ${failed.join(', ')}`);
      return {
        success: Boolean(version?.version),
        text: lines.length ? lines.join('\n') : 'Unable to read device information',
      };
    } catch (err: unknown) {
      return { success: false, text: `Unable to read device information: ${err instanceof Error ? err.message : String(err)}` };
    }
  }
}
