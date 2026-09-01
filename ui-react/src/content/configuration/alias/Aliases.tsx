import { Item, ItemAliasesResponseDTO, ItemsResponseDTO } from "@dto/architecture.dto";
import { BasicResponseDTO } from "@dto/basicResponse.dto";
import axios, { AxiosError } from "axios";
import { Dispatch, FC, Key, SetStateAction, createContext, useCallback, useEffect, useMemo, useState } from "react";
import { getAllSubsystems } from "src/content/tools/alerting/alertingService";
import { Log } from "src/service/log.service";
import { postApi } from "src/util/apiCalls";
import './Aliases.less';
import AliasDragDrop from "./components/AliasDragDrop";
import AliasesButtons from "./components/AliasesButtons";
import AliasesForm from "./components/AliasesForm/AliasesForm";
import AliasesTable from "./components/AliasesTable/AliasesTable";

export interface IAliasesContext {
  isModalOpen: boolean;
  setIsModalOpen: Dispatch<SetStateAction<boolean>>;
  isLoadingData: boolean;
  setIsLoadingData: Dispatch<SetStateAction<boolean>>;
  aliasesData: Iitem[];
  setAliasesData: Dispatch<SetStateAction<Iitem[]>>;
  getAllData: () => Promise<void>;
  maxNumberOfNewItem: number;
  newAliasesData: (Item & {
    alias: string;
  })[];
  setNewAliasesData: Dispatch<
    SetStateAction<
      (Item & {
        alias: string;
      })[]
    >
  >;
  originalAliasesData: Iitem[];
  setOriginalAliasesData: Dispatch<SetStateAction<Iitem[]>>;
  useReset: boolean;
  setUseReset: Dispatch<SetStateAction<boolean>>;
  tableKey: string;
  setTableKey: Dispatch<SetStateAction<string>>;
  filteredData: Iitem[];
  setFilteredData: Dispatch<SetStateAction<Iitem[]>>;
  selectedRowKeys: Key[];
  setSelectedRowKeys: Dispatch<SetStateAction<Key[]>>;
  isLoadingImport: boolean;
  handleFileUpload: (file: File) => Promise<void>;
}

export interface Iitem extends Item {
  alias: string;
  isNew?: boolean;
}

export const API_ALIAS = {
  URL: "/api/architecture/v1/aliases/",
} as const;

export const AliasesContext = createContext<IAliasesContext>(null);

const Aliases: FC = () => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [aliasesData, setAliasesData] = useState<Iitem[]>([]);
  const [newAliasesData, setNewAliasesData] = useState<(Item & { alias: string; })[]>([]);
  const [maxNumberOfNewItem, setMaxNumberOfNewItem] = useState(0);
  const [originalAliasesData, setOriginalAliasesData] = useState<Iitem[]>([]);
  const [useReset, setUseReset] = useState(false);
  const [tableKey, setTableKey] = useState(Math.random() + "");
  const [filteredData, setFilteredData] = useState<Iitem[]>([]);
  const [selectedRowKeys, setSelectedRowKeys] = useState<Key[]>([]);
  const [isLoadingImport, setIsLoadingImport] = useState(false);

  useEffect(() => {
    const updatedNewAliasesData = aliasesData
      .filter((obj) => Object.hasOwn(obj, "isNew"))
      .map((newObj) => ({
        ...newObj,
        alias: newObj.alias,
      }));
    setNewAliasesData(updatedNewAliasesData);
    setMaxNumberOfNewItem(findNewAliasWithMaxNumber(aliasesData));
  }, [aliasesData]);

  const findNewAliasWithMaxNumber = (
    itemsArr: (Item & {
      alias: string;
    })[]
  ): number => {
    let maxNumber = 0;

    for (const item of itemsArr) {
      if (item.alias?.startsWith("New Alias")) {
        const aliasNumber = parseInt(item.alias.replace("New Alias", "").trim());
        if (!isNaN(aliasNumber) && aliasNumber > maxNumber) {
          maxNumber = aliasNumber;
        }
      }
    }

    return maxNumber;
  };

  const getAllData = useCallback(async () => {
    try {
      setIsLoadingData(true);
      const subsystemsResponse = await getAllSubsystems();
      const subsystems = subsystemsResponse.data.data;
      const aliasesResponse = await axios.get<ItemAliasesResponseDTO>(API_ALIAS.URL);
      const aliases = aliasesResponse.data.data;
      const subsystemMap = new Map(
        subsystems.map((s) => [`${s.hw_type}:${s.subsystem}`, s])
      );
      const mappedAliases = aliases.map((obj) => {
        const matchingSubsystem = subsystemMap.get(`${obj.hw_type}:${obj.subsystem}`);
        if (matchingSubsystem) {
          return {
            ...obj,
            subsystem: matchingSubsystem.label,
          };
        }
        return obj;
      });

      // Sort by alias initially to match Table's defaultSortOrder
      setAliasesData(mappedAliases.toSorted((a, b) => a.alias.localeCompare(b.alias)));
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
    } finally {
      setIsLoadingData(false);
    }
  }, [setIsLoadingData, setAliasesData]);

  useEffect(() => {
    void getAllData();
  }, []);

  const handleFileUpload = useCallback(async (file: File) => {
    try {
      setIsLoadingImport(true);
      const formData = new FormData();
      const fileWithCorrectType = new File([file], file.name, { type: 'text/csv' });
      formData.append('file', fileWithCorrectType);
      await postApi<ItemsResponseDTO, FormData>(`${API_ALIAS.URL}import`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
          authorization: 'authorization-text',
        },
      });
      await getAllData();
      Log.success(`${file.name} uploaded successfully`);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      setIsLoadingImport(false);
    }
  }, [getAllData]);

  const valueContext = useMemo(
    () => ({
      isModalOpen,
      setIsModalOpen,
      isLoadingData,
      setIsLoadingData,
      aliasesData,
      setAliasesData,
      getAllData,
      newAliasesData,
      setNewAliasesData,
      maxNumberOfNewItem,
      originalAliasesData,
      setOriginalAliasesData,
      useReset,
      setUseReset,
      tableKey,
      setTableKey,
      filteredData,
      setFilteredData,
      selectedRowKeys,
      setSelectedRowKeys,
      isLoadingImport,
      handleFileUpload,
    }),
    [
      isModalOpen,
      setIsModalOpen,
      isLoadingData,
      setIsLoadingData,
      aliasesData,
      setAliasesData,
      getAllData,
      newAliasesData,
      setNewAliasesData,
      maxNumberOfNewItem,
      originalAliasesData,
      setOriginalAliasesData,
      useReset,
      setUseReset,
      tableKey,
      setTableKey,
      filteredData,
      setFilteredData,
      selectedRowKeys,
      setSelectedRowKeys,
      isLoadingImport,
      handleFileUpload,
    ]
  );

  return (
    <AliasesContext.Provider value={valueContext}>
      <AliasDragDrop>
        <div className="xm-aliases-table-block">
          <AliasesButtons />
          <AliasesTable />
        </div>
        <AliasesForm />
      </AliasDragDrop>
    </AliasesContext.Provider>
  );
};

export default Aliases;
