import { FileTextOutlined, HistoryOutlined } from '@ant-design/icons';
import { UpgradeHistoryItem, UpgradeHistoryResponseDTO } from '@dto/upgrade.dto';
import { DateUtil } from '@dto/util/DateUtil';
import { Typography } from 'antd';
import { FC, useState } from 'react';
import { useAppGlobStore } from 'src/appGlobalStore';
import { XmButton } from 'src/component/button/XmButton';
import { showChangeLog } from 'src/content/releaseInfo/ChangeLog';
import { API_URL } from 'src/data/Api';
import useGetApiData from 'src/hook/useGetApiData';
import UpgradeHistoryModal from './UpgradeHistoryModal';

const UpgradeAppDescription: FC = () => {
  const version = useAppGlobStore(s => s.info.backend?.version);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [history] = useGetApiData<UpgradeHistoryItem[], UpgradeHistoryResponseDTO>(
    API_URL.UPGRADE_HISTORY,
    'Failed to get upgrade history',
    [],
    [],
    true,
    false
  );
  const installed = history?.find(item => item.current)?.installed;

  return (
    <div className="xm-upgrade-current">
      <h2>Application Upgrade</h2>
      <UpgradeHistoryModal open={isHistoryOpen} setOpen={setIsHistoryOpen} />
      <p data-testid="upgrade-current-version">
        Current version: <strong>{version}</strong>
      </p>
      <Typography.Text type="secondary" className="xm-upgrade-current-installed">
        {installed && `Installed ${DateUtil.getShortDateWithTime(installed)}`}
      </Typography.Text>
      <div className="xm-upgrade-current-actions">
        <XmButton type="link" size="small" icon={<HistoryOutlined />} ignoreReadonly onClick={() => setIsHistoryOpen(true)}>
          Upgrade history
        </XmButton>
        <XmButton type="link" size="small" icon={<FileTextOutlined />} ignoreReadonly onClick={() => showChangeLog()}>
          Release note
        </XmButton>
      </div>
    </div>
  );
};

export default UpgradeAppDescription;
