import { WS_NS_CONFIMPORT, WS_TOKEN_PARAM } from "@dto/websocketMessage.dto";
import { Card } from "antd";
import { FC, useEffect, useRef, useState } from "react";
import { FaCheck, FaTimes } from "react-icons/fa";
import { io, Socket } from "socket.io-client";
import { XmModal } from "src/component/modal/XmModal";
import { Log } from "src/service/log.service";
import { ColorUtil } from "src/util/ColorUtil";
import { GLOB } from "src/util/Glob";
import "../importRRD/import.less";

interface IImportConfSection {
  label: string;
  success: boolean;
  text: string;
}

interface WsConfImportEventsFromServer {
  message: (section: IImportConfSection) => void;
}

interface Props {
  isModalOpen: boolean;
  setIsModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isImporting: boolean;
  setIsImporting: React.Dispatch<React.SetStateAction<boolean>>;
  password: string;
}

/** Section labels the server sends before any table import; none of them is a result row */
const LABEL_PASSWORD = 'Password';
const LABEL_BAD_SESSION_KEY = 'Bad session key';
const LABEL_DECRYPT_ERROR = 'Error decrypting file';
const LABEL_TABLE_CLEAN = 'Table Clean';
const LABEL_LENGTH = 'Length';

const HIDDEN_BUTTON = { style: { display: 'none' } };

const ConfImportResult: FC<Props> = ({ isModalOpen, setIsModalOpen, password, setIsImporting }) => {

  const webSocket = useRef<Socket<WsConfImportEventsFromServer>>(undefined);
  const [importedSections, setImportedSections] = useState<IImportConfSection[]>([]);
  // the handlers are installed once on mount, so state read inside them stays at the first render
  const sectionsRef = useRef<IImportConfSection[]>([]);
  const [errorSection, setErrorSection] = useState<string>(null);
  const [tableLength, setTableLength] = useState<number>(null);
  const [finalTitle, setFinalTitle] = useState<string>(null);

  const setLastTitle = () => {
    const sections = sectionsRef.current;
    const failedCount = sections.filter(ts => !ts.success).length;
    if (!sections.length) {
      // nothing arrived, so the import never ran
      setFinalTitle("Configuration import failed");
    } else if (failedCount) {
      setFinalTitle(`Configuration import failed. Failed sections: ${failedCount}/${sections.length}`);
    } else {
      setFinalTitle("Configuration imported successfully");
    }
  };

  const connect = () => {
    webSocket.current?.close();
    const ws = io(GLOB.SOCKET_IO.url + WS_NS_CONFIMPORT, {
      addTrailingSlash: false,
      path: GLOB.SOCKET_IO.path,
      auth: { password, [WS_TOKEN_PARAM]: GLOB.userInfo?.wsToken },
      withCredentials: true,
    });
    webSocket.current = ws;

    const fail = (section: string, logMessage = section) => {
      setErrorSection(section);
      Log.error(logMessage);
      ws.close();
    };

    ws.on('connect_error', () => {
      setErrorSection("Could not connect to the server");
      setLastTitle();
      ws.close();
    });

    ws.on('disconnect', () => {
      setLastTitle();
      ws.close();
    });

    ws.on('message', msg => {
      if (!msg.success) {
        switch (msg.label) {
          case LABEL_PASSWORD: fail(msg.text, 'No password was sent'); return;
          case LABEL_BAD_SESSION_KEY: fail('Wrong password'); return;
          case LABEL_DECRYPT_ERROR: fail(LABEL_DECRYPT_ERROR); return;
          case LABEL_TABLE_CLEAN: fail(LABEL_TABLE_CLEAN, msg.text); return;
        }
      }
      if (msg.label === LABEL_LENGTH) {
        setTableLength(Number(msg.text));
        return;
      }
      setImportedSections(prev => sectionsRef.current = [...prev, msg]);
    });
  };

  const onClose = () => {
    setImportedSections(sectionsRef.current = []);
    setErrorSection(null);
    setIsModalOpen(false);
    setIsImporting(false);
  };

  useEffect(() => {
    connect();
  }, []);

  const progress = tableLength ? `(Imported ${importedSections.length}/${tableLength})` : '';

  return (
    <XmModal
      open={isModalOpen}
      okText="Close"
      cancelButtonProps={HIDDEN_BUTTON}
      onCancel={onClose}
      onOk={onClose}
    >
      <Card
        title={finalTitle ?? `Importing configuration ${progress}`}
        style={{ marginTop: "1.5em" }}
      >
        {importedSections.length === 0
          ? errorSection ? <div style={{ color: 'red' }}>{errorSection}. Please contact support.</div> : <div>Importing configuration...</div>
          : <table className="xm-connection-table">
            <tbody>
              {importedSections.map(ts => <tr key={ts.label}>
                <td>
                  <strong>{ts.label}</strong>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{ts.text}</div>
                </td>
                <td>{ts.success ? <FaCheck className="xm-connection-status" color={ColorUtil.STATUS_COLOR.pass} />
                  : <FaTimes className="xm-connection-status" color={ColorUtil.STATUS_COLOR.fail} />}</td>
              </tr>)}
            </tbody>
          </table>
        }
      </Card>
    </XmModal>
  );
};

export default ConfImportResult;
