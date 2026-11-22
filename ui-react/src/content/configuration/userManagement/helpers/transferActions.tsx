import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import type { TransferDirection } from 'antd/es/transfer';
import { ReactNode } from 'react';
import { XmButton } from 'src/component/button/XmButton';

export const buildTransferActions = (savingDirection: TransferDirection | null): ReactNode[] => [
  <XmButton
    key='right'
    type='primary'
    size='small'
    icon={<RightOutlined />}
    loading={savingDirection === 'right'}
    disabled={!!savingDirection}
  />,
  <XmButton
    key='left'
    type='primary'
    size='small'
    icon={<LeftOutlined />}
    loading={savingDirection === 'left'}
    disabled={!!savingDirection}
  />,
];
