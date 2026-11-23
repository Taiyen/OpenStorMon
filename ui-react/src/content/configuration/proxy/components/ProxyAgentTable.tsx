import {
  DeleteOutlined,
  EditOutlined,
  PlayCircleOutlined,
  QuestionCircleOutlined,
} from "@ant-design/icons";
import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { Button, Popconfirm } from "antd";
import { AxiosError } from "axios";
import { FC, useContext, useState } from "react";
import { XmHelp } from "src/component/help/XmHelp";
import { XmTableScope } from "src/component/table/XmTable";
import { GLOB } from 'src/util/Glob';
import { TextUtil } from "src/util/TextUtil";
import { deleteDataDestinationsAPI } from "../api/ProxyAgentAPI";
import { ProxyAgentContext, ProxyTargetDestination } from "../useContext/useContext";
import { ProxyAgentConnectionTest } from "./ProxyAgentConnectionTest";

const ProxyAgentTable: FC = () => {
  const {
    formProxyAgent,
    dataProxy,
    isLoadingData,
    setCurrentDataProxyId,
    setIsModal,
    setIsNewItem,
    getDataProxy,
  } = useContext(ProxyAgentContext);

  const [tscope] = useState(() => new XmTableScope());

  const [targetProxy, setTargetProxy] = useState<ProxyTargetDestination>();
  const [testTimestamp, setTestTimestamp] = useState<number>(0);

  const handleDelete = async (id: string) => {
    try {
      await deleteDataDestinationsAPI(id);
      await getDataProxy();
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
    }
  };

  const handleConnectionTest = (record: ProxyTargetDestination) => {
    setTargetProxy(record);
    setTestTimestamp(Date.now());
  };

  const { readonly } = GLOB.userInfo;

  return (
    <div style={{ position: "relative", width: "min-content" }}>
      <XmHelp
        href='https://xormon.com/proxy-agent.php'
        style={{
          top: -22,
          right: 0,
          position: "absolute",
        }}
      />
      <tscope.XmTable
        dataSource={dataProxy}
        rowKey={(record: ProxyTargetDestination) => record.target_destination_id}
        loading={isLoadingData}
        fillHeight
      >
        <tscope.Col
          title='Device'
          dataIndex='label'
          key='label'
          minWidth={80}
          filter={{ field: ["label"], type: "string" }}
          trim
          render={(text) => TextUtil.trimMiddle(text, 70)}
        />
        <tscope.Col title='Destination' dataIndex='destination' key='destination' minWidth={110} />
        <tscope.Col
          title='Connection Test'
          align='center'
          render={(_, record: ProxyTargetDestination) =>
            dataProxy.length >= 1 ? (
              <Button
                type='text'
                className='hover-info text-center'
                icon={<PlayCircleOutlined />}
                title='Test connection'
                disabled={readonly}
                onClick={() => handleConnectionTest(record)}
              />
            ) : null
          }
          minWidth={110}
        />
        <tscope.Col
          title='Edit'
          align='center'
          render={(_, record: ProxyTargetDestination) => (
            readonly
              ? (<EditOutlined style={{ fontSize: "15px", opacity: 0.35 }} />)
              : (
                <a
                  onClick={() => {
                    setCurrentDataProxyId(record.target_destination_id);
                    setIsNewItem(false);
                    setIsModal(true);
                    formProxyAgent.setFieldsValue({
                      ...record,
                      hostcfg_ids:
                        record.hostcfgs === null
                          ? ["all"]
                          : record.hostcfgs?.map((obj) => obj.hostcfg_id),
                    });
                  }}
                >
                  <EditOutlined style={{ fontSize: "15px" }} />
                </a>)
          )}
          minWidth={50}
        />
        <tscope.Col
          title='Delete'
          align='center'
          render={(_, record: ProxyTargetDestination) =>
            dataProxy.length >= 1 ? (
              readonly
                ? <DeleteOutlined style={{ fontSize: "14px", opacity: 0.35 }} />
                : (
                  <Popconfirm
                    title={
                      <>
                        Delete{" "}
                        <span style={{ fontWeight: "bold" }}>
                          {record.label.length > 10
                            ? `${record.label.slice(0, 3)}...${record.label.slice(
                              record.label.length - 6,
                              record.label.length
                            )}`
                            : record.label}{" "}
                        </span>
                        ?
                      </>
                    }
                    icon={<QuestionCircleOutlined style={{ color: "red" }} />}
                    onConfirm={() => handleDelete(record.target_destination_id)}
                  >
                    <a>
                      <DeleteOutlined style={{ fontSize: "14px" }} className='hover-danger' />
                    </a>
                  </Popconfirm>)
            ) : null
          }
          minWidth={50}
        />
      </tscope.XmTable>
      <ProxyAgentConnectionTest timestamp={testTimestamp} target={targetProxy} />
    </div>
  );
};

export default ProxyAgentTable;
