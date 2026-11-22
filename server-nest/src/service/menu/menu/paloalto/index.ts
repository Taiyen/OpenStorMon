import {
  PaloaltoCertificatePage,
  PaloaltoConfigurationPage,
  PaloaltoDataplanePage,
  PaloaltoDevicetotalsPage,
  PaloaltoGpgatewayPage,
  PaloaltoHamemberPage,
  PaloaltoHealthstatusPage,
  PaloaltoLicensePage,
  PaloaltoNatpoolPage,
  PaloaltoPolicyPage,
  PaloaltoRoutingpeerPage,
  PaloaltoSensorPage,
  PaloaltoTopologyPage,
  PaloaltoVsysPage,
} from './pages';

// Palo Alto-specific pages only. The menu tree itself (device folder, subsystem
// item folders) and generic item / totals pages come from the shared LAN handlers.
export const Paloalto = {
  CertificatePage: PaloaltoCertificatePage,
  ConfigurationPage: PaloaltoConfigurationPage,
  DataplanePage: PaloaltoDataplanePage,
  DevicetotalsPage: PaloaltoDevicetotalsPage,
  GpgatewayPage: PaloaltoGpgatewayPage,
  HamemberPage: PaloaltoHamemberPage,
  HealthstatusPage: PaloaltoHealthstatusPage,
  LicensePage: PaloaltoLicensePage,
  NatpoolPage: PaloaltoNatpoolPage,
  PolicyPage: PaloaltoPolicyPage,
  RoutingpeerPage: PaloaltoRoutingpeerPage,
  SensorPage: PaloaltoSensorPage,
  TopologyPage: PaloaltoTopologyPage,
  VsysPage: PaloaltoVsysPage,
};

export * from './pages';
