import { CaretDownOutlined } from "@ant-design/icons";
import { Tree, TreeDataNode } from "antd";
import { Key } from "antd/es/table/interface";
import { useEffect, useState } from "react";

interface ConfigNode {
  humanLabel: string;
  entityname: string;
  tablename?: string;
  autoInclude?: string[];
  checked: boolean;
}

type dependencyMap = Record<string, {
  config: ConfigNode;
  parents: Set<string>; // IDs of parent nodes
  children: Set<string>; // IDs of child nodes
}>;

function createdependencyMap(configs: ConfigNode[], dependencies: [string, string][]): dependencyMap {
  const map: dependencyMap = {};

  // Initialize each node in the map
  configs.forEach((config) => {
    map[config.entityname] = {
      config,
      parents: new Set(),
      children: new Set(),
    };
  });

  // Set up parent-child relationships based on dependencies
  dependencies.forEach(([parent, child]) => {
    map[parent].children.add(child);
    map[child].parents.add(parent);
  });

  return map;
}


//will have to redo, lot of duplicities in treedatanodes and this config
const configs: ConfigNode[] = [
  { entityname: "hostcfg", humanLabel: "Device Configuration", checked: false },
  { entityname: "users", humanLabel: "Users", checked: false },
  { entityname: "groups", humanLabel: "Groups", checked: false },
  { entityname: "settings", humanLabel: "App Settings", checked: false },
  { entityname: "ldaps", humanLabel: "LDAP", checked: false },
  { entityname: "custom_groups", humanLabel: "Custom Groups", checked: false },
  { entityname: "mail_groups", humanLabel: "Mail Groups", checked: false },
  { entityname: "exports", humanLabel: "Exports", checked: false },
  { entityname: "reports", humanLabel: "Reports", checked: false },
  { entityname: "device_group_hw_alerting", humanLabel: "Device Group Hardware Alerting", checked: false },
  { entityname: "storage_groups", humanLabel: "Storage Groups", checked: false },
  { entityname: "acl", humanLabel: "ACL", checked: false },
  { entityname: "alerting", humanLabel: "Alerting", checked: false },
  { entityname: "server_groups", humanLabel: "Device Grouping", checked: false },
  { entityname: "microservice_variables", humanLabel: "Advanced Settings", checked: false },
  { entityname: "heatmap_tiers", humanLabel: "Storage Tiers", checked: false },
  { entityname: "heatmap_tier_items", humanLabel: "Storage Tier Items", checked: false },
  { entityname: "dashboards", humanLabel: "Dashboards", checked: false },
  { entityname: "tags", humanLabel: "Tags", checked: false },
  { entityname: "grafana_items", humanLabel: "Grafana", checked: false },
  { entityname: "user_api_keys", humanLabel: "API Keys", checked: false }
];

const dependencies: [string, string][] = [
  ["users", "ldaps"],
  ["hostcfg", "custom_groups"],
  ["hostcfg", "device_group_hw_alerting"],
  ["hostcfg", "storage_groups"],
  ["hostcfg", "exports"],
  ["hostcfg", "reports"],
  ["hostcfg", "device_group_hw_alerting"],
  ["hostcfg", "acl"],
  ["hostcfg", "alerting"],
  ["hostcfg", "server_groups"],
  ["hostcfg", "heatmap_tier_items"],
  ["hostcfg", "dashboards"],
  ["hostcfg", "grafana_items"],
  ["users", "custom_groups"],
  ["users", "mail_groups"],
  ["users", "exports"],
  ["users", "reports"],
  ["users", "storage_groups"],
  ["users", "device_group_hw_alerting"],
  ["users", "acl"],
  ["users", "server_groups"],
  ["users", "alerting"],
  ["users", "groups"],
  ["users", "dashboards"],
  ["users", "grafana_items"],
  ["users", "user_api_keys"],
  ["groups", "exports"],
  ["groups", "reports"],
  ["groups", "custom_groups"],
  ["groups", "ldaps"],
  ["groups", "storage_groups"],
  ["groups", "acl"],
  ["groups", "users"],
  ["groups", "alerting"],
  ["groups", "dashboards"],
  ["groups", "grafana_items"],
  ["ldaps", "groups"],
  ["ldaps", "users"],
  ["mail_groups", "reports"],
  ["custom_groups", "exports"],
  ["custom_groups", "reports"],
  ["custom_groups", "alerting"],
  ["custom_groups", "grafana_items"],
  ["heatmap_tiers", "heatmap_tier_items"],
  ["tags", "custom_groups"],
  ["tags", "exports"],
  ["tags", "reports"],
  ["tags", "alerting"],
  ["tags", "grafana_items"],
  ["settings", "grafana_items"],
];


