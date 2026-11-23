import { HwTypeKey } from '@const/hwTypeKey.constants';
import { RedfishMenu, RedfishPage } from './Redfish';

class SupermicroPage extends RedfishPage {
  getConfigurationPage() {
    return class extends super.getConfigurationPage() {
      getWareTables() {
        return super.getWareTables().filter((t) => t.id !== "softwareinventory");
      }
    };
  }
}

export namespace Supermicro {

  const hwType = "supermicro";
  const hwTypeKey = HwTypeKey.SUPERMICRO;
  const title = "Supermicro";

  const rfMenu = new RedfishMenu(hwType);
  const Folder = rfMenu.getFolder();
  export const RootFolder = rfMenu.getRootFolder();
  export const DeviceFolder = rfMenu.getDeviceFolder();
  export const SubsystemFolder = rfMenu.getSubsystemFolder();
  export const ChassisFolder = rfMenu.getChassisFolder();
  export const ChassisitemFolder = rfMenu.getChassisitemFolder();
  export const GroupFolder = rfMenu.getGroupFolder();

  const rfPage = new SupermicroPage(
    hwType,
    hwTypeKey,
    title,
    "Name",
    "https://xormon.com/Server-service-procesor-monitoring.php#Supermicro"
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
