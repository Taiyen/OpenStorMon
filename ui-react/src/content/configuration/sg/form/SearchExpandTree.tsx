import { useContext, useEffect, useRef } from "react";

/// 3rd party components (ant.design)
import { Checkbox, TreeSelect } from "antd";

/// glob functions & variables
import { MakeTreeData } from "../ExpandPreview";
import { ContextSG } from "../StorageGroups";

/// interfaces
import { Device } from '@dto/storageGroups.dto';
import useArrayState, { Change } from "src/hook/useArrayState";
import { DataNode } from "../interface";

interface Props {
  selectedDevices: Device[];
  deletedNode: DataNode;
  handleEditPrewie?: (node: DataNode, checked: boolean) => void;
  //selectAble?: boolean;
  //showIcon?: boolean
}

const SearchExpandTree = ({ selectedDevices, deletedNode, handleEditPrewie }: Props) => {
  const { devices } = useContext(ContextSG);
  const isMounted = useRef(false); /// prevents runnning useEffects when component did mount
  const [treeData, setTreeData, changeIndexTreeData] = useArrayState<DataNode>(() => MakeTreeData(devices));

  /// check CheckBox for devices in selectedDevices
  useEffect(() => {
    if (!selectedDevices.length) {
      setTreeData(MakeTreeData(devices));
      return;
    }

    const changes: (Change<boolean>)[] = [];
    selectedDevices.forEach(device => {
      for (let i = 0; i < treeData.length; i++) {
        if (treeData[i].itemId !== device.item_id)
          continue;

        changes.push({ index: i, prop: "checked", value: true });
        break;
      }
    });

    changeIndexTreeData<boolean>(changes);
  }, [selectedDevices]);

  useEffect(() => {
    if (deletedNode)
      changeIndexTreeData<boolean>([{ index: treeData.map(node => node.itemId).indexOf(deletedNode.itemId), prop: "checked", value: false }]);
  }, [deletedNode]);

  useEffect(() => { isMounted.current = true; }, []);

  const treeTitle = (node: DataNode) =>
    <Checkbox className="tree-select-title" checked={node.checked} onChange={({ target: { checked } }) => handleEditPrewie(node, checked)} >
      <div className="tree-select-title-label">{node.key}</div>
    </Checkbox>;

  return (
    <TreeSelect
      placeholder="Search by device alias"
      className="tree-select"
      showSearch
      virtual={false}
    >
      {treeData.map(node => (
        <TreeSelect.TreeNode key={node.key} value={node.key} title={treeTitle(node)} selectable={false} />
      ))}
    </TreeSelect>
  );
};

export default SearchExpandTree;