const confNodes: TreeDataNode[] = [
  {
    key: "hostcfg",
    title: "Device Configuration",
    children: [
      {
        key: "storage_groups",
        title: "Storage Groups",
      },
      {
        key: "server_groups",
        title: "Device Grouping",
      },
      {
        key: "custom_groups",
        title: "Custom Groups",
      },
      {
        key: "exports",
        title: "Exports"
      },
      {
        key: "reports",
        title: "Reports"
      },
      {
        key: "alerting",
        title: "Alerting"
      },
      {
        key: "device_group_hw_alerting",
        title: "HW Alerting Groups"
      },
      {
        key: "acl",
        title: "ACL"
      },
    ]
  },
  {
    key: "users",
    title: "Users",
    children: [
      {
        key: "user_api_keys",
        title: "API Keys"
      },
      {
        key: "ldaps",
        title: "LDAP"
      },
      {
        key: "mail_groups",
        title: "Mail Groups"
      },
      {
        key: "dashboards",
        title: "Dashboards"
      }
    ]
  },
  {
    key: "heatmap_tiers",
    title: "Storage Tiers",
    children: [
      {
        key: "heatmap_tier_items",
        title: "Storage Tier Items"
      }
    ]
  },
  {
    key: "microservice_variables",
    title: "Advanced Settings"
  },
  {
    key: "settings",
    title: "App Settings"
  },
  {
    key: "grafana_items",
    title: "Grafana"
  },
  {
    key: "groups",
    title: "Groups"
  },
  {
    key: "tags",
    title: "Tags"
  },
];

interface Props {
  currentKeys: string[];
  setCurrentKeys: React.Dispatch<React.SetStateAction<string[]>>;
}
const Confport = ({ currentKeys, setCurrentKeys }) => {

  const [checkedKeys, setCheckedKeys] = useState<Key[] | {
    checked: Key[];
    halfChecked: Key[];
  }>([]);
  const [treeData, setTreeData] = useState<TreeDataNode[]>(confNodes);
  const [dependencyMap, setDependencyMap] = useState(createdependencyMap(configs, dependencies));

  const onCheck = (e, info) => {

    const getChildsDep = (key: string, accessKey: "children" | "parents" = "children") => {
      const keys: string[] = [];
      const deps = dependencyMap[key];
      for (const key of deps[accessKey]) {
        keys.push(key);
        if (keys.includes(key)) continue;
        keys.concat(getChildsDep(key));
      }
      return keys;
    };
    if (info.event === "check" && info.node) {
      if (info.checked) {
        const filterKeys = getChildsDep(info.node.key);
        const parentKeys = getChildsDep(info.node.key, "parents");
        const set = new Set<Key>(e.checked.filter(key => !filterKeys.includes(key)));
        for (const parent of parentKeys) {
          set.add(parent);
        }
        setCheckedKeys({
          checked: [...set],
          halfChecked: []
        });
        setCurrentKeys([...set]);
        return;
      } else {
        const filterKeys = getChildsDep(info.node.key);
        setCheckedKeys({
          checked: e.checked.filter(key => !filterKeys.includes(key)),
          halfChecked: []
        });
        setCurrentKeys(e.checked.filter(key => !filterKeys.includes(key)));
      }
    }

  };


  useEffect(() => {
    if (!Array.isArray(checkedKeys)) {
      let newDepMap = { ...dependencyMap };
      for (const key in newDepMap) {
        newDepMap[key].config.checked = checkedKeys.checked.includes(key);
      }
      setDependencyMap({ ...newDepMap });
    }

  }, [checkedKeys]);

  return (
    <>
      <Tree
        checkable
        defaultExpandAll
        showLine
        checkedKeys={checkedKeys}
        checkStrictly
        onCheck={onCheck}
        treeData={treeData}
        switcherIcon={<CaretDownOutlined />}
      />
    </>
  );
};

export default Confport;