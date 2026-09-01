import { RemoteBasicResponseDTO, RemoteInfoDto, RemoteResponse } from "@dto/remoteInfo.dto";
import { FC, useEffect, useState } from "react";
import { FaCheck, FaTimes } from "react-icons/fa";
import { XmModal } from "src/component/modal/XmModal";
import { XmSpinner } from "src/component/spinner/XmSpinner";
import { API_URL } from "src/data/Api";
import { postApi } from "src/util/apiCalls";
import { ProxyTargetDestination } from "../useContext/useContext";

interface ConnectionTestProps {
  timestamp: number;
  target: ProxyTargetDestination;
}

export const ProxyAgentConnectionTest: FC<ConnectionTestProps> = (props: ConnectionTestProps) => {

  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(true);
  const [response, setResponse] = useState<RemoteResponse[]>(null);


  const connectionFetch = async (target: ProxyTargetDestination) => {

    if (!target.url) {
      setResponse([{
        message: "Old destination proxy format. Please edit this proxy to have central site URL.",
        success: false,
        statusCode: 404
      }]);
      setLoading(false);
      return;
    }

    const data: RemoteInfoDto = {
      url: `${target.url.split("/dashboard")[0]}${API_URL.INFO}/remote/token`,
      token: target.token,
      destination: target.ip,
      metricsPort: target.port
    };
    try {
      const response = await postApi<RemoteBasicResponseDTO>(
        `${API_URL.INFO}/remote`,
        data
      );
      setResponse(response.data.data);
    } catch (error) {
      setResponse([{
        message: error,
        success: false,
        statusCode: 500
      }]);
    }
    setLoading(false);
  };

  const closeDialog = () => {
    setVisible(false);
    setLoading(false);
    setResponse(null);
  };

  useEffect(() => {
    if (props.timestamp) {
      setVisible(true);
      setLoading(true);
      void connectionFetch(props.target);
    }
  }, [props.timestamp]);

  return (
    <XmModal
      className="xm-connection-test-modal"
      style={{ top: '1em' }}
      width="60em"
      title={(props.target ? "Connection test to " + props.target.destination : "")}
      open={visible}
      onCancel={() => closeDialog()}
      onOk={() => closeDialog()}
    >
      Connection test results:
      {response &&
        <table className="xm-connection-table">
          <tbody>
            {
              response?.length &&
              response.map((res, index) => {
                return (
                  <tr key={index}>
                    <td>
                      <strong>{res.message}</strong>
                    </td>
                    <td>{res.success
                      ? <FaCheck className="xm-connection-status" color="darkgreen" />
                      : <FaTimes className="xm-connection-status" color="darkred" />}
                    </td>
                  </tr>
                );
              })
            }
          </tbody>
        </table>
      }
      {loading ? <XmSpinner /> : null}
    </XmModal>
  );
};