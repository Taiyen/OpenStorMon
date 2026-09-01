import { LeftOutlined } from "@ant-design/icons";
import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { Export } from "@dto/exporter.dto";
import TabPane from "antd/es/tabs/TabPane";
import { AxiosError } from "axios";
import { FC, useEffect, useState } from "react";
import { useAppGlobStore } from "src/appGlobalStore";
import { XmButton } from "src/component/button/XmButton";
import { XmEmailGroups } from "src/component/emailGroups/XmEmailGroups";
import { XmHelp } from "src/component/help/XmHelp";
import XmTabsSticky from "src/component/stickyTab/XmTabsSticky";
import { API_URL } from "src/data/Api";
import { saveBlobToFile } from "../../../component/apiDownloader/XmApiDownloader";
import { Log } from "../../../service/log.service";
import { showUnSaveModal } from "../reporter/helpers/functions";
import ExporterForm from "./components/ExporterForm";
import ExporterTable from "./components/ExporterTable/ExporterTable";
import { deleteExportAPI, getExportsAPI, repeatExporterAPI } from "./helpers/ExporterAPI";
import { InterfaceDataExport } from "./interfaces/interfacesForm";

const Exporter: FC = () => {
  //STATES
  const [dataSourceHistory, setDataSourceHistory] = useState<InterfaceDataExport[]>([]);
  const [isCreatingNewExporter, setIsCreatingNewExporter] = useState<boolean>(false);
  const [currentId, setCurrentId] = useState<string>("");
  const [isEditForm, setIsEditForm] = useState<boolean>(false);
  const [isDuplicate, setIsDuplicate] = useState<boolean>(false);
  const [isFormEdited, setIsFormEdited] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [currentLabel, setCurrentLabel] = useState("");
  const info = useAppGlobStore(state => state.info);

  useEffect(() => {
    void getApiRes();
  }, []);

  const updStateExports = (data: InterfaceDataExport[]): InterfaceDataExport[] => {
    return data
      .map((e) =>
        e.last_run === null
          ? {
            ...e,
            last_run: "hasn't run yet",
          }
          : e
      )
      .sort((a, b) => new Date(b.created).getTime() - new Date(a.created).getTime());
  };

  const spinRepeaterAdd = (
    state: InterfaceDataExport[],
    record: InterfaceDataExport,
    setState: React.Dispatch<React.SetStateAction<InterfaceDataExport[]>>
  ): void => {
    const newState = state.map((obj) => {
      if (obj.export_id === record.export_id) {
        return { ...obj, spin: true };
      }
      return obj;
    });
    setState(newState);
  };

  const spinRepeaterRemove = (
    state: InterfaceDataExport[],
    record: InterfaceDataExport,
    setState: React.Dispatch<React.SetStateAction<InterfaceDataExport[]>>
  ): void => {
    const newState = state.map((obj) => {
      if (obj.export_id === record.export_id) {
        return { ...obj, spin: false };
      }
      return obj;
    });
    setState(newState);
  };

  const getApiRes = async () => {
    setIsLoading(true);
    await getExportsAPI<InterfaceDataExport[]>(API_URL.EXPORTER)
      .then((response) => {
        const { data } = response;
        setDataSourceHistory(updStateExports(data));
      })
      .catch((error) => {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        console.error(axiosError);
        Log.error(axiosError.response.data.message, axiosError);
      })
      .finally(() => setIsLoading(false));
  };

  const handleRun = async (record: InterfaceDataExport) => {
    setIsLoading(true);
    spinRepeaterAdd(dataSourceHistory, record, setDataSourceHistory);

    const { export_id } = record;
    const { format } = record;
    const { label } = record;
    await repeatExporterAPI(export_id, {
      responseType: "blob",
    })
      .then((res) => {
        void saveBlobToFile(res.data, `${label}.${format}`);
      })
      .catch((e) => {
        const axiosError = e as AxiosError<BasicResponseDTO>;
        console.error(axiosError);
        spinRepeaterRemove(dataSourceHistory, record, setDataSourceHistory);
        Log.error("Run ExporterAPI request failed", axiosError);
      });
    await getApiRes();
  };

  const upDateExports = async () => {
    setIsLoading(true);
    await new Promise((resolve) => setTimeout(resolve, 500));
    await getApiRes();
  };

  const showModalDuplicate = (record: InterfaceDataExport) => {
    setIsEditForm(true);
    setIsDuplicate(true);
    setCurrentId(record.export_id);
    setCurrentLabel("");
    setIsCreatingNewExporter(true);
  };

  const showModalEdit = (record: InterfaceDataExport) => {
    setIsEditForm(true);
    setIsDuplicate(false);
    setCurrentId(record.export_id);
    setCurrentLabel(record.label);
    setIsCreatingNewExporter(true);
  };

  const deleteExport = async (record: Export) => {
    try {
      await deleteExportAPI(record.export_id);
      await upDateExports();
      Log.success(`Export ${record.label} deleted successfully!`);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
      Log.error(axiosError.response.data.message, axiosError);
    }
  };

  const handleCreateNewExporter = () => {
    setCurrentId("");
    setIsCreatingNewExporter(true);
    setCurrentLabel("");
    setIsEditForm(false);
    setIsDuplicate(false);
  };

  const handleTab = (key: string) => {
    if (key === "1") {
      if (isFormEdited) {
        showUnSaveModal(setIsCreatingNewExporter, setIsFormEdited);
      } else {
        setIsCreatingNewExporter(false);
        setIsEditForm(false);
        setIsDuplicate(false);
      }
    }
  };

  return (
    <XmTabsSticky defaultActiveKey='1' onTabClick={handleTab}>
      <TabPane
        tab={
          isCreatingNewExporter ? (
            <>
              <LeftOutlined />
              <span>Exports</span>
            </>
          ) : (
            "Exports"
          )
        }
        key='1'
      >
        {isCreatingNewExporter ? (
          <div className='xm-exporter-tabpane-flex'>
            <ExporterForm
              setIsCreatingNewExporter={setIsCreatingNewExporter}
              upDateExports={upDateExports}
              dataSourceHistory={dataSourceHistory}
              isEditForm={isEditForm}
              setIsEditForm={setIsEditForm}
              currentId={currentId}
              isFormEdited={isFormEdited}
              setIsFormEdited={setIsFormEdited}
              currentLabel={currentLabel}
              isDuplicate={isDuplicate}
            />
          </div>
        ) : (
          <div className='xm-exporter-tabpane'>
            <XmButton className='xm-exporter-form-button' onClick={handleCreateNewExporter}>
              Create New Export
            </XmButton>
            <div>
              <XmHelp
                href='https://xormon.com/exporter.php'
                style={{
                  top: 8,
                  right: 0,
                  position: "absolute",
                }}
              />
              <ExporterTable
                dataSourceHistory={dataSourceHistory}
                isLoading={isLoading}
                handleRun={handleRun}
                showModalDuplicate={showModalDuplicate}
                showModalEdit={showModalEdit}
                // showModalCode={showModalCode}
                deleteExport={deleteExport}
              />
            </div>
            <p style={{ marginTop: "0.5em" }}>
              Note: Performance data is exported in base units (capacity in bytes, throughput in
              bytes/sec., CPU utilization in Hz, etc.)
              {info.backend.free && (
                <div className='xm-license-limit'>
                  Free Edition limitation is 1 export, check limits of the{" "}
                  <a href='https://xormon.com/support-ng.php' target='_blank'>
                    Free edition
                  </a>
                </div>
              )}
            </p>
          </div>
        )}
      </TabPane>
      <TabPane tab='Email' key='2'>
        <div style={{ marginTop: 4 }}>
          <XmEmailGroups />
        </div>
      </TabPane>
    </XmTabsSticky>
  );
};

export default Exporter;
