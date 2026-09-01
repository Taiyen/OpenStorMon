import { Card } from "antd";
import { FC, useEffect, useRef, useState } from "react";
import { FaCheck, FaTimes } from "react-icons/fa";
import { XmModal } from "src/component/modal/XmModal";
import { Log } from "src/service/log.service";
import { GLOB } from "src/util/Glob";
import "../importRRD/import.less";

interface IImportConfSection {
  label: string;
  success: boolean;
  text: string;
}

interface Props {
  isModalOpen: boolean;
  setIsModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isImporting: boolean;
  setIsImporting: React.Dispatch<React.SetStateAction<boolean>>;
  password: string;
}
const ConfImportResult: FC<Props> = ({ isModalOpen, setIsModalOpen, password, isImporting, setIsImporting }) => {

  const webSocket = useRef<WebSocket>();
  const [importedSections, setImportedSections] = useState<IImportConfSection[]>([]);
  const [errorSection, setErrorSection] = useState<string>(null);
  const [tableLength, setTableLength] = useState<number>(null);
  const [finalTitle, setFinalTitle] = useState<string>(null);

  function setLastTitle() {
    const failed = importedSections.some(ts => !ts.success);
    if (failed) {
      const failedSectionsLength = importedSections.filter(ts => !ts.success).length;
      setFinalTitle("Configuration import failed." + " Failed sections: " + failedSectionsLength + "/" + importedSections.length);
    } else {
      setFinalTitle("Configuration imported successfully");
    }
  }

  const handleTableImports = async () => {
    return new Promise<void>((resolve) => {

      webSocket.current?.close();
      const ws = webSocket.current = new WebSocket(GLOB.SERVER_WS_URL + "/websocket/confimport?password=" + password);

      ws.onerror = ev => {
        setLastTitle();
        webSocket.current?.close();
        resolve();
      };

      ws.onclose = ev => {
        const failed = importedSections.some(ts => !ts.success);
        if (failed) {
          const failedSectionsLength = importedSections.filter(ts => !ts.success).length;
          setFinalTitle("Configuration import failed." + " Failed sections: " + failedSectionsLength + "/" + importedSections.length);
        } else {
          setFinalTitle("Configuration imported successfully");
        }
        webSocket.current?.close();
        resolve();
      };

      ws.onmessage = ev => {
        const msg: IImportConfSection = JSON.parse(ev.data);
        if (!msg.success && msg.label === "Password") {
          setErrorSection(msg.text);
          Log.error("No password was sent");
          webSocket.current?.close();
          resolve();
          return;
        } else if (!msg.success && msg.label === "Bad session key") {
          setErrorSection("Wrong password");
          Log.error("Wrong password");
          webSocket.current?.close();
          resolve();
          return;
        } else if (!msg.success && msg.label === "Error decrypting file") {
          setErrorSection("Error decrypting file");
          Log.error("Error decrypting file");
          webSocket.current?.close();
          resolve();
          return;
        } else if (!msg.success && msg.label === "Table Clean") {
          setErrorSection("Table Clean");
          Log.error(msg.text);
          webSocket.current?.close();
          resolve();
          return;
        } else if (msg.label === "Length") {
          setTableLength(Number(msg.text));
          return;
        }
        setImportedSections((prev) => [...prev, msg]);
      };

    });


  };

  const onClose = () => {
    setImportedSections([]);
    setErrorSection(null);
    setIsModalOpen(false);
    setIsImporting(false);
  };

  useEffect(() => {
    void handleTableImports();
  }, []);

  return (
    <XmModal
      open={isModalOpen}
      okText="Close"
      cancelButtonProps={{ style: { display: 'none' } }}
      onCancel={onClose}
      onOk={onClose}
    >
      <Card
        title={finalTitle ? finalTitle : `Importing configuration ${tableLength ? `(Imported ${importedSections.length}/${tableLength})` : ""}`}
        style={{ marginTop: "1.5em" }}
      >
        {importedSections.length === 0
          ? errorSection ? <div style={{ color: "red" }}>{errorSection}. Please contanct support.</div> : <div>Importing configuration...</div>
          : <table className="xm-connection-table">
            <tbody>
              {importedSections.map(ts => <tr key={ts.label}>
                <td>
                  <strong>{ts.label}</strong>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{ts.text}</div>
                </td>
                <td>{ts.success ? <FaCheck className="xm-connection-status" color="darkgreen" />
                  : <FaTimes className="xm-connection-status" color="darkred" />}</td>
              </tr>)}
            </tbody>
          </table>
        }
      </Card>
    </XmModal>
  );
};

export default ConfImportResult;