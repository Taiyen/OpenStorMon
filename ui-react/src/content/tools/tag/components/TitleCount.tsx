import { Typography } from 'antd';
import { FC, ReactNode } from 'react';

const { Text } = Typography;

const COUNT_STYLE = { flex: 'none', fontWeight: 'normal', whiteSpace: 'pre' } as const;

interface Props {
  children: ReactNode;
}

/** Secondary « · …» count after a card or modal title. */
const TitleCount: FC<Props> = ({ children }) => <Text type='secondary' style={COUNT_STYLE}> · {children}</Text>;

export default TitleCount;
