import { TABLE_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { Page, Tab, Box, TextBox, MenuFormPageItem } from '@xormon/common/pageResponse.dto';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@xormon/common/menuResponse.dto';
import { Table } from './Table';
import { URL } from './URL';
import { ConfigurationTable } from './ConfigurationTable';
import { FindOptionsWhere, In, IsNull, Not } from 'typeorm';
import { StatusType } from '@xormon/entity/healthStatus.entity';
import { BOX_TYPE, TEXT_STYLE_CLASS } from "@xormon/common/constants/pageResponse.constants";
import { STATUS } from "@const/healthStatus.constants";
import { ACLCheck } from "@xormon/service/acl/ACLCheck";

import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { RedfishMenu, RedfishPage } from './Redfish';

class HpeoneviewPage extends RedfishPage {

  getHealthstatusPage() {
    return class extends super.getHealthstatusPage() {

      getTabConf() {
        const conf = super.getTabConf();
        return {
          sp: conf.sp,
        };
        conf.system.tables = conf.system.tables.filter((table) => !(["Processors", "Memory"].includes(table.title)));
        return conf;
      }

    };
  }

  getConfigurationPage() {
    return class extends super.getConfigurationPage() {

      getTabs() {
        const tabs = super.getTabs();

        const manager = tabs.find((t) => (t.id === "sp"));
        manager.label = "OneView";
        manager.configurationTable.columns.unshift("license");
        manager.configurationTable.columns.push("ip_address");
        manager.configurationTable.itemLabel = "OneView";

        const chassis = tabs.find((t) => (t.id === "chassis"));
        chassis.configurationTable.columns.splice(chassis.configurationTable.columns.indexOf("manufacturer"), 1);

        return tabs;
      }

    };
  }

  getChassisutilizationPage() {
    return class extends super.getChassisutilizationPage() {

      getUtilizationMetrics(): string[] {
        return ["cpu"];
      }

    };
  }

  getTotalsPage() {
    return class extends super.getTotalsPage() {

      getUtilizationMetrics(): Record<string, string> {
        return {
          "cpu": "CPU Physical",
        };
      }

    };
  }

}

export namespace Hpeoneview {

  const hwType = "hpeoneview";
  const hwTypeKey = HwTypeKey.HPEONEVIEW;
  const title = "HPE OneView";

  const rfMenu = new RedfishMenu(hwType);
  const Folder = rfMenu.getFolder();
  export const MgmtFolder = rfMenu.getDeviceFolder();
  export const RootFolder = rfMenu.getRootFolder();
  export const DeviceFolder = rfMenu.getDeviceFolder();
  export const SubsystemFolder = rfMenu.getSubsystemFolder();
  export const ChassisFolder = rfMenu.getChassisFolder();
  export const ChassisitemFolder = rfMenu.getChassisitemFolder();
  export const GroupFolder = rfMenu.getGroupFolder();

  const rfPage = new HpeoneviewPage(
    hwType,
    hwTypeKey,
    title,
    "Name",
    "https://xormon.com/Server-service-procesor-monitoring.php#HPEOneView"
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