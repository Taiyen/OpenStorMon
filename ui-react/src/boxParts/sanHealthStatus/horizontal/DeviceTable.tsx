import { PortHealthStatusPort } from '@dto/pageResponse.dto';
import { useLayoutEffect, useRef, useState, type JSX } from 'react';
import StateIndicate from './StateIndicater';

interface Props {
  data: PortHealthStatusPort[];
}

const DeviceTable = ({ data }: Props) => {
  const labelsRef = useRef<HTMLDivElement[]>([]);
  const legendRef = useRef<HTMLTableCellElement>(null);
  const stateRef = useRef<HTMLTableCellElement>(null);
  const [maxLabelHeight, setMaxLabelHeight] = useState(0);

  useLayoutEffect(() => {
    if (!labelsRef.current.length)
      return;

    const labelWidths = labelsRef.current.map(r => r.clientWidth);
    const largest = labelWidths.indexOf(Math.max(...labelWidths));
    const hypotenuse = Math.sqrt(labelsRef.current[largest].clientHeight ** 2 + labelsRef.current[largest].clientWidth ** 2);
    setMaxLabelHeight(hypotenuse);
  }, []);

  const indicater = (colorK: string, labelK: string): JSX.Element[] => data.map((port, x) =>
    <td key={"port-" + x} className='device-table-data' ref={x == 0 ? stateRef : null}><StateIndicate color={port[colorK]} label={port[labelK]} link={port.url} /></td>);

  const setLAbelRef = (indx: number) => (e: HTMLDivElement) => {
    labelsRef.current[indx] = e;
  };

  return (
    <table className="device-table"><tbody>
      <tr key="port" className="device-table-header-row" style={{ height: maxLabelHeight + "px" }}>
        <th className='device-table-header device-table-header-port' style={{ height: maxLabelHeight + "px" }}>Port</th>
        {data.map((port, x) => (
          <td key={"port-" + x} className='device-table-label'>
            <div className='port-label' ref={setLAbelRef(x)}>{port.label.includes(" ") ? port.label.split(" ")[0] : port.label}</div>
          </td>
        ))}
      </tr>
      {data[0].adminStatus ?
        <tr key="admin-status">
          <th className='device-table-header'>Admin status</th>
          {indicater("adminStatusColor", "adminStatus")}
        </tr> :
        null}
      {data[0].physicalStatus ?
        <tr key="physical-status">
          <th className='device-table-header'>Physical status</th>
          {indicater("physicalStatusColor", "physicalStatus")}
        </tr> :
        null}
      <tr key="operational-status">
        <th className='device-table-header' ref={data[0].operationalStatusReason ? null : legendRef}>Operational status</th>
        {indicater("operationalStatusColor", "operationalStatus")}
      </tr>
      {data[0].operationalStatusReason ?
        <tr key="operational-status-reason">
          <th className='device-table-header' ref={legendRef}>Operational status reason</th>
          {indicater("operationalStatusReasonColor", "operationalStatusReason")}
        </tr> :
        null}
    </tbody></table>
  );
};

export default DeviceTable;
