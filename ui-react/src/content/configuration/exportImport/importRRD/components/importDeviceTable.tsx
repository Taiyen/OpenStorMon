import { HostCfgDTO } from "@dto/hostCfgResponse.dto";
import { VendorWithModelsDTO } from "@dto/vendor.dto";
import { FC } from "react";
import { hwTypeMap } from "./importConnectionTest";

interface Props {
    devices: HostCfgDTO[];
    vendors: VendorWithModelsDTO[];
}

export const ImportDeviceTable: FC<Props> = (props) => {

    const { devices, vendors } = props;

    return (
        <table className="xm-connection-table">
            <thead>
                <th>Label</th>
                <th>Device</th>
            </thead>
            {devices.length > 0 && devices.map((device) => {

                const vendor = vendors.find(v => v.vendor_key === device.vendor_key);
                const vendorLabel = vendor?.vendor_label ?? "";
                const deviceLabel = vendor?.models?.find(m => m.model_key === device.model_key)?.label ?? "";

                if (vendorLabel === "") {
                    if (hwTypeMap[device.hw_type] && device.data.type !== "CMC") {
                        return (
                            <tr key={device.hostcfg_id}>
                                <td>{device.label}</td>
                                <td>{hwTypeMap[device.hw_type]}</td>
                            </tr>
                        );
                    }
                    return (
                        <tr key={device.hostcfg_id}>
                            <td>{device.label}</td>
                            <td>{(device.data["device"] ? device.data["device"] : "")}</td>
                        </tr>
                    );
                }

                return (
                    <tr key={device.hostcfg_id}>
                        <td>{device.label}</td>
                        <td>{`${vendorLabel} ${deviceLabel}`}</td>
                    </tr>
                );
            })}
        </table>
    );
};