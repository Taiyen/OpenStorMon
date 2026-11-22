import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { ServiceClient } from "../ts-modules/ServiceClient";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { TestManager } from "../ts-modules/TestManager";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import { BaseProps, TaskInfo } from "./FetchTask";
import { JunosRpcClient, RpcParams } from "./helpers/JunosRpcClient";
import {
  chassisSerial, extractText, isPhysicalPortName, masterRouteEngine, parseJunosVersion, perReElements,
} from "./helpers/JunosXml";

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/** Outcome of one RPC: the parsed reply, or why it failed (HTTP, <rpc-error>, unparseable body, ...). */
type RpcOutcome = { data?: any; error?: string; };

/**
 * Connection test for the Junos REST API: TCP reachability, Basic-Auth
 * authorization, Device discovery (hostname, model, version, serial, Routing
 * Engine) and a probe of the RPCs the fetch collects from. It uses the same
 * Junos REST client and reply parsing as FetchTask (helpers/JunosRpcClient,
 * helpers/JunosXml), so a reply the fetch can't use — <rpc-error>, a body
 * that isn't XML, interface output without counters — fails here as well.
 */
export class TestTask extends Task {

  constructor(data: any, client: any) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    const taskInfo: TaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: this.data.data as BaseProps,
    };

    const logger = new ServiceLogger(
      taskInfo.data.microservice,
      taskInfo.data.hostcfg_id,
      taskInfo.data.hostalias,
      true, // colored output
      taskInfo.data.debug
    );

    const testManager = new TestManager((section: unknown) => {
      this.client.sendResponse(section);
    });

    const serviceClient = new ServiceClient(this.client.getClientAddress(), taskInfo, logger);
    const rpc = new JunosRpcClient(taskInfo.data, logger);
    this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} successfully started.`);

    const host = taskInfo.data.apiHost;
    const port = taskInfo.data.apiPort;

    logger.debug(`Performing TCP connection test to ${host}:${port}...`, 1);
    const tcpResult = await serviceClient.connTestTCP(host, port);
    const tcpSuccess = UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode);
    const tcpMessage = tcpSuccess
      ? `TCP connection to ${host}:${port} is OK`
      : `TCP connection to ${host}:${port} failed: ${tcpResult.error || tcpResult.message || 'Unknown error'}`;
    testManager.addSection('TCP host network connection', tcpSuccess, tcpMessage);

    if (!tcpSuccess) {
      logger.error(tcpMessage);
      this.finish(taskInfo, logger);
      return;
    }
    await sleep(150);

    // Authorization: the same probe the fetch starts with (get-software-information).
    logger.debug('Performing Junos REST API authorization test...', 1);
    const auth = await rpc.testConnection();
    testManager.addSection('API authorization status', auth.ok, auth.ok
      ? `API authorization to ${taskInfo.data.proto === 'https' ? 'https' : 'http'}://${host}:${port} is OK`
      : auth.message);

    if (!auth.ok) {
      logger.error(auth.message);
      this.finish(taskInfo, logger);
      return;
    }
    await sleep(150);

    // Every RPC is requested once; Device discovery and the probe share the results.
    const outcomes: Record<string, RpcOutcome> = {};
    outcomes['get-software-information'] = await this.parse(() => rpc.parseReply('get-software-information', auth.response));
    outcomes['get-chassis-inventory'] = await this.fetch(rpc, 'get-chassis-inventory');
    outcomes['get-route-engine-information'] = await this.fetch(rpc, 'get-route-engine-information');

    const discovery = this.discoverDevice(outcomes);
    testManager.addSection('Device discovery', discovery.success, discovery.text, true);
    await sleep(150);

    const probe = await this.probeRpcs(rpc, outcomes);
    testManager.addSection('RPC endpoint probe', probe.success, probe.text, probe.acceptable);

    this.finish(taskInfo, logger);
  }

  /**
   * Hostname, model, Junos version, serial and the (master) Routing Engine,
   * read the way FetchTask stores them — lets support see right away what the
   * customer runs. On an SRX cluster / Virtual Chassis the values come from the
   * first node, like in the fetch, and the nodes are listed.
   */
  private discoverDevice(outcomes: Record<string, RpcOutcome>): { success: boolean; text: string; } {
    const software = outcomes['get-software-information'];
    const inventory = outcomes['get-chassis-inventory'];
    const routeEngine = outcomes['get-route-engine-information'];

    const nodes = perReElements(software.data, 'software-information');
    const swInfo = nodes[0]?.node;
    const model = extractText(swInfo?.['product-model']?.[0]);
    const version = parseJunosVersion(swInfo);
    const serial = chassisSerial(perReElements(inventory.data, 'chassis-inventory')[0]?.node);
    const re = masterRouteEngine(routeEngine.data);
    const reStatus = extractText(re.re?.['status']?.[0]);
    const reModel = extractText(re.re?.['model']?.[0]);
    const reSlot = extractText(re.re?.['slot']?.[0]);

    const lines = [
      extractText(swInfo?.['host-name']?.[0]) ? `Hostname: ${extractText(swInfo['host-name'][0])}` : '',
      model ? `Model: ${String(model).toUpperCase()}` : '',
      version ? `Junos version: ${version}` : '',
      serial ? `Serial number: ${serial}` : '',
      nodes.length > 1 ? `Nodes: ${nodes.map(node => node.reName).join(', ')} (values from ${nodes[0].reName})` : '',
      re.re
        ? `Routing Engine: ${[reModel, reStatus && `status ${reStatus}`].filter(Boolean).join(', ')}`
          + (re.count > 1 ? ` (master${re.reName ? ` of ${re.reName}` : ''}${reSlot ? ` slot ${reSlot}` : ''}, ${re.count} REs)` : '')
        : '',
    ].filter(Boolean);

    const failed = Object.entries(outcomes).filter(([, outcome]) => outcome.error);
    if (failed.length) {
      lines.push(`Not available:\n${failed.map(([, outcome]) => ` - ${outcome.error}`).join('\n')}`);
    }
    return {
      success: Boolean(model || version),
      text: lines.length ? lines.join('\n') : 'Unable to read device information',
    };
  }

  /**
   * The RPCs FetchTask collects from, each parsed and checked for <rpc-error>.
   * Required (the fetch fails without them): software, chassis inventory, Routing
   * Engine and interfaces — the interface reply must also carry the per-port
   * byte counters and error lists of the `extensive` output, or every traffic
   * rate would stay empty. Optional (the fetch skips them): LACP, VLAN, LLDP.
   */
  private async probeRpcs(rpc: JunosRpcClient, outcomes: Record<string, RpcOutcome>)
    : Promise<{ success: boolean; acceptable: boolean; text: string; }> {
    outcomes['get-interface-information'] = await this.fetch(rpc, 'get-interface-information', { extensive: true });
    const counters = this.checkInterfaceCounters(outcomes['get-interface-information']);

    const required = ['get-software-information', 'get-chassis-inventory', 'get-route-engine-information', 'get-interface-information'];
    const optional: [string, string, RpcParams?][] = [
      ['get-lacp-interface-information', 'LACP'],
      ['get-vlan-information', 'VLAN', { extensive: true }],
      ['get-lldp-local-info', 'LLDP local info'],
      ['get-lldp-neighbors-information', 'LLDP neighbors'],
      ['get-snmp-object', 'SNMP system location', { 'snmp-object-name': 'sysLocation.0' }],
    ];
    for (const [procedure, , params] of optional) {
      outcomes[procedure] = await this.fetch(rpc, procedure, params);
    }

    const requiredFailed = required.filter(procedure => outcomes[procedure].error);
    const optionalFailed = optional.filter(([procedure]) => outcomes[procedure].error);
    const requiredOk = requiredFailed.length === 0 && counters.ok;

    const lines = [
      `Required RPCs: ${required.length - requiredFailed.length} of ${required.length} OK`,
      ...requiredFailed.map(procedure => ` - ${outcomes[procedure].error}`),
      counters.text,
      `Optional RPCs: ${optional.length - optionalFailed.length} of ${optional.length} OK`
        + (optionalFailed.length ? ' (the fetch skips these; LACP / VLAN / LLDP / location data stays empty)' : ''),
      ...optionalFailed.map(([procedure, label]) => ` - ${label}: ${outcomes[procedure].error}`),
    ].filter(Boolean);

    return {
      success: requiredOk && optionalFailed.length === 0,
      acceptable: requiredOk,
      text: lines.join('\n'),
    };
  }

  /**
   * Interfaces: the real ports the fetch would monitor, and whether their
   * replies carry the counters it turns into rates (traffic-statistics/input-bytes
   * and the input/output error lists, which only `extensive` output has).
   */
  private checkInterfaceCounters(outcome: RpcOutcome): { ok: boolean; text: string; } {
    if (outcome.error) {
      return { ok: false, text: '' };
    }
    const interfaces: any[] = outcome.data?.['rpc-reply']?.['interface-information']?.[0]?.['physical-interface'] ?? [];
    const ports = interfaces.filter(iface => isPhysicalPortName(String(extractText(iface?.['name']?.[0]) ?? '')));
    const withCounters = ports.filter(port =>
      port?.['traffic-statistics']?.[0]?.['input-bytes'] && port?.['input-error-list'] && port?.['output-error-list']);
    if (!ports.length) {
      return { ok: true, text: `Interfaces: no physical ports in the reply (${interfaces.length} interfaces)` };
    }
    if (!withCounters.length) {
      return {
        ok: false,
        text: `Interfaces: ${ports.length} ports, but no byte counters / error lists in the reply`
          + ' (extensive output not returned) - traffic, packet and error rates would stay empty',
      };
    }
    return { ok: true, text: `Interfaces: ${ports.length} ports, ${withCounters.length} with traffic and error counters` };
  }

  private async fetch(rpc: JunosRpcClient, procedure: string, params?: RpcParams): Promise<RpcOutcome> {
    return this.parse(() => rpc.fetch(procedure, 'xml', params));
  }

  private async parse(read: () => Promise<any>): Promise<RpcOutcome> {
    try {
      return { data: await read() };
    } catch (error) {
      return { error: error?.message ?? String(error) };
    }
  }

  private finish(taskInfo: TaskInfo, logger: ServiceLogger): void {
    this.client.shutdown();
    logger.close();
    this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} is done.`);
  }
}
