import { Badge } from "antd";
import { useState } from "react";
import XmTabsSticky from "src/component/stickyTab/XmTabsSticky";
import { XmEmailGroups } from "../../component/emailGroups/XmEmailGroups";
import ApiKeys from "./ApiKeys";
import UserProfile from "./UserProfile";
import type { JSX, ReactNode } from "react";

interface Tab {
  label: ReactNode;
  key: string;
  children: JSX.Element;
}

const ProfileTabs = () => {
  const [isProfileDirty, setIsProfileDirty] = useState(false);
  const tabs: Tab[] = [
    {
      label: <Badge dot={isProfileDirty} color="var(--xm-color-highlight)" offset={[3, 0]}>Profile</Badge>,
      key: 'user-profile-tab',
      children: <UserProfile onDirtyChange={setIsProfileDirty} />
    },
    {
      label: 'API Keys',
      key: 'api-keys-tab',
      children: <ApiKeys />
    },
    {
      label: 'Email',
      key: 'api-keys-email',
      children: <XmEmailGroups />
    }
  ];
  return <XmTabsSticky items={tabs} />;
}

export default ProfileTabs;
