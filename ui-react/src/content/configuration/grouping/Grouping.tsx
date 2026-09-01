import { ClassKey } from "@const/class.constants";
import { HwTypeKey } from "@const/hwTypeKey.constants";
import XmTabsSticky from "src/component/stickyTab/XmTabsSticky"
import UniversalGroups from "../device/serverGroups/UniversalGroups"
import StorageGroups from "../sg/StorageGroups"
import { GLOB } from "src/util/Glob";

const Grouping = () => {
  const tapeHwTypes = GLOB.menuService.hwTypes
    .filter(ht => ht.class === ClassKey.TAPE)
    .map(ht => ({ hwType: ht.hw_type, subsystem: "device", class: ClassKey.TAPE }));

  return (
    <XmTabsSticky
      className="xm-cfg-grouping"
      items={[
        {
          key: 'storage-group',
          label: 'Storage',
          children: <StorageGroups />
        },
        {
          key: "power-group",
          label: "IBM Power Systems",
          children: <UniversalGroups
            hwTypes={[{ hwType: HwTypeKey.POWER, subsystem: "server", class: ClassKey.VIRTUALIZATION }]}
            label='IBM Power Systems'
            isTab={false}
          />
        },
        {
          key: "linux-group",
          label: "Linux",
          children: <UniversalGroups
            hwTypes={[{ hwType: "linux", subsystem: "server", class: ClassKey.VIRTUALIZATION }]}
            label='Linux'
            isTab={false}
          />
        },
        {
          key: "windows-group",
          label: "Windows",
          children: <UniversalGroups
            hwTypes={[{ hwType: HwTypeKey.WINDOWS, subsystem: "server", class: ClassKey.VIRTUALIZATION }]}
            label='Windows'
            isTab={false}
          />
        },
        {
          key: "serversp-group",
          label: "Server SP",
          children: <XmTabsSticky
            className="xm-cfg-grouping-serversp"
            items={[
              {
                key: "hpeilo-group",
                label: "HPE iLO",
                children: <UniversalGroups
                  hwTypes={[{ hwType: HwTypeKey.HPEILO, subsystem: "device", class: ClassKey.SERVERSP }]}
                  label='HPE iLO'
                  isTab={false}
                />
              },
              {
                key: "didrac-group",
                label: "Dell iDRAC",
                children: <UniversalGroups
                  hwTypes={[{ hwType: HwTypeKey.DIDRAC, subsystem: "device", class: ClassKey.SERVERSP }]}
                  label='Dell iDRAC'
                  isTab={false}
                />
              },
              {
                key: "lxclarity-group",
                label: "Lenovo XClarity",
                children: <UniversalGroups
                  hwTypes={[{ hwType: HwTypeKey.LXCLARITY, subsystem: "device", class: ClassKey.SERVERSP }]}
                  label='Lenovo XClarity'
                  isTab={false}
                />
              },
              {
                key: "hpeoneview-group",
                label: "HPE OneView",
                children: <UniversalGroups
                  hwTypes={[{ hwType: HwTypeKey.HPEONEVIEW, subsystem: "device", class: ClassKey.SERVERSP }]}
                  label='HPE OneView'
                  isTab={false}
                />
              }
            ]} />
        },
        {
          key: "san-group",
          label: "SAN Cisco",
          children: <UniversalGroups
            hwTypes={[
              { hwType: HwTypeKey.SANCISCO, subsystem: "device", class: ClassKey.SAN },
            ]}
            label='SAN Cisco'
            isTab={false}
          />
        },
        {
          key: "lan-group",
          label: "LAN",
          children: <UniversalGroups
            hwTypes={[
              { hwType: HwTypeKey.LANCISCO, subsystem: "device", class: ClassKey.LAN },
              { hwType: HwTypeKey.LANOTHERS, subsystem: "device", class: ClassKey.LAN }
            ]}
            label='LAN'
            isTab={false}
          />
        },
        ...(tapeHwTypes.length > 0 ? [{
          key: "tape-group",
          label: "Tape",
          children: <UniversalGroups
            hwTypes={tapeHwTypes}
            label='Tape'
            isTab={false}
          />
        }] : []),
      ]} />
  )
}

export default Grouping