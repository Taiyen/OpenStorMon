import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { RedfishMenu, RedfishPage } from './Redfish';

export namespace Didrac {

  const hwType = "didrac";
  const hwTypeKey = HwTypeKey.DIDRAC;
  const title = "Dell iDRAC";

  const rfMenu = new RedfishMenu(hwType);
  const Folder = rfMenu.getFolder();
  export const RootFolder = rfMenu.getRootFolder();
  export const DeviceFolder = rfMenu.getDeviceFolder();
  export const SubsystemFolder = rfMenu.getSubsystemFolder();
  export const ChassisFolder = rfMenu.getChassisFolder();
  export const ChassisitemFolder = rfMenu.getChassisitemFolder();
  export const GroupFolder = rfMenu.getGroupFolder();

  const rfPage = new RedfishPage(
    hwType,
    hwTypeKey,
    title,
    "Name",
    "https://xormon.com/Server-service-procesor-monitoring.php#DelliDRAC"
  );
  export const HealthstatusPage = rfPage.getHealthstatusPage();
  export const GlobalhealthstatusPage = rfPage.getGlobalhealthstatusPage();
  export const ConfigurationPage = rfPage.getConfigurationPage();
  export const GlobalconfigurationPage = rfPage.getGlobalconfigurationPage();
  export const ManagerPage = rfPage.getManagerPage();
  export const ChassisPage = rfPage.getChassisPage();
  export const SummaryPage = rfPage.getSummaryPage();
  export const ChassissummaryPage = rfPage.getChassissummaryPage();
  export const TotalsPage = rfPage.getTotalsPage();
  export const GrouptotalsPage = rfPage.getGrouptotalsPage();
  export const ChassispowersupplyPage = rfPage.getChassispowersupplyPage();
  export const ChassispowerconsumptionPage = rfPage.getChassispowerconsumptionPage();
  export const ChassistemperaturePage = rfPage.getChassistemperaturePage();
  export const ChassisutilizationPage = rfPage.getChassisutilizationPage();
  export const GroupconfigurationPage = rfPage.getGroupconfigurationPage();
  export const GroupconfPage = rfPage.getGroupconfPage();
}