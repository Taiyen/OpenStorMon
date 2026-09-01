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

class HpeiloPage extends RedfishPage {

  getHealthstatusPage() {
    return class extends super.getHealthstatusPage() {

      getTabConf() {
        const conf = super.getTabConf();

        conf.sp.tab = "iLO";
        conf.sp.tables.push({
          title: "Self-Tests",
          headers: [{
            value: "Status",
            styleClass: TABLE_STYLE_CLASS.healthStatus,
            dataFn: (d) => d.Status,
          }, {
            value: "Test",
            dataFn: (d) => d.SelfTestName,
          }, {
            value: "Notes",
            dataFn: (d) => d.Notes,
          }],
          dataFn: (d) => d.tests,
        });

        const ps = conf.chassis.tables.find((table) => (table.title === "Power Supplies"));
        ps.headers.push({
          value: "Bay Number",
          dataFn: (d) => (d.Oem.Hp ?? d.Oem.Hpe).BayNumber,
        });

        return conf;
      }

    };
  }

  getConfigurationPage() {
    return class extends super.getConfigurationPage() {

      getWareTables() {
        const tables = super.getWareTables();
        const si = tables.find((t) => t.id === "softwareinventory");
        si.columns.push({
          value: "Context",
          dataFn: (d) => (d.Oem.Hp ?? d.Oem.Hpe).DeviceContext,
        });
        return tables;
      }

      getTabs() {
        const tabs = super.getTabs();

        const manager = tabs.find((t) => (t.id === "sp"));
        manager.label = "iLO";
        manager.configurationTable.columns.unshift("license");
        manager.configurationTable.itemLabel = "iLO";

        return tabs;
      }

    };
  }
}

export namespace Hpeilo {

  const hwType = "hpeilo";
  const hwTypeKey = HwTypeKey.HPEILO;
  const title = "HPE iLO";

  const rfMenu = new RedfishMenu(hwType);
  const Folder = rfMenu.getFolder();
  export const RootFolder = rfMenu.getRootFolder();
  export const DeviceFolder = rfMenu.getDeviceFolder();
  export const SubsystemFolder = rfMenu.getSubsystemFolder();
  export const ChassisFolder = rfMenu.getChassisFolder();
  export const ChassisitemFolder = rfMenu.getChassisitemFolder();
  export const GroupFolder = rfMenu.getGroupFolder();

  const rfPage = new HpeiloPage(
    hwType,
    hwTypeKey,
    title,
    "Name",
    "https://xormon.com/Server-service-procesor-monitoring.php#HPiLO"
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