import { ClassKey } from "@const/class.constants";
import { HwTypeKey } from "@const/hwTypeKey.constants";
import XmTabsSticky from "src/component/stickyTab/XmTabsSticky";
import GroupingSettings from "src/content/configuration/grouping/GroupingSettings";
import { GLOB } from "src/util/Glob";
import UniversalGroups from "../device/serverGroups/UniversalGroups";
import StorageGroups from "../sg/StorageGroups";

const Grouping = () => {
  // Class-mode tabs (LAN, tape) span every hw type of the class.
  const hwTypesOfClass = (cls: ClassKey) => GLOB.menuService.hwTypes
    .filter(ht => ht.class === cls)
    .map(ht => ({ hwType: ht.hw_type, subsystem: "device", class: cls }));
  const tapeHwTypes = hwTypesOfClass(ClassKey.TAPE);
  const lanHwTypes = hwTypesOfClass(ClassKey.LAN);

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
          />
        },
        {
          key: "linux-group",
          label: "Linux",
          children: <UniversalGroups
            hwTypes={[{ hwType: "linux", subsystem: "server", class: ClassKey.VIRTUALIZATION }]}
            label='Linux'
          />
        },
        {
          key: "windows-group",
          label: "Windows",
          children: <UniversalGroups
            hwTypes={[{ hwType: HwTypeKey.WINDOWS, subsystem: "server", class: ClassKey.VIRTUALIZATION }]}
            label='Windows'
          />
        },
        {
          key: "serversp-group",
          label: "Server SP",
          children: <XmTabsSticky
            className="xm-cfg-grouping-serversp"
            items={[
              {
                key: "cucsmanager-group",
                label: "Cisco UCS Manager",
                children: <UniversalGroups
                  hwTypes={[{ hwType: HwTypeKey.CUCSMANAGER, subsystem: "device", class: ClassKey.SERVERSP }]}
                  label='Cisco UCS Manager'
                />
              },
              {
                key: "didrac-group",
                label: "Dell iDRAC",
                children: <UniversalGroups
                  hwTypes={[{ hwType: HwTypeKey.DIDRAC, subsystem: "device", class: ClassKey.SERVERSP }]}
                  label='Dell iDRAC'
                />
              },
              {
                key: "dellome-group",
                label: "Dell OpenManage",
                children: <UniversalGroups
                  hwTypes={[{ hwType: HwTypeKey.DELLOME, subsystem: "device", class: ClassKey.SERVERSP }]}
                  label='Dell OpenManage'
                />
              },
              {
                key: "hpeilo-group",
                label: "HPE iLO",
                children: <UniversalGroups
                  hwTypes={[{ hwType: HwTypeKey.HPEILO, subsystem: "device", class: ClassKey.SERVERSP }]}
                  label='HPE iLO'
                />
              },
              {
                key: "hpeoneview-group",
                label: "HPE OneView",
                children: <UniversalGroups
                  hwTypes={[{ hwType: HwTypeKey.HPEONEVIEW, subsystem: "device", class: ClassKey.SERVERSP }]}
                  label='HPE OneView'
                />
              },
              {
                key: "lxclarity-group",
                label: "Lenovo XClarity",
                children: <UniversalGroups
                  hwTypes={[{ hwType: HwTypeKey.LXCLARITY, subsystem: "device", class: ClassKey.SERVERSP }]}
                  label='Lenovo XClarity'
                />
              },
              {
                key: "supermicrobmc-group",
                label: "Supermicro BMC",
                children: <UniversalGroups
                  hwTypes={[{ hwType: HwTypeKey.SUPERMICRO, subsystem: "device", class: ClassKey.SERVERSP }]}
                  label='Supermicro BMC'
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
          />
        },
        ...(lanHwTypes.length > 0 ? [{
          key: "lan-group",
          label: "LAN",
          children: <UniversalGroups
            hwTypes={lanHwTypes}
            label='LAN'
          />
        }] : []),
        {
          key: "docker-group",
          label: "Docker",
          children: <UniversalGroups
            hwTypes={[{ hwType: HwTypeKey.DOCKER, subsystem: "container", class: ClassKey.CONTAINER }]}
            label='Docker'
          />
        },
        /*{
          key: "kubernetes-group",
          label: "Kubernetes",
          children: <UniversalGroups
            hwTypes={[{ hwType: HwTypeKey.KUBERNETES, subsystem: "cluster", class: ClassKey.CONTAINER }]}
            label='Kubernetes'
          />
        },
        {
          key: "openshift-group",
          label: "Red Hat OpenShift",
          children: <UniversalGroups
            hwTypes={[{ hwType: HwTypeKey.OPENSHIFT, subsystem: "cluster", class: ClassKey.CONTAINER }]}
            label='Red Hat OpenShift'
          />
        },
        {
          key: "tanzu-group",
          label: "VMware Tanzu",
          children: <UniversalGroups
            hwTypes={[{ hwType: HwTypeKey.TANZU, subsystem: "cluster", class: ClassKey.CONTAINER }]}
            label='VMware Tanzu'
          />
        },*/
        ...(tapeHwTypes.length > 0 ? [{
          key: "tape-group",
          label: "Tape",
          children: <UniversalGroups
            hwTypes={tapeHwTypes}
            label='Tape'
          />
        }] : []),
        {
          key: "settings",
          label: "Settings",
          children: <GroupingSettings />
        }
      ]} />
  );
};

export default Grouping;