import XmTabsSticky from "src/component/stickyTab/XmTabsSticky";
import { XmEmailGroups } from "../../component/emailGroups/XmEmailGroups";
import ApiKeys from "./ApiKeys";
import UserProfile from "./UserProfile";
const ProfileTabs = () => {
  return <XmTabsSticky items={tabs} />;
}

interface Tab {
  label: string;
  key: string;
  children: JSX.Element;
}
const tabs: Tab[] = [
  {
    label: 'Profile',
    key: 'user-profile-tab',
    children: <UserProfile />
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

export default ProfileTabs;