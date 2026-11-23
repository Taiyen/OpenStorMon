import { UpgradeHistoryItem, UpgradeHistoryResponseDTO } from '@dto/upgrade.dto';
import { DateUtil } from '@dto/util/DateUtil';
import { Dispatch, FC, SetStateAction, useState } from 'react';
import { XmModal } from 'src/component/modal/XmModal';
import { XmTableScope } from 'src/component/table/XmTable';
import { ColProps } from 'src/component/table/tableTypes';
import { API_URL } from 'src/data/Api';
import useGetApiData from 'src/hook/useGetApiData';

interface Props {
  open: boolean;
  setOpen: Dispatch<SetStateAction<boolean>>;
}

const UpgradeHistoryModal: FC<Props> = ({ open, setOpen }) => {
  const [tscope] = useState(() => new XmTableScope<UpgradeHistoryItem>());
  const [history, , loading] = useGetApiData<UpgradeHistoryItem[], UpgradeHistoryResponseDTO>(
    API_URL.UPGRADE_HISTORY,
    'Failed to get upgrade history',
    [open],
    [],
    open
  );

  return (
    <XmModal title="Upgrade history" open={open} onCancel={() => setOpen(false)} footer={null}>
      <tscope.XmTable
        columns={columns}
        loading={loading}
        rowKey={row => `${row.version}-${row.installed}`}
        dataSource={history}
      />
    </XmModal>
  );
};

const columns: ColProps<UpgradeHistoryItem>[] = [
  {
    title: 'Version',
    dataIndex: 'version',
    minWidth: '10em',
    render: (text, { current }) => current ? <strong>{text} (current)</strong> : text,
  },
  {
    title: 'Installed',
    dataIndex: 'installed',
    minWidth: '14em',
    render: text => text ? DateUtil.getShortDateWithTime(text) : '-',
  },
];

export default UpgradeHistoryModal;
