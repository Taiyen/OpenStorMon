import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { Client } from "../ts-modules/MicroServiceCore/factories/ClientFactory";
import { TestManager } from "../ts-modules/TestManager";
import { ServiceClient } from "../ts-modules/ServiceClient";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { limitConcurrency } from "./helpers/ConcurrencyLimiter";
import { ConnectionTester } from "./helpers/ConnectionTester";
import { PaloAltoCollector } from "./PaloAltoCollector";
import { PALO_ALTO_API_CONCURRENCY } from "./PaloAltoConstants";
import { panOsAuthenticationLabel, withPanOsApiKey, withoutPanOsSecrets } from "./api/PanOsAuthentication";
import { PanOsRestApi } from "./api/PanOsRestApi";
import { PanOsXmlApi } from "./api/PanOsXmlApi";
import type { PaloAltoProps, PanOsCollectionDomain, PanOsFetchedData, TaskInfo } from "./Types";

type SectionSink = { addSection: (label: string, success: boolean, text?: string, acceptable?: boolean) => Promise<void> };

type DomainCheck = {
  domain: PanOsCollectionDomain;
  label: string;
  /** Without it the device cannot be monitored; other domains are optional features. */
  core?: boolean;
};

// Sections go over the TCP socket as bare JSON: written in the same tick they merge into one
// unparsable message, so every section waits a moment (as the FortiGate test does).
const SECTION_DELAY_MS = 150;
const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

// Same domains the fetch task collects.
const XML_CHECKS: DomainCheck[] = [
  { domain: "management", label: "Management plane", core: true },
  { domain: "dataplane", label: "Data plane" },
  { domain: "sessions", label: "Sessions", core: true },
  { domain: "interfaces", label: "Interfaces", core: true },
  { domain: "interfaceCounters", label: "Interface counters", core: true },
  { domain: "ha", label: "HA" },
  { domain: "haLinks", label: "HA links" },
  { domain: "haReadiness", label: "HA state sync" },
  { domain: "haTransitions", label: "HA transitions" },
  { domain: "haFlaps", label: "HA flaps" },
  { domain: "haControlLink", label: "HA control link" },
  { domain: "vpnIke", label: "IKE gateways" },
  { domain: "vpnIpsec", label: "IPsec SAs" },
  { domain: "vpnTunnels", label: "IPsec tunnels" },
  { domain: "vpnFlow", label: "VPN flow (tunnel.N state)" },
  { domain: "globalProtect", label: "GlobalProtect" },
  { domain: "routing", label: "Routing table" },
  { domain: "bgpPeers", label: "BGP peers" },
  { domain: "ospfPeers", label: "OSPF neighbors" },
  { domain: "nat", label: "NAT pools" },
  { domain: "trafficHealth", label: "Global counters (drops)" },
  { domain: "policyStatistics", label: "Security rules (hit count)" },
  { domain: "hardware", label: "Hardware sensors" },
  { domain: "licenses", label: "Licenses" },
  { domain: "certificates", label: "Device certificate" },
  { domain: "logging", label: "Logging disk" },
];

export class TestTask extends Task {
  constructor(data: MicroserviceTaskDataDTO, client: Client) {
    super(data, client);
  }

  async execute(): Promise<void> {
    const taskInfo: TaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: this.data.data as unknown as PaloAltoProps,
    };
    const logger = new ServiceLogger(
      taskInfo.data.microservice,
      taskInfo.data.hostcfg_id,
      taskInfo.data.hostalias,
      true,
      taskInfo.data.debug
    );
    const testManager = new TestManager(section => this.client.sendResponse(section));
    const manager = {
      addSection: async (label: string, success: boolean, text?: string, acceptable?: boolean): Promise<void> => {
        testManager.addSection(label, success, text, acceptable);
        await sleep(SECTION_DELAY_MS);
      },
    };
    const serviceClient = new ServiceClient(this.client.getClientAddress(), withoutPanOsSecrets(taskInfo) as never, logger);
    const apiLimit = limitConcurrency(PALO_ALTO_API_CONCURRENCY);

