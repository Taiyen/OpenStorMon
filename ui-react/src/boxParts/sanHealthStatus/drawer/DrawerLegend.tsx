import { PortHealthStatusLegend, PortStatusType } from '@dto/pageResponse.dto';
import { Drawer } from 'antd';
import React, { ReactNode } from 'react';
import './DrawerLegend.less';
import LegendType from './LegendType';

interface Props {
  title: string;
  data: (Omit<PortHealthStatusLegend, 'type'> & Partial<Pick<PortHealthStatusLegend, 'type'>>)[];
  open: boolean;
  allowedTypes?: Partial<Record<PortStatusType, string[]>>;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
  description?: ReactNode;
}

const DrawerLegend = ({ title, data, open, setOpen, allowedTypes, description }: Props) => {
  const onClose = () => setOpen(false);

  return (
    <Drawer open={open} onClose={onClose} title={title} rootClassName="san-hs-drawer">
      {description}
      {data.map(type => <LegendType {...type} key={type.label} allowed={allowedTypes?.[type.type] || undefined} />)}
    </Drawer>
  );
};

export default DrawerLegend;
