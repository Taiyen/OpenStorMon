import { Descriptions, Switch } from "antd";
import { useState } from "react";
import { updateUserInfo } from "src/content/userProfile/UserProfile";
import { GLOB } from "src/util/Glob";

const { Item } = Descriptions;

const GroupingSettings = () => {

  const [hideGroupedItems, setHideGroupedItems] = useState(GLOB?.userInfo?.configuration?.hideGroupedItems === undefined ? true : GLOB?.userInfo?.configuration?.hideGroupedItems);

  const changeHideGroupedItems = (checked: boolean) => {
    setHideGroupedItems(checked);
    void updateUserInfo({ configuration: { hideGroupedItems: checked } }, 'hide grouped items')
      .then(() => GLOB.menuService.init());
  };

  return (
    <Descriptions className="xm-profile" title="User Grouping Settings" bordered column={1} style={{ maxWidth: '50em', paddingTop: '0.2em', marginTop: '0.5em' }}>
      <Item label="Hide grouped items from the main menu.">
        <Switch checked={hideGroupedItems} onChange={changeHideGroupedItems} />
      </Item>
    </Descriptions>
  );
};

export default GroupingSettings;