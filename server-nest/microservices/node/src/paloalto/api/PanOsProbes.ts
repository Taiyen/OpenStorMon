import type { ServiceLogger } from "../../ts-modules/ServiceLogger";
import { DEBUG_REQUESTS, elapsed, formatDuration } from "../helpers/DebugLog";
import type { PanOsRestApi } from "./PanOsRestApi";
import type { PanOsXmlApi } from "./PanOsXmlApi";

/**
 * Debug probes (debug=2): read-only PAN-OS data the collector does not use yet.
 * Each response is only written to the log (URL, result and the raw body) so that
 * new parsers or features can be built from customer logs. Nothing is stored.
 * Only `<show>` commands and REST GET; a command unknown to the device is logged and skipped.
 */
const XML_PROBES: Array<{ name: string; command: string }> = [
  { name: "sessions per VSYS", command: "<show><session><meter/></session></show>" },
  { name: "max VSYS", command: "<show><system><state><filter>cfg.general.max-vsys</filter></state></system></show>" },
  { name: "VPN gateways", command: "<show><vpn><gateway/></vpn></show>" },
  { name: "IKE SA detail", command: "<show><vpn><ike-sa><detail/></ike-sa></vpn></show>" },
  { name: "routing summary", command: "<show><routing><summary/></routing></show>" },
  { name: "BGP summary", command: "<show><routing><protocol><bgp><summary/></bgp></protocol></routing></show>" },
  { name: "HA path monitoring", command: "<show><high-availability><path-monitoring/></high-availability></show>" },
  { name: "HA link monitoring", command: "<show><high-availability><link-monitoring/></high-availability></show>" },
  { name: "LLDP neighbors", command: "<show><lldp><neighbors>all</neighbors></lldp></show>" },
  { name: "MAC table", command: "<show><mac>all</mac></show>" },
  { name: "ARP table", command: "<show><arp><entry name=\"all\"/></arp></show>" },
  { name: "logging status", command: "<show><logging-status/></show>" },
  { name: "NTP", command: "<show><ntp/></show>" },
  { name: "GlobalProtect current users", command: "<show><global-protect-gateway><current-user/></global-protect-gateway></show>" },
  { name: "GlobalProtect gateways", command: "<show><global-protect-gateway><gateway/></global-protect-gateway></show>" },
  { name: "SD-WAN connections", command: "<show><sdwan><connection><all/></connection></sdwan></show>" },
];

const REST_PROBES: Array<{ name: string; resource: string; perVsys: boolean }> = [
  { name: "logical routers (advanced routing)", resource: "Network/LogicalRouters", perVsys: false },
  { name: "security rules", resource: "Policies/SecurityRules", perVsys: true },
  { name: "NAT rules", resource: "Policies/NATRules", perVsys: true },
  { name: "GlobalProtect gateway configuration", resource: "Network/GlobalProtectGateways", perVsys: true },
];

export async function runPanOsProbes(
  api: PanOsXmlApi,
  restApi: PanOsRestApi,
  swVersion: string,
  vsysNames: string[],
  logger: ServiceLogger
): Promise<string> {
  const started = Date.now();
  const scopes = vsysNames.length ? vsysNames : ["vsys1"];
  const probes: Array<{ name: string; run: () => Promise<string> }> = [
    ...XML_PROBES.map(probe => ({
      name: probe.name,
      run: async () => { await api.probe(probe.command); return "ok"; },
    })),
    ...REST_PROBES.flatMap(probe => (probe.perVsys ? scopes : [undefined]).map(vsys => ({
      name: vsys ? `${probe.name} (${vsys})` : probe.name,
      run: async () => {
        const entries = await restApi.probe(swVersion, probe.resource, vsys ? { location: "vsys", vsys } : {});
        return `ok, ${entries} entries`;
      },
    }))),
  ];
  logger.debug(`PAN-OS probes: ${probes.length} read-only requests for data the collector does not use yet`, DEBUG_REQUESTS);

  let failed = 0;
  // The shared request limiter keeps the firewall load the same as the regular collection.
  await Promise.all(probes.map(async probe => {
    try {
      logger.debug(`PAN-OS probe ${probe.name}: ${await probe.run()}`, DEBUG_REQUESTS);
    } catch (error) {
      failed++;
      logger.debug(`PAN-OS probe ${probe.name}: failed – ${error instanceof Error ? error.message : String(error)}`, DEBUG_REQUESTS);
    }
  }));
  return `Probes: ${probes.length} requests – ${probes.length - failed} ok, ${failed} failed (${formatDuration(elapsed(started))})`;
}
