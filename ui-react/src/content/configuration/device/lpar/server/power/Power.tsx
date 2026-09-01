import XmTabsSticky from 'src/component/stickyTab/XmTabsSticky';
import { PowerType } from './PowerBase';
import PowerCMC from './PowerCMC';
import PowerHMC from './PowerHMC';

export default function PowerWrap(props) {
  return <XmTabsSticky items={[
    {
      key: PowerType.HMC,
      label: 'HMC',
      children: <PowerHMC />
    },
    {
      key: PowerType.CMC,
      label: 'CMC',
      children: <PowerCMC />
    }
  ]} />;
};