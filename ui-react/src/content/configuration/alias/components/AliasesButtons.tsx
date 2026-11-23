import { QuestionCircleOutlined, ReloadOutlined } from '@ant-design/icons';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Popconfirm, Space, Switch, Upload } from 'antd';
import { UploadChangeParam, UploadFile, UploadProps } from 'antd/es/upload';
import axios, { AxiosError } from 'axios';
import { FC, useContext, useMemo, useState } from 'react';
import { FaFilterCircleXmark } from 'react-icons/fa6';
import { useAppGlobStore } from 'src/appGlobalStore';
import { saveBlobToFile } from 'src/component/apiDownloader/XmApiDownloader';
import { getMenuFavorites } from 'src/component/breadcrumb/menuFavoritesService';
import { XmButton } from 'src/component/button/XmButton';
import { XmHelp } from 'src/component/help/XmHelp';
import { SCOPE_FILTER_LABEL } from 'src/component/scopeLock/XmScopeLock';
import { useAbortController } from 'src/hook/useAbortController';
import { Log } from 'src/service/log.service';
import { postApi } from 'src/util/apiCalls';
import { GLOB } from 'src/util/Glob';
import { API_ALIAS, AliasesContext } from '../Aliases';

const AliasesButtons: FC = () => {
  const {
    setIsModalOpen,
    getAllData,
    aliasesData,
    setAliasesData,
    useReset,
    setUseReset,
    setTableKey,
    filteredData,
    setFilteredData,
    selectedRowKeys,
    setSelectedRowKeys,
    isLoadingImport,
    handleFileUpload,
    hideReadonly,
    setHideReadonly,
  } = useContext(AliasesContext);

  const [isLoadingExport, setIsLoadingExport] = useState(false);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const { signal } = useAbortController();

  const itemsToProcess = useMemo(() => {
    if (selectedRowKeys.length > 0) {
      return aliasesData.filter((item) => selectedRowKeys.includes(item.item_id) && !item.isNew);
    }
    const dataToUse = useReset ? filteredData : aliasesData;
    return dataToUse.filter((item) => !item.isNew);
  }, [aliasesData, filteredData, useReset, selectedRowKeys]);

  const newItemsToSave = useMemo(() => {
    if (selectedRowKeys.length > 0) {
      return aliasesData.filter((item) => selectedRowKeys.includes(item.item_id) && item.isNew);
    }
    return aliasesData.filter((item) => item.isNew);
  }, [aliasesData, selectedRowKeys]);

  const unsavedNewCount = useMemo(
    () => aliasesData.filter((item) => item.isNew).length,
    [aliasesData]
  );

  const showModal = () => {
    setIsModalOpen(true);
  };

  const preUpLoadProps: UploadProps = {
    beforeUpload: (file) => {
      const isCSV = file.name.toLowerCase().endsWith('.csv');
      if (!isCSV) {
        Log.error(`${file.name} is not a CSV file`);
        return Upload.LIST_IGNORE;
      }
      return true;
    },
    onChange: (info: UploadChangeParam<UploadFile>) => {
      const { file } = info;
      if (file.status === 'done') {
        Log.success(`${file.name} file uploaded successfully`);
      }
      if (file.originFileObj && !isLoadingImport) {
        void handleFileUpload(file.originFileObj);
      }
    },
  };

  const handleFileDownload = async () => {
    if (useReset && !itemsToProcess.length) {
      Log.info('No aliases to export');
      return;
    }

    try {
      setIsLoadingExport(true);
      const response = await axios.get<Blob>(
        `${API_ALIAS.URL}export${itemsToProcess?.length ? `?ids=${itemsToProcess.map((item) => item.item_id).join(',')}` : ''}`,
        {
          responseType: 'blob',
          signal,
        }
      );
      void saveBlobToFile(response.data, `aliases_${response.data.size}.csv`);
    } catch (error) {
      if (axios.isCancel(error)) return;
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response?.data?.message ?? axiosError.message, axiosError);
    } finally {
      setIsLoadingExport(false);
    }
  };

  const handleSaveAll = async () => {
    setIsLoadingData(true);
    try {
      await postApi(API_ALIAS.URL, newItemsToSave);

      // Reload persisted aliases, but keep unselected unsaved ones in the table
      const savedKeys = new Set(newItemsToSave.map((item) => item.item_id));
      const unsavedNewItems = aliasesData.filter((item) => item.isNew && !savedKeys.has(item.item_id));

      await getAllData();
      if (unsavedNewItems.length) {
        setAliasesData((prevData) => [...prevData, ...unsavedNewItems]);
      }
      setSelectedRowKeys([]);

      const response = await getMenuFavorites();
      useAppGlobStore.setState({ menuFavorites: response.data });

      Log.success(`${newItemsToSave.length} aliases saved successfully`);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response?.data?.message ?? axiosError.message, axiosError);
    } finally {
      setIsLoadingData(false);
    }
  };

  const handleDeleteAll = async () => {
    try {
      if (itemsToProcess?.length) {
        await axios.delete<BasicResponseDTO, string[]>('/api/architecture/v1/alias/multiple', {
          data: itemsToProcess.map((item) => item.item_id),
        });
      }

      const removedKeys = new Set(selectedRowKeys);
      setAliasesData((prevData) => prevData.filter((item) => !removedKeys.has(item.item_id)));
      setSelectedRowKeys([]);

      if (itemsToProcess?.length) {
        const response = await getMenuFavorites();
        useAppGlobStore.setState({ menuFavorites: response.data });
      }

      Log.success(`${removedKeys.size} aliases deleted successfully`);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response?.data?.message ?? axiosError.message, axiosError);
    }
  };

  const handleRefresh = async () => {
    setUseReset(false);
    setFilteredData([]);
    setTableKey(Math.random() + '');
    try {
      await getAllData();
    } catch (error) {
      Log.error('Refresh failed', error as Error);
    }
  };

  const { readonly } = GLOB.userInfo;

  return (
    <div className='xm-alerting-buttons-header-aliases'>
      <Space size={'small'} className='xm-aliases-buttons-space'>
        <XmButton onClick={showModal}>
          New Alias
        </XmButton>
        {aliasesData.length > 0 && (
          <>
            <XmButton onClick={handleSaveAll} disabled={!selectedRowKeys.length || isLoadingData} loading={isLoadingData}>
              Save
            </XmButton>
            <Popconfirm
              title={
                <span>
                  Delete <strong>{selectedRowKeys.length}</strong> {selectedRowKeys.length > 0 ? 'selected' : 'displayed'} items?
                </span>
              }
              disabled={readonly}
              icon={<QuestionCircleOutlined className='xm-aliases-delete-confirm-icon' />}
              onConfirm={handleDeleteAll}
            >
              <a>
                <XmButton disabled={!selectedRowKeys.length}>Delete</XmButton>
              </a>
            </Popconfirm>
          </>
        )}
        <Upload {...preUpLoadProps} accept='.csv' showUploadList={false}>
          <XmButton loading={isLoadingImport}>
            Import CSV
          </XmButton>
        </Upload>
        {aliasesData.length > 0 && (
          <>
            <XmButton onClick={handleFileDownload} loading={isLoadingExport}>
              Export CSV
            </XmButton>
            <XmButton
              type='primary'
              icon={
                <span role='img' aria-label='export' className='anticon anticon-export'>
                  <FaFilterCircleXmark />
                </span>
              }
              disabled={!useReset}
              onClick={() => {
                setUseReset(false);
                setFilteredData([]);
                setTableKey(Math.random() + '');
              }}
            >
              Reset Filters
            </XmButton>
            {unsavedNewCount > 0 ? (
              <Popconfirm
                title={
                  <span>
                    Discard <strong>{unsavedNewCount}</strong> unsaved {unsavedNewCount === 1 ? 'alias' : 'aliases'} and reload?
                  </span>
                }
                icon={<QuestionCircleOutlined className='xm-aliases-delete-confirm-icon' />}
                onConfirm={handleRefresh}
              >
                <a>
                  <XmButton icon={<ReloadOutlined />}>Refresh</XmButton>
                </a>
              </Popconfirm>
            ) : (
              <XmButton icon={<ReloadOutlined />} onClick={handleRefresh}>
                Refresh
              </XmButton>
            )}
          </>
        )}
      </Space>
      {!GLOB.userInfo.isAdmin && (
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Switch size='small' checked={hideReadonly} onChange={setHideReadonly} />
          <span>{SCOPE_FILTER_LABEL}</span>
        </span>
      )}
      <XmHelp href='https://xormon.com/aliasing.php' />
    </div>
  );
};

export default AliasesButtons;