    try {
      await manager.addSection(
        "Communication method",
        true,
        `HTTPS · PAN-OS XML and REST API · ${panOsAuthenticationLabel(taskInfo.data)}`
      );
      let apiTaskInfo: TaskInfo | undefined;
      const result = await ConnectionTester.performConnectionTests(
        serviceClient, taskInfo, logger, apiLimit, apiKey => { apiTaskInfo = withPanOsApiKey(taskInfo, apiKey); }
      );
      await manager.addSection("TCP host network connection", result.tcpSuccess, result.tcpMessage);
      await manager.addSection("XML API authorization", result.apiSuccess, result.apiMessage);
      if (!result.apiSuccess || !result.systemInfo || !apiTaskInfo) return;

      const info = result.systemInfo;
      await manager.addSection("Device discovery", true, [
        info.hostname || taskInfo.data.hostalias, info.model, `PAN-OS ${info.swVersion}`,
        info.serial && `serial ${info.serial}`,
        `multi-VSYS ${info.multiVsys || "n/a"}`, `advanced routing ${info.advancedRouting || "n/a"}`,
      ].filter(Boolean).join(" · "));

      // The same collection the fetch task runs, without any cache: what passes here is collected.
      const compatibility = { restResources: {}, xmlOperations: {} };
      const api = new PanOsXmlApi(apiTaskInfo, serviceClient, logger, compatibility, apiLimit);
      const restApi = new PanOsRestApi(apiTaskInfo, serviceClient, logger, compatibility, apiLimit);
      const collector = new PaloAltoCollector(api, restApi, logger, taskInfo.data.disabledDomains);
      const fetched = await collector.collect(info);

      await this.addRestSections(manager, fetched);
      await this.addXmlDataSection(manager, fetched, collector.outcomes);
    } catch (error) {
      testManager.createErrorResponse(error instanceof Error ? error : new Error(String(error)));
    } finally {
      this.client.shutdown();
      logger.close?.();
    }
  }

  private async addRestSections(manager: SectionSink, data: PanOsFetchedData): Promise<void> {
    const inventory = data.inventory;
    const failure = data.issues.find(issue => issue.domain === "inventory");
    if (!inventory || !inventory.vsys.length && failure) {
      await manager.addSection("REST API authorization", false,
        `REST API is not available: ${failure?.message || "no response"}\nConfiguration inventory (interfaces, zones, virtual routers, IPsec) will be missing.`);
      return;
    }
    await manager.addSection("REST API authorization", true,
      `REST API v${inventory.restVersion} · ${inventory.vsys.length} virtual systems (${inventory.vsys.map(item => item.name).join(", ")})`);

    const line = (issue: NonNullable<typeof inventory.issues>[number]) =>
      ` - ${issue.resource}${issue.scope ? ` (${issue.scope})` : ""}: ${issue.message}`;
    // A resource this PAN-OS version does not have is expected; only real failures warn.
    const unsupported = (inventory.issues || []).filter(issue => issue.category === "unsupported").map(line);
    const problems = (inventory.issues || []).filter(issue => issue.category !== "unsupported").map(line);
    await manager.addSection("Data test (REST inventory)", !problems.length, [
      `Interfaces ${inventory.interfaces.length}, zones ${inventory.zones.length}, virtual routers ${inventory.virtualRouters.length}, `
        + `IPsec tunnels ${inventory.ipsecTunnels.length}, IKE gateways ${inventory.ikeGateways.length}`,
      problems.length ? `Failed:\n${problems.join("\n")}` : "",
      unsupported.length ? `Not available on this PAN-OS version:\n${unsupported.join("\n")}` : "",
    ].filter(Boolean).join("\n"), true);
  }

  private async addXmlDataSection(manager: SectionSink, data: PanOsFetchedData, outcomes: Map<string, string>): Promise<void> {
    // Only the summary and the sources that failed; every source result is in the log at debug=1.
    const failures: string[] = [];
    const failedCore: string[] = [];
    let tested = 0;
    for (const check of XML_CHECKS) {
      const outcome = outcomes.get(check.domain);
      if (!outcome || outcome === "disabled") continue;
      tested++;
      if (outcome !== "failed") continue;
      const message = data.issues.find(issue => issue.domain === check.domain)?.message || "failed";
      failures.push(` - ${check.label}: ${message}`);
      if (check.core) failedCore.push(check.label);
    }
    const failedOptional = failures.length - failedCore.length;
    const header = `${tested - failures.length} of ${tested} data sources OK`
      + (failedCore.length ? `, required failed: ${failedCore.join(", ")}` : "")
      + (failedOptional ? `, ${failedOptional} optional unavailable (feature not configured or not supported)` : "");
    // Optional features the device does not use are acceptable; a failed required source is an error.
    await manager.addSection("Data test (XML runtime)", !failures.length, [header, ...failures].join("\n"), !failedCore.length);
  }
}
