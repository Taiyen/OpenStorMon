import { InfoCircleOutlined, LoadingOutlined } from "@ant-design/icons";
import { Spin, Tooltip } from "antd";
import { FC } from "react";
import { FaCheck, FaTimes } from "react-icons/fa";
import { ColorUtil } from "src/util/ColorUtil";
import { HostCfgWithStatus } from "./importConnectionTest";

interface Props {
    deviceType: string;
    device: HostCfgWithStatus;
    showSections: (device: HostCfgWithStatus) => void;
}

const statusIcon = (status: HostCfgWithStatus['status']) => {
    switch (status) {
        case 'unknown':
            return <Tooltip title="Connection test is running"><div><Spin indicator={<LoadingOutlined className="xm-connection-status" spin />} /></div></Tooltip>;
        case 'failure':
            return <FaTimes className="xm-connection-status" color={ColorUtil.STATUS_COLOR.fail} />;
        default:
            return <FaCheck className="xm-connection-status" color={ColorUtil.STATUS_COLOR.pass} />;
    }
};

export const ImportDeviceTableRow: FC<Props> = ({ deviceType, device, showSections }) => (
    <tr>
        <td>{device.label}</td>
        <td>{deviceType}</td>
        <td>{statusIcon(device.status)}</td>
        <td className="information-cell" onClick={() => showSections(device)}><InfoCircleOutlined /></td>
    </tr>
);
