import { DownOutlined } from '@ant-design/icons';
import { PORT_STATUS_TYPE, PortHealthStatusHwType, PortStatusType } from '@dto/pageResponse.dto';
import { Button, Card } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { GLOB } from 'src/util/Glob';
import DrawerLegend from '../drawer/DrawerLegend';
import DeviceStatus from './DeviceStatus';

interface Props {
  data: PortHealthStatusHwType;
  changeTab: () => void;
}

type CollapsMap = Record<string, boolean>;

const TypeStatus = ({ data }: Props) => {
  // react compiler cannot track collaps.current
  'use no memo';
  const [open, setOpen] = useState(false);
  const collaps = useRef(false);
  const [collapsMap, setCollapsMap] = useState<CollapsMap>(() => {
    const map: CollapsMap = {};
    data.devices.forEach(dev => map[dev.label] = collaps.current);
    return map;
  });
  const collapsCounter = useRef(0);
  const showDrawer = () => setOpen(true);
  const colorPalete = (): string[][] => {
    const colorTypes: string[][] = [];
    data.legends.forEach((legendType, x) => {
      let colorCounter = 0;
      let color: string;
      legendType.statuses.forEach((state, y) => {
        if (color === state.color)
          return;

        color = state.color;
        if (colorTypes[colorCounter]) {
          if (!colorTypes[colorCounter].some(col => col === color))
            colorTypes[colorCounter].push(color);
        } else {
          colorTypes.push([color]);
        }
        colorCounter++;
      });
    });

    return colorTypes.reverse();
  };

  const [colors, setColors] = useState<string[][]>(() => colorPalete());
  const allowedTypes: Partial<Record<PortStatusType, string[]>> = {};
  data.devices.forEach(device => {
    device.ports.forEach(port => {
      PORT_STATUS_TYPE.forEach(type => {
        if (port[type] && !allowedTypes[type]?.includes(port[type]))
          allowedTypes[type] ? allowedTypes[type].push(port[type]) : allowedTypes[type] = [port[type]];
      });
    });
  });

  useEffect(() => {
    setColors(colorPalete());
  }, [data.legends]);

  const handleCollaps = () => {
    collaps.current = !collaps.current;
    setCollapsMap(prv => {
      const map = { ...prv };
      for (const label in map) {
        map[label] = collaps.current;
      }

      return map;
    });

    collapsCounter.current = (collaps.current) ? data.devices.length : 0;
  };

  const title = <>
    <div className="collaps-icon" key="collaps-icon" onClick={handleCollaps}>
      <DownOutlined className={collaps.current ? "anticon-down-click" : ""} />
      <span>{data.label}</span>
    </div>
    <Button onClick={showDrawer}>status legend</Button>
  </>;

  return <>
    <Card title={title} className={collaps.current ? "san-card san-card-collapsed xm-base-single" : "san-card xm-base-single"} key={data.label}>
      {data.devices.sort((a, b) => GLOB.naturalSort(a.label, b.label)).map(device => {
        const clps = collapsMap[device.label];
        const toggleCollaps = (state: boolean) => {
          collapsCounter.current += (state) ? 1 : -1;
          collaps.current = (collapsCounter.current === data.devices.length) ? true : false;
          setCollapsMap(prev => ({ ...prev, [device.label]: state }));
        };
        return <DeviceStatus key={device.label} data={device} colors={colors} hwType={data.label} collaps={clps} toggleCollaps={toggleCollaps} />;
      })}
    </Card>
    <DrawerLegend data={data.legends} open={open} setOpen={setOpen} title={data.label} allowedTypes={allowedTypes} />
  </>;
};

export default TypeStatus;
