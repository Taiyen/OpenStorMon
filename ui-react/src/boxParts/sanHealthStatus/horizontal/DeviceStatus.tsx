import { DownOutlined } from '@ant-design/icons';
import { PortHealthStatusDevice, PortHealthStatusPort } from '@dto/pageResponse.dto';
import { Card } from 'antd';
import { useContext, useLayoutEffect, useRef, useState, type JSX } from 'react';
import { DomUtil } from 'src/util/DomUtil';
import { GLOB } from 'src/util/Glob';
import { ContextSanHS, getColor, Prop } from '../SanHealthStatus';
import DeviceTable from './DeviceTable';

interface Props {
  data: PortHealthStatusDevice;
  colors: string[][];
  hwType: string;
  collaps: boolean;
  toggleCollaps: (state: boolean) => void;
}

interface ColorSum {
  color: string;
  props: Prop[];
  ports: PortHealthStatusPort[];
}

const DeviceStatus = ({ data, colors, hwType, toggleCollaps, collaps }: Props) => {
  const { tabActivSet, filterSet } = useContext(ContextSanHS);
  const sortedData = data.ports.sort((a, b) => GLOB.naturalSort(a.label, b.label));
  const cardRef = useRef<HTMLDivElement>(null);
  const [colorSum, setColorSum] = useState<JSX.Element[]>([]);

  const fitAbleNum = 48; // Ideal number, no particular reason for it. Just because STOR has 48 on one line fixed
  let x = 0;
  const portsGrups: PortHealthStatusPort[][] = [];
  do {
    portsGrups.push(sortedData.slice(fitAbleNum * x, fitAbleNum + (fitAbleNum * x)));
    x++;
  } while (x < data.ports.length / fitAbleNum);

  useLayoutEffect(() => {
    const sum: ColorSum[] = [];
    const colorProps = ['operationalStatusColor', 'physicalStatusColor', 'adminStatusColor', 'operationalStatusReasonColor'];
    const addToSum = (partOf: string[], props: Prop[], port: PortHealthStatusPort) => {
      partOf.forEach(color => {
        let noColorYet = 1;
        for (const cSum of sum) {
          if (cSum.color === color) {
            for (const property of props) {
              let add2Filter = 1;
              for (const p of cSum.props) {
                if (p.key == property.key && p.val.some(val => val === property.val[0])) {
                  add2Filter--;

                  break;
                }
              }

              if (add2Filter) {
                let notFound = 1;
                for (const p of cSum.props) {
                  if (p.key === property.key) {
                    notFound--;
                    p.val.push(property.val[0]);
                    break;
                  }
                }

                if (notFound)
                  cSum.props.push(property);
              }
            }

            cSum.ports.push(port);
            noColorYet--;
            break;
          }
        }

        if (noColorYet)
          sum.push({ color: color, props: props, ports: [port] });
      });
    };
    sortedData.forEach(port => {
      let noNextLevel = 0;
      for (const level of colors) {
        if (noNextLevel)
          break;

        const partOfLevel: string[] = [];
        const property: Prop[] = [];
        for (const color of level) {
          const p: string[] = [];
          for (const prop of colorProps) {
            if (port[prop] && port[prop] === color && !partOfLevel.some(col => col === color)) {
              noNextLevel++;
              if (!p.some(key => key === prop)) {
                const key = prop.replace("Color", "");
                property.push({ key: key, val: [port[key]], device: data.label });
              }
              partOfLevel.push(color);
            }
          }
        }

        if (noNextLevel)
          addToSum(partOfLevel, property, port);
      }
    });

    const states: JSX.Element[] = [];
    const colorWere: string[] = [];
    colors.forEach(type =>
      type.forEach(color => {
        for (const state of sum) {
          if (state.color === color && !colorWere.some(col => color === col)) {
            const handleOnClick = () => {
              tabActivSet(hwType);
              filterSet({ type: hwType, filter: state.props });
            };
            colorWere.push(color);
            states.push(
              <div className='state-sum-color' key={color} onClick={handleOnClick}>
                <div className={"state-indicateter"} style={{ backgroundColor: getColor(color) }} key={color + "-color"} />
                <div className='number-wrapper'>
                  <div key={color + "-number"}>{state.ports.length}</div>
                </div>
              </div>
            );
            break;
          }
        }
      })
    );
    setColorSum(states);
  }, [data]);

  const handleCollaps = () => {
    toggleCollaps(!collaps);
  };
  const handleFilter = () => {
    tabActivSet(hwType);
    filterSet({ type: hwType, filter: [{ device: data.label, key: "", val: [] }] });
  };
  const title = <>
    <div className='title-container'>
      <div className="collaps-icon" key="collaps-icon" onClick={handleCollaps}>
        <DownOutlined className={collaps ? "anticon-down-click" : null} />
      </div>
      <span onClick={handleFilter}>{data.label}</span>
    </div>
    <div className='device-state-sum' key="title-states">
      {colorSum.length ? colorSum : null}
    </div>
  </>;

  return <Card title={title} className={collaps ? "san-card san-card-collapsed" : "san-card san-card-open"} ref={cardRef} key={data.label + "-card"}>
    {!collaps ?
      <div className='device-tables'>
        {portsGrups.map((group, indx) => (
          <DeviceTable key={indx} data={group} />
        ))}
      </div> :
      null}
  </Card>;
};

export default DeviceStatus;
