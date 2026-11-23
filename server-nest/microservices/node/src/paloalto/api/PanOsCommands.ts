export const PanOsCommands = {
  systemInfo: "<show><system><info/></system></show>",
  managementResources: "<show><system><resources/></system></show>",
  dataplaneResources: "<show><running><resource-monitor><minute><last>1</last></minute></resource-monitor></running></show>",
  sessionInfo: "<show><session><info/></session></show>",
  interfaceInventory: "<show><interface>all</interface></show>",
  interfaceCounters: "<show><counter><interface>all</interface></counter></show>",
  haState: "<show><high-availability><state/></high-availability></show>",
  haTransitions: "<show><high-availability><transitions/></high-availability></show>",
  haFlaps: "<show><high-availability><flap-statistics/></high-availability></show>",
  haControlLink: "<show><high-availability><control-link><statistics/></control-link></high-availability></show>",
  vpnIkeSummary: "<show><vpn><ike-sa/></vpn></show>",
  vpnIpsecSummary: "<show><vpn><ipsec-sa><summary/></ipsec-sa></vpn></show>",
  vpnTunnels: "<show><vpn><tunnel/></vpn></show>",
  vpnFlow: "<show><vpn><flow/></vpn></show>",
  licenses: "<request><license><info/></license></request>",
  certificates: [
    "<show><device-certificate><status/></device-certificate></show>",
    "<show><device-certificate><info/></device-certificate></show>",
    "<request><logging-service-forwarding><certificate><info/></certificate></logging-service-forwarding></request>",
  ],
  hardware: "<show><system><environmentals/></system></show>",
  routing: "<show><routing><route/></routing></show>",
  advancedRouting: "<show><advanced-routing><route/></advanced-routing></show>",
  routingBgpPeers: "<show><routing><protocol><bgp><peer/></bgp></protocol></routing></show>",
  routingOspfNeighbors: "<show><routing><protocol><ospf><neighbor/></ospf></protocol></routing></show>",
  trafficHealth: "<show><counter><global><filter><delta>no</delta><value>non-zero</value></filter></global></counter></show>",
  natPools: "<show><running><ippool/></running></show>",
  logging: "<show><system><disk-space/></system></show>",
  haLinks: "<show><high-availability><all/></high-availability></show>",
  haReadiness: "<show><high-availability><state-synchronization/></high-availability></show>",
  globalProtect: "<show><global-protect-gateway><statistics/></global-protect-gateway></show>",
  policyStatistics(vsys: string): string {
    const name = vsys
      .replaceAll("&", "&amp;")
      .replaceAll('"', "&quot;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
    return `<show><rule-hit-count><vsys><vsys-name><entry name="${name}"><rule-base><entry name="security"><rules><all/></rules></entry></rule-base></entry></vsys-name></vsys></rule-hit-count></show>`;
  },
} as const;
