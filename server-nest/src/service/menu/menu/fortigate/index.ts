import { FortigateDevicesummaryPage } from './FortigateDevicesummaryPage';
import { FortigateHealthstatusPage } from './FortigateHealthstatusPage';
import { FortigateDataPage } from './FortigateDataPage';
import { FortigatePacketPage } from './FortigatePacketPage';

export const Fortigate = {
  DevicesummaryPage: FortigateDevicesummaryPage,
  HealthstatusPage: FortigateHealthstatusPage,
  DataPage: FortigateDataPage,
  PacketPage: FortigatePacketPage,
};

export { FortigateDevicesummaryPage, FortigateHealthstatusPage, FortigateDataPage, FortigatePacketPage };
export { FortigateSummaryStatusTable } from './FortigateSummaryStatusTable';
export { FortigateSummaryWanTable } from './FortigateSummaryWanTable';
export { FortigateSummaryFabricSection } from './FortigateSummaryFabricSection';
export * from './FortigateSummarySupport';
