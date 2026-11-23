import { WarningOutlined } from "@ant-design/icons";
import { ProxySyncDTO } from "@dto/proxy.dto";
import { Tooltip } from "antd";
import { useEffect, useState } from "react";
import { FaCheck, FaCircle } from "react-icons/fa";
import { XmTableScope } from "src/component/table/XmTable";
import { Log } from "src/service/log.service";
import { GLOB } from "src/util/Glob";
import { proxySyncTable } from "./api/ProxyAgentAPI";
import './ProxySyncTable.less';

const ProxySyncTable = () => {

    const [data, setData] = useState<ProxySyncDTO[]>([]);
    const [tscope] = useState(() => new XmTableScope<ProxySyncDTO>());
    const [isLoadingData, setIsLoading] = useState(false);


    const loadData = async () => {
        setIsLoading(true);
        try {
            const { data } = await proxySyncTable();
            setData(data.data);
        } catch (error) {
            Log.error(error.message, error);
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        void loadData();
    }, []);

    return (
        <div className="proxy-status-table">
            <h2>Remote Proxy Connection Status</h2>
            <tscope.XmTable
                dataSource={data}
                rowKey={(record: ProxySyncDTO) => record.ip_host}
                loading={isLoadingData}
                fillHeight
            >
                <tscope.Col
                    title='Remote IP'
                    dataIndex='ip_host'
                    key='ip_host'
                    minWidth={110}
                    sorter={(a, b) => GLOB.naturalSort(a.ip_host, b.ip_host)}
                    filter={{
                        field: ['ip_host'],
                    }}
                />
                <tscope.Col
                    title='State'
                    dataIndex='alerted'
                    key='alerted'
                    className="text-center"
                    render={(text: boolean) => text ? <FaCircle className={`xm-hs`} style={{ color: `#e32636` }} /> : <FaCircle className={`xm-hs`} style={{ color: `#8FD400` }} />}
                    minWidth={110}
                    sorter={(a, b) => GLOB.naturalSort(a.alerted, b.alerted)}
                />
                <tscope.Col
                    title='Version'
                    key='version'
                    minWidth={110}
                    align="center"
                    noTooltip
                    render={(value, record: ProxySyncDTO) => (
                        record.version_tooltip
                            ?
                            <Tooltip title={record.version_tooltip}>
                                <WarningOutlined className={`xm-hs`} style={{ color: `#ffa500` }} />
                            </Tooltip>
                            :
                            <Tooltip title={"Versions match: " + record.version}>
                                <FaCheck className={`xm-hs`} style={{ color: `#8FD400` }} />
                            </Tooltip>
                    )}
                />
                <tscope.Col
                    title='First Connection'
                    dataIndex='created_at'
                    key='created_at'
                    minWidth={110}
                    sorter={(a, b) => GLOB.naturalSort(new Date(a.created_at).getTime(), new Date(b.created_at).getTime())}
                    render={(text: string) => text ? new Date(text).toISOString().split("T")[0] + " " + new Date(text).toLocaleTimeString() : ""}
                />
                <tscope.Col
                    title='Last Connection'
                    dataIndex='updated_at'
                    key='updated_at'
                    minWidth={110}
                    sorter={(a, b) => GLOB.naturalSort(new Date(a.updated_at).getTime(), new Date(b.updated_at).getTime())}
                    render={(text: string) => text ? new Date(text).toISOString().split("T")[0] + " " + new Date(text).toLocaleTimeString() : ""}
                />
            </tscope.XmTable>
        </div>
    );
};

export default ProxySyncTable;